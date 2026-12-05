/**
 * Intake.gs — which emails to look at, and loading them (audit A2).
 *
 * The old scan asked Gmail for 20 recent threads each run, including mail
 * already handled, so on a busy inbox new mail could be crowded out. Now:
 *
 * - Gmail's mailbox history lists every message added since the last run
 *   (Gmail.Users.History.list from a stored history id). Only new mail is
 *   fetched, however busy the inbox.
 * - New message ids join a queue in Script Properties (AMM_PENDING) before
 *   any is processed, so an email that isn't finished this run (time budget,
 *   cap, pause, an error) is picked up next run. Oldest first.
 * - First run, or when the stored history id is too old: fall back to a
 *   search of the last 2 days of inbox mail, alert the agent, and start a new
 *   history id from Gmail's profile. Google: an out-of-date startHistoryId
 *   "typically returns an HTTP 404", and a history id "is typically valid for
 *   at least a week, but in some rare circumstances may be valid for only a
 *   few hours".
 *   https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list
 *   https://developers.google.com/workspace/gmail/api/guides/sync
 * - Only mail still in the inbox when it's loaded is handled, as before
 *   (the old scan searched in:inbox). The history records aren't documented
 *   to carry label ids, so the check is made on the loaded message.
 *
 * The mock in test/mock.js models these REST shapes. NOT yet confirmed on a
 * live account (step c).
 */

var PROP_HISTORY_ID = "AMM_HISTORY_ID";
var PROP_PENDING = "AMM_PENDING";
var PENDING_MAX = 300;           // ~6 KB of ids; Script Properties values max out at 9 KB
var FALLBACK_QUERY = "in:inbox newer_than:2d";
var FALLBACK_MAX = 200;
var HISTORY_PAGE_SIZE = 500;   // the documented maximum
var HISTORY_MAX_PAGES = 20;
// Mail with these labels is never a lead's inbound email.
var SKIP_LABEL_IDS = ["SENT", "DRAFT", "SPAM", "TRASH", "CHAT"];

function intakeLoadPending_() {
  try {
    var v = JSON.parse(guardProps_().getProperty(PROP_PENDING) || "[]");
    return Array.isArray(v) ? v.map(String) : [];
  } catch (e) {
    return [];
  }
}

/** Saves the queue. Over PENDING_MAX, keeps the newest and alerts the agent. */
function intakeSavePending_(ids) {
  var dropped = ids.length - PENDING_MAX;
  if (dropped > 0) {
    ids = ids.slice(dropped);
    guardAlert_("backlog", "Too many emails waiting", [
      dropped + " of the oldest waiting emails were dropped from AutoMyMail's queue, because more",
      "than " + PENDING_MAX + " were waiting at once. They were NOT looked at and no replies were drafted.",
      "",
      "This usually means AutoMyMail was paused or over its daily cap for a long time on a busy inbox.",
      "Look through your inbox for leads from the last few days that have no draft."
    ].join("\n"), 24 * 60);
  }
  guardProps_().setProperty(PROP_PENDING, JSON.stringify(ids));
}

/**
 * The queue for this run: what was waiting plus what's new, minus anything
 * already processed. Saved before any email is handled.
 */
function intakeRefreshPending_(processed) {
  var seen = {};
  var out = [];
  intakeLoadPending_().concat(intakeNewMessageIds_()).forEach(function (id) {
    if (!id || seen[id] || processed[id]) return;
    seen[id] = true;
    out.push(id);
  });
  intakeSavePending_(out);
  return intakeLoadPending_();
}

/** Ids of inbound messages added since the last run, oldest first. */
function intakeNewMessageIds_() {
  var p = guardProps_();
  var start = p.getProperty(PROP_HISTORY_ID);
  if (!start) {
    Logger.log("First run: looking at the last 2 days of inbox mail.");
    return intakeCatchUp_();
  }

  var ids = [];
  var pageToken = null;
  var latest = start;
  for (var page = 0; page < HISTORY_MAX_PAGES; page++) {
    var args = { startHistoryId: start, maxResults: HISTORY_PAGE_SIZE };
    if (pageToken) args.pageToken = pageToken;
    var resp;
    try {
      resp = Gmail.Users.History.list("me", args);
    } catch (e) {
      if (!intakeHistoryExpired_(e)) throw e;
      var ids2 = intakeCatchUp_();
      guardAlert_("history_reset", "AutoMyMail caught up from a search", [
        "Gmail no longer had the change history AutoMyMail needed (this happens after a long pause).",
        "It looked at the last 2 days of inbox mail instead. Anything older that arrived while it",
        "was stopped was NOT looked at: check your inbox for leads without a draft."
      ].join("\n"));
      return ids2;
    }
    (resp.history || []).forEach(function (h) {
      (h.messagesAdded || []).forEach(function (a) {
        if (a && a.message && intakeWanted_(a.message.labelIds)) ids.push(String(a.message.id));
      });
      if (h.id) latest = String(h.id);
    });
    pageToken = resp.nextPageToken || null;
    if (!pageToken) {
      if (resp.historyId) latest = String(resp.historyId);
      break;
    }
  }
  // If pages remain, `latest` is the last record read, so the rest comes next run.
  p.setProperty(PROP_HISTORY_ID, latest);
  return ids;
}

/**
 * The 2-day search, starting history from now. History's position is read
 * BEFORE the search, so mail arriving in between is picked up next run, and
 * saved only AFTER it, so a failed search is simply tried again next run.
 */
function intakeCatchUp_() {
  var historyId = String(Gmail.Users.getProfile("me").historyId);
  var ids = intakeFallbackIds_();
  guardProps_().setProperty(PROP_HISTORY_ID, historyId);
  return ids;
}

/**
 * Gmail answers 404 when the start history id is too old. The exact error
 * text Apps Script surfaces for it is UNVERIFIED (confirm in step c); an
 * error this doesn't match reaches the agent as a run alert every run.
 */
function intakeHistoryExpired_(e) {
  var msg = String(e && e.message || e);
  return /not ?found|404|startHistoryId/i.test(msg);
}

/**
 * Skips sent mail, drafts, spam, trash and chats early when Gmail includes
 * label ids. Without them, keep the id: intakeLoadEmail_ checks the message.
 */
function intakeWanted_(labelIds) {
  if (!labelIds || !labelIds.length) return true;
  if (labelIds.indexOf("INBOX") === -1) return false;
  return !labelIds.some(function (l) { return SKIP_LABEL_IDS.indexOf(l) !== -1; });
}

/** The last 2 days of inbox mail, oldest first. */
function intakeFallbackIds_() {
  var ids = [];
  var pageToken = null;
  while (ids.length < FALLBACK_MAX) {
    var args = { q: FALLBACK_QUERY, maxResults: Math.min(100, FALLBACK_MAX - ids.length) };
    if (pageToken) args.pageToken = pageToken;
    var resp = Gmail.Users.Messages.list("me", args);
    (resp.messages || []).forEach(function (m) { ids.push(String(m.id)); });
    pageToken = resp.nextPageToken || null;
    if (!pageToken) break;
  }
  if (pageToken) {
    guardAlert_("backlog_search", "More mail than AutoMyMail could catch up on", [
      "More than " + FALLBACK_MAX + " emails arrived in the last 2 days. AutoMyMail looked at the newest " + FALLBACK_MAX + ".",
      "Check your inbox for older leads without a draft."
    ].join("\n"), 24 * 60);
  }
  return ids.reverse(); // the search lists newest first
}

/**
 * Everything the pipeline needs from one message, or null if there's
 * nothing to do: Gmail has no message for the id, or it isn't inbound inbox
 * mail (a draft, sent mail, spam, trash, a chat, archived or filtered out
 * of the inbox).
 */
function intakeLoadEmail_(id) {
  // A message that can't be opened throws. Its error text isn't documented,
  // so it's never read as "deleted": the caller retries it and, after
  // MAX_ATTEMPTS runs, parks it with an alert.
  var m = GmailApp.getMessageById(id);
  if (!m) return null;
  if (m.isDraft() || m.isInTrash() || m.isInChats() || !m.isInInbox()) return null;
  var t = m.getThread();
  if (t.isInSpam()) return null;
  return {
    id: id,
    threadId: t.getId(),
    thread: t,
    message: m,
    sender: m.getFrom(),
    replyTo: m.getReplyTo() || "",
    subject: m.getSubject() || "(no subject)",
    messageIdHeader: m.getHeader("Message-ID"),
    body: m.getPlainBody() || "",
    date: m.getDate(),
    headers: {
      listUnsubscribe: m.getHeader("List-Unsubscribe"),
      listId: m.getHeader("List-Id"),
      precedence: m.getHeader("Precedence"),
      autoSubmitted: m.getHeader("Auto-Submitted")
    },
    threadLabels: t.getLabels().map(function (l) { return l.getName(); })
  };
}
