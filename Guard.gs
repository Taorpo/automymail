/**
 * Guard.gs — the safety layer. Every run and every AI call goes through it.
 *
 * - Kill switch. While AMM_PAUSED is set, runCheck does nothing and no AI
 *   call is made. It is set by pauseAutoMyMail(), by a bad API key or a
 *   retired model, and by the circuit breaker. Clear it with
 *   resumeAutoMyMail().
 * - Daily spending cap. Each API response's token usage is priced and added
 *   to a ledger for today's date (script time zone). A call is refused when
 *   today's spend plus a worst-case estimate for that call would go past
 *   DAILY_CAP_USD.
 * - Circuit breaker. BREAKER_THRESHOLD API errors in a row pause everything.
 * - Attempt counter. An email or follow-up that fails is tried again on later
 *   runs, up to MAX_ATTEMPTS times. After that it is parked for review with an
 *   alert, so it is never retried (and re-billed) forever and never dropped
 *   silently.
 * - Alerts. Plain emails to the agent, throttled per kind.
 * - Time budget. No new work starts after RUN_BUDGET_SEC, so a run never hits
 *   Apps Script's 6-minute limit halfway through an email.
 * - AI emails per run. At most MAX_AI_EMAILS_PER_RUN emails reach the AI in
 *   one run; the rest wait for the next run. A flood of mail is spread out
 *   instead of spending the day's cap in one burst.
 *
 * Every setting can be overridden in Script Properties (same name).
 */

var AMM_VERSION = "2.0.0-alpha.1";

var GUARD_DEFAULTS = {
  DAILY_CAP_USD: 1.00,      // about 3x a busy solo agent's day on today's models
  MAX_ATTEMPTS: 3,          // runs, per email or follow-up
  BREAKER_THRESHOLD: 5,     // API errors in a row before pausing
  ALERT_THROTTLE_MIN: 60,   // at most one alert of each kind per hour
  RUN_BUDGET_SEC: 270,      // stop starting new work at 4.5 of the 6 minutes
  MAX_AI_EMAILS_PER_RUN: 15 // ~3 AI calls each; well inside the time budget
};

// USD per million tokens: [input, output]. Source:
// https://platform.claude.com/docs/en/about-claude/pricing (checked Dec 2026).
var MODEL_PRICES = {
  "claude-haiku-4-5-20251001": [1, 5],
  "claude-haiku-4-5": [1, 5],
  "claude-sonnet-4-6": [3, 15],
  "claude-haiku-5-5": [0.10, 0.50],
  "claude-sonnet-5-5": [2, 10]
};
// A model missing from the table is priced above every model in it, so a
// typo or an unlisted model can only make the cap stricter.
var UNKNOWN_MODEL_PRICE = [5, 25];
// 5-minute cache writes cost 1.25x the input rate. Cache reads are counted at
// the full input rate: over-counting is the safe direction for a cap.
var CACHE_WRITE_MULTIPLIER = 1.25;

var PROP_PAUSED = "AMM_PAUSED";
var PROP_COST_PREFIX = "AMM_COST_";
var PROP_ERRORS = "AMM_CONSECUTIVE_API_ERRORS";
var PROP_ATTEMPT_PREFIX = "AMM_ATTEMPTS_";
var PROP_ALERT_PREFIX = "AMM_ALERTED_";
var NEEDS_REVIEW_LABEL = "AutoMyMail/needs-review";
var LEDGER_KEEP_DAYS = 14;

/** The clock. A function so tests can move time forward. */
function ammNow_() { return Date.now(); }

function guardProps_() { return PropertiesService.getScriptProperties(); }

function guardSetting_(name) {
  var raw = guardProps_().getProperty(name);
  var n = (raw === null || raw === "") ? NaN : Number(raw);
  return (isFinite(n) && n >= 0) ? n : GUARD_DEFAULTS[name];
}

function guardDateKey_(ms) {
  return Utilities.formatDate(new Date(ms), Session.getScriptTimeZone(), "yyyy-MM-dd");
}

function guardToday_() { return guardDateKey_(ammNow_()); }

/* ------------------------------------------------------------------ */
/* Errors                                                              */
/* ------------------------------------------------------------------ */

/**
 * Every failure is one of five kinds, and the kind decides what happens:
 *   blocked   - paused, or over today's cap. Stop the run. The email isn't
 *               at fault, so nothing is counted against it.
 *   fatal     - a setup problem (bad key, retired model) or the breaker
 *               tripped. AutoMyMail is now paused and the agent alerted.
 *   retriable - the API is overloaded or unreachable. Stop the run and try
 *               again next run (counts as one attempt for the email).
 *   item      - something about this one email (unusable AI output, draft
 *               or sheet write failed). Count an attempt, move on to the next.
 *   review    - AutoMyMail can't safely act on this email and retrying won't
 *               help (e.g. it can't tell who the lead is). Park it now for
 *               the agent.
 * Errors without a kind (plain exceptions) are treated as "item".
 */
function ammError_(kind, message) {
  var e = new Error(message);
  e.ammKind = kind;
  return e;
}

function ammErrorKind_(e) {
  return (e && e.ammKind) || "item";
}

/* ------------------------------------------------------------------ */
/* Runs                                                                */
/* ------------------------------------------------------------------ */

/** Starts a run: returns the run's state and prunes old ledger entries. */
function guardBeginRun_() {
  guardPruneLedger_();
  return { startMs: ammNow_(), stopReason: "" };
}

function guardStopRun_(run, reason) {
  if (!run.stopReason) run.stopReason = reason;
}

/** Why this run should start no new work ("" means carry on). */
function guardShouldStop_(run) {
  if (run.stopReason) return run.stopReason;
  if (guardPausedReason_()) return "paused";
  if (ammNow_() - run.startMs > guardSetting_("RUN_BUDGET_SEC") * 1000) return "time budget";
  return "";
}

/* ------------------------------------------------------------------ */
/* Kill switch                                                         */
/* ------------------------------------------------------------------ */

function guardPausedReason_() {
  return guardProps_().getProperty(PROP_PAUSED);
}

function guardPause_(reason) {
  if (guardPausedReason_()) return; // keep the first reason
  guardProps_().setProperty(PROP_PAUSED, new Date(ammNow_()).toISOString() + " " + reason);
  Logger.log("AutoMyMail PAUSED: " + reason);
  guardAlert_("paused", "AutoMyMail paused itself", [
    "AutoMyMail stopped and will not call the AI or draft anything until you resume it.",
    "",
    "Reason: " + reason,
    "",
    "What to do: fix the cause, then open the Apps Script project and run resumeAutoMyMail().",
    "Nothing was marked read. Emails it didn't finish are picked up after you resume,",
    "as long as they are still unread or less than 2 days old."
  ].join("\n"), 0);
}

/** Run from the Apps Script editor to stop AutoMyMail immediately. */
function pauseAutoMyMail() {
  guardPause_("paused by hand (pauseAutoMyMail)");
}

/** Run from the Apps Script editor after fixing whatever paused it. */
function resumeAutoMyMail() {
  var p = guardProps_();
  p.deleteProperty(PROP_PAUSED);
  p.deleteProperty(PROP_ERRORS);
  Logger.log("AutoMyMail resumed.");
}

/** Run from the editor: shows pause state, today's spend and the cap. */
function showGuardStatus() {
  var s = guardStatus_();
  Logger.log(JSON.stringify(s, null, 2));
  return s;
}

function guardStatus_() {
  return {
    version: AMM_VERSION,
    paused: guardPausedReason_() || false,
    date: guardToday_(),
    spentTodayUsd: Math.round(guardSpentToday_() * 1e6) / 1e6,
    dailyCapUsd: guardSetting_("DAILY_CAP_USD"),
    consecutiveApiErrors: Number(guardProps_().getProperty(PROP_ERRORS) || 0),
    emailsWaiting: intakeLoadPending_().length
  };
}

/* ------------------------------------------------------------------ */
/* Spending cap and ledger                                             */
/* ------------------------------------------------------------------ */

function guardModelPrice_(model) {
  return MODEL_PRICES[model] || UNKNOWN_MODEL_PRICE;
}

/** Actual cost of one response, from its usage block. */
function guardCostUsd_(model, usage) {
  var price = guardModelPrice_(model);
  usage = usage || {};
  var inputTokens = (usage.input_tokens || 0) + (usage.cache_read_input_tokens || 0) +
    (usage.cache_creation_input_tokens || 0) * CACHE_WRITE_MULTIPLIER;
  return (inputTokens * price[0] + (usage.output_tokens || 0) * price[1]) / 1e6;
}

/**
 * Worst-case cost of a call before it is made: about 3 characters per input
 * token (English averages about 4; newer tokenizers count more tokens), all
 * of it as a cache write, plus every allowed output token.
 */
function guardEstimateUsd_(model, inputChars, maxTokens) {
  var price = guardModelPrice_(model);
  return (Math.ceil(inputChars / 3) * CACHE_WRITE_MULTIPLIER * price[0] + maxTokens * price[1]) / 1e6;
}

function guardSpentToday_() {
  return Number(guardProps_().getProperty(PROP_COST_PREFIX + guardToday_()) || 0);
}

/** Throws a "blocked" error unless AutoMyMail is running and this call fits under today's cap. */
function guardAllow_(model, inputChars, maxTokens) {
  var paused = guardPausedReason_();
  if (paused) throw ammError_("blocked", "AutoMyMail is paused: " + paused);
  var cap = guardSetting_("DAILY_CAP_USD");
  var spent = guardSpentToday_();
  var estimate = guardEstimateUsd_(model, inputChars, maxTokens);
  if (spent + estimate > cap) {
    guardAlert_("cap_" + guardToday_(), "AutoMyMail reached today's AI spending cap", [
      "AutoMyMail stopped calling the AI for the rest of today (" + guardToday_() + ").",
      "Spent today: $" + spent.toFixed(4) + " of a $" + cap.toFixed(2) + " daily cap.",
      "",
      "Emails that arrive now are not lost: they are handled after midnight,",
      "as long as they are still unread or less than 2 days old.",
      "",
      "If this is a normal busy day, raise DAILY_CAP_USD in Script Properties.",
      "If it isn't, something may be looping: run pauseAutoMyMail() and check the Executions log."
    ].join("\n"), 24 * 60); // once per day
    throw ammError_("blocked", "daily cap reached: $" + spent.toFixed(4) + " spent, next call up to $" +
      estimate.toFixed(4) + ", cap $" + cap.toFixed(2));
  }
}

/** Adds a successful call's cost to today's ledger and resets the error streak. */
function guardRecordUsage_(model, usage) {
  var p = guardProps_();
  var key = PROP_COST_PREFIX + guardToday_();
  var cost = guardCostUsd_(model, usage);
  p.setProperty(key, String(Number(p.getProperty(key) || 0) + cost));
  p.deleteProperty(PROP_ERRORS);
  return cost;
}

/** Counts a failed API call. Returns true if this tripped the breaker (now paused). */
function guardRecordApiError_(summary) {
  var p = guardProps_();
  var n = Number(p.getProperty(PROP_ERRORS) || 0) + 1;
  p.setProperty(PROP_ERRORS, String(n));
  if (n >= guardSetting_("BREAKER_THRESHOLD")) {
    guardPause_(n + " AI errors in a row (last one: " + summary + ")");
    return true;
  }
  return false;
}

/** Drops ledger entries and daily cap-alert markers older than LEDGER_KEEP_DAYS. */
function guardPruneLedger_() {
  var p = guardProps_();
  var oldest = guardDateKey_(ammNow_() - LEDGER_KEEP_DAYS * 864e5);
  var capAlertPrefix = PROP_ALERT_PREFIX + "cap_";
  p.getKeys().forEach(function (k) {
    var date = k.indexOf(PROP_COST_PREFIX) === 0 ? k.slice(PROP_COST_PREFIX.length)
      : k.indexOf(capAlertPrefix) === 0 ? k.slice(capAlertPrefix.length) : "";
    if (date && date < oldest) p.deleteProperty(k);
  });
}

/* ------------------------------------------------------------------ */
/* Attempts                                                            */
/* ------------------------------------------------------------------ */

function guardBumpAttempts_(key) {
  var p = guardProps_();
  var k = PROP_ATTEMPT_PREFIX + key;
  var n = Number(p.getProperty(k) || 0) + 1;
  p.setProperty(k, String(n));
  return n;
}

function guardClearAttempts_(key) {
  guardProps_().deleteProperty(PROP_ATTEMPT_PREFIX + key);
}

/**
 * Decides what a failure means for one email or follow-up.
 * Returns the error kind, or "parked" once the attempts run out, in which
 * case park(err, attempts) has been called and the counter cleared.
 */
function guardHandleFailure_(attemptKey, err, park) {
  var kind = ammErrorKind_(err);
  Logger.log("ERROR (" + kind + "): " + err.message);
  if (kind === "blocked" || kind === "fatal") return kind;
  if (kind === "review") {
    guardClearAttempts_(attemptKey);
    park(err, 0);
    return "parked";
  }
  var n = guardBumpAttempts_(attemptKey);
  var max = guardSetting_("MAX_ATTEMPTS");
  if (n >= max) {
    guardClearAttempts_(attemptKey);
    park(err, n);
    return "parked";
  }
  Logger.log("Will try again next run (attempt " + n + " of " + max + ").");
  return kind;
}

/** Puts the thread under the AutoMyMail/needs-review label. */
function guardLabelNeedsReview_(thread) {
  if (!thread) return;
  var label = GmailApp.getUserLabelByName(NEEDS_REVIEW_LABEL) || GmailApp.createLabel(NEEDS_REVIEW_LABEL);
  thread.addLabel(label);
}

/* ------------------------------------------------------------------ */
/* Alerts                                                              */
/* ------------------------------------------------------------------ */

/**
 * Where alerts and summaries go: AGENT_EMAIL, else the script's user, else
 * the Gmail account itself (the active user can be blank, audit B6).
 */
function guardAgentEmail_() {
  var tries = [
    function () { return guardProps_().getProperty("AGENT_EMAIL"); },
    function () { return Session.getActiveUser().getEmail(); },
    function () { return Session.getEffectiveUser().getEmail(); },
    function () { return Gmail.Users.getProfile("me").emailAddress; }
  ];
  for (var i = 0; i < tries.length; i++) {
    try {
      var e = String(tries[i]() || "").trim();
      if (e) return e;
    } catch (err) { /* try the next source */ }
  }
  return "";
}

/**
 * Emails the agent. Never throws. At most one alert of each kind per
 * throttleMin minutes (default ALERT_THROTTLE_MIN; 0 = always send).
 * Returns true if an email was sent.
 */
function guardAlert_(kind, subject, body, throttleMin) {
  try {
    if (throttleMin === undefined) throttleMin = guardSetting_("ALERT_THROTTLE_MIN");
    var p = guardProps_();
    var key = PROP_ALERT_PREFIX + kind;
    var now = ammNow_();
    var last = Number(p.getProperty(key) || 0);
    Logger.log("ALERT [" + kind + "] " + subject);
    if (throttleMin > 0 && last && now - last < throttleMin * 60000) {
      Logger.log("(alert not emailed: one was sent less than " + throttleMin + " min ago)");
      return false;
    }
    var to = guardAgentEmail_();
    if (!to) {
      Logger.log("(alert not emailed: no agent email known; set AGENT_EMAIL in Script Properties)");
      return false;
    }
    GmailApp.sendEmail(to, SYSTEM_PREFIX + " " + subject, body + "\n\n-- AutoMyMail " + AMM_VERSION);
    p.setProperty(key, String(now));
    return true;
  } catch (e) {
    Logger.log("(could not send alert: " + e.message + ")");
    return false;
  }
}
