/**
 * Code.gs — the orchestrator. Port of process_inbox.py + processed_tracker.py.
 *
 * runCheck() is what the time trigger calls. It does one inbox pass, then
 * one stale-lead pass, exactly like the Python run_loop did every 60s.
 *
 * One email, in order (v2 step b):
 *   Intake.gs   new inbox mail since the last run, oldest first, plus any
 *               left over from earlier runs. Read state is never used.
 *   Filter.gs   free rules drop own mail, auto-replies, bounces, bulk and
 *               plain no-reply mail before any AI call.
 *   Sources.gs  who the lead is: the sender, or the buyer inside a portal or
 *               form notification. Unclear -> the agent reviews it.
 *   Extractor   one small AI call: is it a lead, and what did they say.
 *   LeadDB      the lead's row, keyed by the lead's own address.
 *   Drafting    a draft TO the lead, for the agent to review and send.
 *
 * Rules carried over from the prototype:
 * - Skips the agent's own addresses and anything with the [AutoMyMail]
 *   subject prefix (prevents replying to our own summary emails forever).
 * - "awaiting_confirmation": a short "Sounds good!" reply that arrives while
 *   proposed times are pending is treated as a confirmation, because the
 *   per-email classifier can't see that context.
 * - One bad email never blocks the batch behind it.
 *
 * Safety rules added in v2 (see Guard.gs):
 * - One run at a time (script lock).
 * - Read/unread state is never touched.
 * - Every AI call is cleared by Guard first: kill switch, daily cap, breaker.
 * - At most MAX_AI_EMAILS_PER_RUN emails reach the AI per run.
 * - Every email ends one of three ways, never silently:
 *     handled   - drafted, or skipped as not needing a reply (processed);
 *     parked    - AutoMyMail can't tell who the lead is, or it failed
 *                 MAX_ATTEMPTS runs: labeled AutoMyMail/needs-review,
 *                 processed, and the agent is emailed;
 *     waiting   - a temporary failure, the cap, a pause, the time budget or
 *                 the per-run AI limit stopped it; the next run picks it up.
 */

var PROCESSED_TAB = "processed";
var SYSTEM_PREFIX = "[AutoMyMail]";
var PROCESSED_KEEP_DAYS = 14;
var PROP_PROCESSED_PRUNED_ON = "AMM_PROCESSED_PRUNED_ON";
var DRAFTER_MAX_BODY = 6000;

function getProcessedIds_() {
  var tab = getSheet_().getSheetByName(PROCESSED_TAB);
  var last = tab.getLastRow();
  if (last < 2) return {};
  var ids = tab.getRange(2, 1, last - 1, 1).getValues();
  var set = {};
  ids.forEach(function (r) { if (r[0]) set[String(r[0])] = true; });
  return set;
}

/**
 * Gmail ids are hex. One that happens to be all digits would be stored as a
 * number and lose precision, and the email would be handled again every
 * run: the apostrophe keeps it text.
 */
function markAsProcessed_(messageId) {
  getSheet_().getSheetByName(PROCESSED_TAB).appendRow([textCell_(messageId), new Date(ammNow_()).toISOString()]);
}

/**
 * Once a day, drops processed-tab rows older than PROCESSED_KEEP_DAYS. Rows
 * are appended in time order, so the old ones are at the top. (Intake only
 * ever looks back 2 days, so 14 days of ids is plenty.)
 */
function pruneProcessed_() {
  var p = PropertiesService.getScriptProperties();
  var today = guardToday_();
  if (p.getProperty(PROP_PROCESSED_PRUNED_ON) === today) return;
  var tab = getSheet_().getSheetByName(PROCESSED_TAB);
  var last = tab.getLastRow();
  if (last >= 2) {
    var cutoff = ammNow_() - PROCESSED_KEEP_DAYS * 864e5;
    var times = tab.getRange(2, 2, last - 1, 1).getValues();
    var n = 0;
    while (n < times.length && new Date(times[n][0]).getTime() < cutoff) n++;
    if (n) tab.deleteRows(2, n);
  }
  p.setProperty(PROP_PROCESSED_PRUNED_ON, today);
}

function extractEmailAddress_(fromHeader) {
  var m = String(fromHeader).match(/<([^>]+)>/);
  return (m ? m[1] : String(fromHeader)).trim().toLowerCase();
}

/**
 * What the rules need to know about this mailbox:
 * - agentAddresses: every address that is the agent's own. From AGENT_EMAIL,
 *   AGENT_ALIASES (comma-separated), the script's user and the Gmail
 *   profile, so own mail is recognized even when one of them is blank (B6).
 * - sourceDomains: lead portals (Filter.gs defaults + LEAD_SOURCE_DOMAINS).
 * - blocked: BLOCK_SENDERS, addresses or domains never treated as leads
 *   (family, school, work).
 */
function buildMailContext_() {
  var props = PropertiesService.getScriptProperties();
  var list = function (name) {
    return String(props.getProperty(name) || "").split(",")
      .map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
  };
  var agent = {};
  var add = function (a) { a = String(a || "").trim().toLowerCase(); if (a) agent[a] = true; };
  add(props.getProperty("AGENT_EMAIL"));
  list("AGENT_ALIASES").forEach(add);
  try { add(Session.getActiveUser().getEmail()); } catch (e) { /* blank on some accounts */ }
  try { add(Session.getEffectiveUser().getEmail()); } catch (e) { /* same */ }
  try { add(Gmail.Users.getProfile("me").emailAddress); } catch (e) {
    Logger.log("(Could not read the Gmail profile: " + e.message + ")");
  }
  if (!Object.keys(agent).length) {
    throw new Error("AutoMyMail can't tell which email address is yours, so it can't tell your own " +
      "mail from a lead's. Set AGENT_EMAIL in Script Properties.");
  }
  return {
    agentAddresses: agent,
    sourceDomains: DEFAULT_LEAD_SOURCE_DOMAINS.concat(list("LEAD_SOURCE_DOMAINS")),
    blocked: list("BLOCK_SENDERS")
  };
}

/**
 * The inbox pass. `run` comes from guardBeginRun_(); when this is called by
 * hand from the editor, a fresh run is started.
 * Returns the number of new (not yet processed) emails it looked at.
 */
function processNewEmails(run) {
  run = (run && run.startMs) ? run : guardBeginRun_(); // a trigger would pass an event object
  run.aiEmails = run.aiEmails || 0;
  var ctx = buildMailContext_();
  pruneProcessed_();
  var processed = getProcessedIds_();
  var pending = intakeRefreshPending_(processed);
  var newCount = 0;
  var deferred = 0;

  for (var i = 0; i < pending.length; i++) {
    var id = pending[i];
    if (processed[id]) continue;

    var stop = guardShouldStop_(run);
    if (stop) {
      Logger.log("Stopping the inbox pass (" + stop + "); remaining emails wait for the next run.");
      break;
    }

    var email = null;
    try {
      email = intakeLoadEmail_(id);
      if (email) {
        newCount++;
        Logger.log("NEW EMAIL from " + email.sender + " | " + email.subject);
        if (handleEmail_(email, ctx, run) === "deferred") {
          deferred++;
          continue;
        }
      }
      markAsProcessed_(id);
      processed[id] = true;
      guardClearAttempts_("msg_" + id);
    } catch (e) {
      var outcome = guardHandleFailure_("msg_" + id, e, function (err, attempts) {
        parkEmail_(email, id, processed, err, attempts);
      });
      if (outcome === "blocked" || outcome === "fatal" || outcome === "retriable") {
        guardStopRun_(run, outcome);
      }
    }
  }

  intakeSavePending_(pending.filter(function (pid) { return !processed[pid]; }));
  if (deferred) Logger.log(deferred + " email(s) wait for the next run (MAX_AI_EMAILS_PER_RUN).");
  if (newCount === 0) Logger.log("No new emails.");
  return newCount;
}

/**
 * Everything AutoMyMail does with one email. Returns "filtered", "skipped"
 * or "drafted" when the email is handled, and "deferred" when it needs the
 * AI but this run's MAX_AI_EMAILS_PER_RUN is used up. Throws a classified
 * error otherwise (see ammError_ in Guard.gs); the caller decides what
 * happens next.
 */
function handleEmail_(email, ctx, run) {
  var verdict = filterEmail_(email, ctx);
  if (!verdict.pass) {
    Logger.log("(Skipping without an AI call: " + verdict.reason + ")");
    return "filtered";
  }
  if (run.aiEmails >= guardSetting_("MAX_AI_EMAILS_PER_RUN")) return "deferred";
  run.aiEmails++;

  // Who the lead is: the sender, or the buyer named in a portal/form email.
  var contact = resolveContact_(email, ctx);
  var leadEmail = contact.status === "resolved" ? contact.email : "";
  Logger.log("Contact: " + contact.status + (leadEmail ? " " + leadEmail + " (" + contact.source + ")" : ""));

  // State BEFORE extraction: were proposed times already sent and not
  // yet confirmed? The classifier only sees this one email, so a bare
  // "Sounds good, thanks!" looks like "closing" to it — the
  // orchestration layer catches the real meaning with this context.
  var previousProfile = leadEmail ? getLead(leadEmail) : emptyProfile_("");
  var alreadyNotified = previousProfile.confirming_notified;
  var awaitingConfirmation = previousProfile.times_proposed && !alreadyNotified;

  // Throws instead of guessing if the AI call fails or its answer is unusable.
  var result = extractLeadInfo(buildExtractorInput_(email));
  Logger.log("Extracted: " + JSON.stringify(result));

  if (result.intent === "unrelated" ||
      (result.intent === "closing" && !awaitingConfirmation)) {
    Logger.log("(Skipping - not something that needs a reply drafted)");
    return "skipped";
  }

  // A lead, but no single address to answer: never guess (A1, B17).
  if (!leadEmail) {
    throw ammError_("review", "it couldn't tell who to reply to (" + contact.reason + ")" +
      (contact.name ? ". Name in the email: " + contact.name : "") +
      (contact.phone ? ". Phone in the email: " + contact.phone : ""));
  }

  // Where the draft goes. A person's own email (or their Reply-To) is
  // answered in its thread. A portal/form notification or a teammate's
  // forward isn't a conversation with the lead: answer in the lead's
  // existing thread if there is one, else start a new one.
  var inThread = contact.source === "direct" || contact.source === "reply_to";
  var threadId = inThread ? email.threadId : previousProfile.last_thread_id;
  var messageId = inThread ? email.messageIdHeader : previousProfile.last_message_id;
  var subject = inThread ? email.subject : (previousProfile.last_subject || newThreadSubject_(result));
  var emailText = drafterEmailText_(email);

  // Merge into the lead's full stored profile (memory spans threads).
  var profile = upsertLead(leadEmail, result, emailText, threadId, messageId, subject, contact);
  Logger.log("Full profile: " + JSON.stringify(profile));

  var replyText;
  var proposingTimes = false;
  if (profile.ready_to_book && !profile.times_proposed) {
    Logger.log("Lead is ready to book - checking real calendar availability...");
    var slots = getAvailableSlots(14);
    Logger.log("Found " + slots.length + " available slot(s) on calendar.");
    replyText = proposeTimes(profile, slots);
    proposingTimes = true;
  } else if (profile.times_proposed) {
    Logger.log("Times already proposed earlier - short acknowledgment only...");
    replyText = draftConfirmationAck(profile, emailText);
  } else {
    Logger.log("Drafting reply using FULL profile (not just this one email)...");
    replyText = draftReply(profile, emailText);
  }
  if (!replyText) throw ammError_("item", "the drafted reply came back empty");

  var draft = createDraftReply_(leadEmail, subject, replyText, threadId, messageId);
  // The Advanced Gmail service returns a plain Draft resource: use .id.
  Logger.log("Draft created in Gmail (draft id: " + (draft && draft.id) + ") to " + leadEmail);
  if (!threadId && draft && draft.message && draft.message.threadId) {
    // A new conversation: later drafts and follow-ups go in this thread.
    setLeadThread(leadEmail, draft.message.threadId, subject);
  }

  // Only after the draft exists, so a failed draft is retried as a proposal.
  if (proposingTimes) markTimesProposed(leadEmail);

  // Notify the agent (one real email, to the agent only) the first time
  // a lead confirms a showing time. A bare "closing"-style reply that
  // arrives while confirmation was pending counts as a confirmation.
  var intent = result.intent;
  var isConfirmation = (intent === "confirming_time") ||
    (intent === "closing" && awaitingConfirmation);
  if (isConfirmation && !alreadyNotified) {
    sendAgentSummary(profile, leadEmail,
      "Lead confirmed a showing time - full details below");
    markConfirmingNotified(leadEmail);
    Logger.log("Agent notified with complete lead summary.");
  }
  return "drafted";
}

/** The lead's email for the drafter: quoted replies stripped, length capped. */
function drafterEmailText_(email) {
  var text = stripQuoted_(email.body);
  if (text.length > DRAFTER_MAX_BODY) text = text.slice(0, DRAFTER_MAX_BODY) + "\n[...]";
  return text || "(no text in this email)";
}

/** Subject for a first email to a lead found in a portal/form notification. */
function newThreadSubject_(result) {
  var ref = String(result.property_reference || "").replace(/\s+/g, " ").trim();
  if (ref && ref.length <= 60) return "About " + ref;
  return "Your home search";
}

/**
 * Hands an email to the agent: label, mark processed, alert. Called when
 * AutoMyMail can't tell who the lead is ("review"), or after MAX_ATTEMPTS
 * failed runs. `email` is null if the message couldn't be opened.
 */
function parkEmail_(email, id, processed, err, attempts) {
  try {
    if (email) guardLabelNeedsReview_(email.thread);
  } catch (e) {
    Logger.log("(Could not add the needs-review label: " + e.message + ")");
  }
  try {
    markAsProcessed_(id);
    processed[id] = true;
  } catch (e) {
    Logger.log("(Could not mark the parked email processed: " + e.message + ")");
  }
  var review = ammErrorKind_(err) === "review";
  var what = email
    ? ["From: " + email.sender, "Subject: " + email.subject]
    : ["(The message itself couldn't be opened. Gmail id: " + id + ")"];
  var intro = review
    ? ["This looks like a lead, but AutoMyMail " + err.message + ".",
       "It didn't draft anything, so nothing can go to the wrong person. Please answer it yourself."]
    : ["AutoMyMail tried " + attempts + " times and couldn't finish this email, so it stopped trying.",
       "No reply was drafted. Please answer it yourself."];
  var tail = review ? [] : ["Last error: " + err.message];
  guardAlert_(review ? "needs_review_contact" : "needs_review",
    review ? "A lead needs your review" : "An email needs your review",
    intro.concat([""], what, tail, ["",
      "In Gmail, it's under the label AutoMyMail/needs-review.",
      "(You get at most one of these alerts an hour. The label shows every parked email.)"]).join("\n"));
}

/**
 * Drafts a gentle check-in for leads sent proposed times 2+ days ago who
 * never confirmed. Port of check_stale_leads(), with retries capped: a lead
 * whose follow-up keeps failing is given up on after MAX_ATTEMPTS runs and
 * the agent is told, instead of the AI being billed every run forever.
 */
function checkStaleLeads(run) {
  run = (run && run.startMs) ? run : guardBeginRun_(); // a trigger would pass an event object
  var staleLeads = getStaleReadyLeads(2);
  for (var i = 0; i < staleLeads.length; i++) {
    var lead = staleLeads[i];
    var stop = guardShouldStop_(run);
    if (stop) {
      Logger.log("Stopping the stale-lead pass (" + stop + ").");
      break;
    }
    if (!lead.last_thread_id) {
      // Nothing to reply in; don't pay for a draft that can't be saved.
      Logger.log("Stale lead " + lead.email + " has no thread to reply in - skipping its follow-up.");
      markFollowUpSent(lead.email);
      continue;
    }
    Logger.log("Stale lead detected: " + lead.email + " - drafting a check-in");
    var key = "fu_" + lead.email;
    try {
      var text = draftFollowUp(lead);
      if (!text) throw ammError_("item", "the follow-up draft came back empty");
      createDraftReply_(lead.email, lead.last_subject || "Following up",
        text, lead.last_thread_id, lead.last_message_id);
      markFollowUpSent(lead.email);
      guardClearAttempts_(key);
      Logger.log("Follow-up draft created for " + lead.email);
    } catch (e) {
      var outcome = guardHandleFailure_(key, e, function (err, attempts) {
        parkFollowUp_(lead, err, attempts);
      });
      if (outcome === "blocked" || outcome === "fatal" || outcome === "retriable") {
        guardStopRun_(run, outcome);
      }
    }
  }
  return staleLeads.length;
}

function parkFollowUp_(lead, err, attempts) {
  try {
    markFollowUpSent(lead.email);
  } catch (e) {
    Logger.log("(Could not mark the follow-up done: " + e.message + ")");
  }
  guardAlert_("followup_failed", "A follow-up needs your attention", [
    "AutoMyMail tried " + attempts + " times to draft a check-in for " + lead.email + " and couldn't.",
    "It won't try again for this lead. Please follow up yourself if you still want to.",
    "",
    "Last error: " + err.message
  ].join("\n"));
}

/** The single entry point the time trigger calls. */
function runCheck() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(0)) {
    Logger.log("Another AutoMyMail run is still going - skipping this one.");
    return;
  }
  try {
    var run = guardBeginRun_();
    var paused = guardPausedReason_();
    if (paused) {
      Logger.log("AutoMyMail is paused (" + paused + "). Run resumeAutoMyMail() to restart it.");
      return;
    }
    try {
      processNewEmails(run);
    } catch (e) {
      reportRunError_("inbox pass", e);
    }
    if (guardShouldStop_(run)) return;
    try {
      checkStaleLeads(run);
    } catch (e) {
      reportRunError_("stale-lead pass", e);
    }
  } finally {
    lock.releaseLock();
  }
}

/** An error outside any single email (e.g. the sheet is missing): log and alert. */
function reportRunError_(pass, e) {
  Logger.log("Error during " + pass + ": " + e.message + "\n" + e.stack);
  guardAlert_("run_error", "AutoMyMail hit an error", [
    "The " + pass + " stopped with an error: " + e.message,
    "",
    "It will try again on the next run. If you keep getting this email,",
    "run pauseAutoMyMail() and look at Executions in the Apps Script project."
  ].join("\n"));
}
