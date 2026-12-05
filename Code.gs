/**
 * Code.gs — the orchestrator. Port of process_inbox.py + processed_tracker.py.
 *
 * runCheck() is what the time trigger calls. It does one inbox pass, then
 * one stale-lead pass, exactly like the Python run_loop did every 60s.
 *
 * Rules carried over from the prototype:
 * - Scans unread OR last-2-days mail (an agent opening a lead's email early
 *   must not make it vanish from the scan).
 * - Skips the agent's own address and anything with the [AutoMyMail]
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
 * - Every email ends one of three ways, never silently:
 *     handled   - drafted, or skipped as not needing a reply (processed);
 *     parked    - failed MAX_ATTEMPTS runs: labeled AutoMyMail/needs-review,
 *                 processed, and the agent is emailed;
 *     waiting   - a temporary failure, the cap, a pause, or the time budget
 *                 stopped it; the next run picks it up.
 */

var PROCESSED_TAB = "processed";
var SYSTEM_PREFIX = "[AutoMyMail]";

function getProcessedIds_() {
  var tab = getSheet_().getSheetByName(PROCESSED_TAB);
  var last = tab.getLastRow();
  if (last < 2) return {};
  var ids = tab.getRange(2, 1, last - 1, 1).getValues();
  var set = {};
  ids.forEach(function (r) { if (r[0]) set[String(r[0])] = true; });
  return set;
}

function markAsProcessed_(messageId) {
  getSheet_().getSheetByName(PROCESSED_TAB).appendRow([String(messageId), new Date().toISOString()]);
}

function extractEmailAddress_(fromHeader) {
  var m = String(fromHeader).match(/<([^>]+)>/);
  return (m ? m[1] : String(fromHeader)).trim().toLowerCase();
}

/** Up to 20 candidate messages: unread OR from the last 2 days. */
function getRecentEmails_() {
  var threads = GmailApp.search("in:inbox (is:unread OR newer_than:2d)", 0, 20);
  var emails = [];
  threads.forEach(function (t) {
    t.getMessages().forEach(function (m) {
      if (emails.length >= 20) return;
      emails.push({
        id: m.getId(),
        threadId: t.getId(),
        thread: t,
        message: m,
        sender: m.getFrom(),
        subject: m.getSubject() || "(no subject)",
        messageIdHeader: m.getHeader("Message-ID"),
        body: m.getPlainBody() || "(no plain text body found)"
      });
    });
  });
  return emails;
}

function getAgentEmail_() {
  return (PropertiesService.getScriptProperties().getProperty("AGENT_EMAIL") ||
    Session.getActiveUser().getEmail()).toLowerCase();
}

/**
 * The inbox pass. `run` comes from guardBeginRun_(); when this is called by
 * hand from the editor, a fresh run is started.
 * Returns the number of new (not yet processed) emails it looked at.
 */
function processNewEmails(run) {
  run = (run && run.startMs) ? run : guardBeginRun_(); // a trigger would pass an event object
  var agentEmail = getAgentEmail_();
  var processed = getProcessedIds_();
  var recentEmails = getRecentEmails_();
  var newCount = 0;

  for (var i = 0; i < recentEmails.length; i++) {
    var email = recentEmails[i];
    if (processed[email.id]) continue; // already handled

    var stop = guardShouldStop_(run);
    if (stop) {
      Logger.log("Stopping the inbox pass (" + stop + "); remaining emails wait for the next run.");
      break;
    }

    newCount++;
    Logger.log("NEW EMAIL from " + email.sender + " | " + email.subject);
    try {
      handleEmail_(email, agentEmail);
      markAsProcessed_(email.id);
      processed[email.id] = true;
      guardClearAttempts_("msg_" + email.id);
    } catch (e) {
      var outcome = guardHandleFailure_("msg_" + email.id, e, function (err, attempts) {
        parkEmail_(email, processed, err, attempts);
      });
      if (outcome === "blocked" || outcome === "fatal" || outcome === "retriable") {
        guardStopRun_(run, outcome);
      }
    }
  }

  if (newCount === 0) Logger.log("No new emails.");
  return newCount;
}

/**
 * Everything AutoMyMail does with one email. Returns normally when the email
 * is handled (drafted or deliberately skipped). Throws a classified error
 * otherwise (see ammError_ in Guard.gs); the caller decides what happens next.
 */
function handleEmail_(email, agentEmail) {
  var leadEmail = extractEmailAddress_(email.sender);

  var isSelfSent = (leadEmail === agentEmail);
  var isSystemEmail = email.subject.indexOf(SYSTEM_PREFIX) === 0;
  if (isSelfSent || isSystemEmail) {
    Logger.log("(Skipping - this is our own system email, not a real lead)");
    return;
  }

  // State BEFORE extraction: were proposed times already sent and not
  // yet confirmed? The classifier only sees this one email, so a bare
  // "Sounds good, thanks!" looks like "closing" to it — the
  // orchestration layer catches the real meaning with this context.
  var previousProfile = getLead(leadEmail);
  var alreadyNotified = previousProfile.confirming_notified;
  var awaitingConfirmation = previousProfile.times_proposed && !alreadyNotified;

  // Throws instead of guessing if the AI call fails or its answer is unusable.
  var result = extractLeadInfo(email.body);
  Logger.log("Extracted: " + JSON.stringify(result));

  if (result.intent === "unrelated" ||
      (result.intent === "closing" && !awaitingConfirmation)) {
    Logger.log("(Skipping - not something that needs a reply drafted)");
    return;
  }

  // Merge into the lead's full stored profile (memory spans threads).
  var profile = upsertLead(leadEmail, result, email.body,
    email.threadId, email.messageIdHeader, email.subject);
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
    replyText = draftConfirmationAck(profile, email.body);
  } else {
    Logger.log("Drafting reply using FULL profile (not just this one email)...");
    replyText = draftReply(profile, email.body);
  }
  if (!replyText) throw ammError_("item", "the drafted reply came back empty");

  var draft = createDraftReply_(leadEmail, email.subject, replyText,
    email.threadId, email.messageIdHeader);
  // The Advanced Gmail service returns a plain Draft resource: use .id.
  Logger.log("Draft created in Gmail (draft id: " + (draft && draft.id) + ")");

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
}

/** Gives up on an email after MAX_ATTEMPTS: label, mark processed, alert. */
function parkEmail_(email, processed, err, attempts) {
  try {
    guardLabelNeedsReview_(email.thread);
  } catch (e) {
    Logger.log("(Could not add the needs-review label: " + e.message + ")");
  }
  try {
    markAsProcessed_(email.id);
    processed[email.id] = true;
  } catch (e) {
    Logger.log("(Could not mark the parked email processed: " + e.message + ")");
  }
  guardAlert_("needs_review", "An email needs your review", [
    "AutoMyMail tried " + attempts + " times and couldn't finish this email, so it stopped trying.",
    "No reply was drafted. Please answer it yourself.",
    "",
    "From: " + email.sender,
    "Subject: " + email.subject,
    "Last error: " + err.message,
    "",
    "In Gmail, it's under the label AutoMyMail/needs-review.",
    "(You get at most one of these alerts an hour. The label shows every parked email.)"
  ].join("\n"));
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
