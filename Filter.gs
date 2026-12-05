/**
 * Filter.gs — decides with rules alone (no AI call) whether an email could
 * be a lead. Mail that clearly isn't one (newsletters, receipts, bounces,
 * auto-replies, your own mail) never leaves Google. The point is privacy and
 * the Apps Script runtime quota more than money (plan 03 §2).
 *
 * The order protects recall. Mail from a known lead source, or that looks
 * like a form submission (a labeled contact block), passes even from a
 * no-reply address. When unsure, an email passes and the AI decides.
 */

var DO_NOT_PROCESS_LABEL = "AutoMyMail/do-not-process";

// Lead-portal domains. UNVERIFIED as the exact domains their notifications
// are sent from: these only stop the filter from dropping their mail, so a
// wrong guess costs at most an AI call. Add your own sources (your website's
// form service, an IDX vendor) in the LEAD_SOURCE_DOMAINS Script Property.
var DEFAULT_LEAD_SOURCE_DOMAINS = ["zillow.com", "trulia.com", "realtor.com", "homes.com", "redfin.com"];

/**
 * Returns { pass: true|false, reason }. `email` comes from intakeLoadEmail_,
 * `ctx` from buildMailContext_ (agent addresses, source domains, blocklist).
 */
function filterEmail_(email, ctx) {
  var from = senderAddress_(email.sender);
  var local = localPart_(from);
  var domain = domainOf_(from);
  var headers = email.headers || {};

  if (ctx.agentAddresses[from]) return filterResult_(false, "own_mail");
  if (String(email.subject || "").indexOf(SYSTEM_PREFIX) === 0) return filterResult_(false, "system_mail");
  if ((email.threadLabels || []).indexOf(DO_NOT_PROCESS_LABEL) !== -1) return filterResult_(false, "do_not_process_label");
  if ((ctx.blocked || []).some(function (b) { return b === from || (b.indexOf("@") === -1 && domainMatches_(domain, [b])); })) {
    return filterResult_(false, "blocked_sender");
  }
  if (domainMatches_(domain, ctx.sourceDomains)) return filterResult_(true, "known_source");

  var autoSubmitted = String(headers.autoSubmitted || "").trim().toLowerCase();
  if (autoSubmitted && autoSubmitted !== "no") return filterResult_(false, "auto_submitted");
  if (/^(mailer-daemon|postmaster)$/i.test(local)) return filterResult_(false, "bounce");
  if (headers.listUnsubscribe || headers.listId ||
      /^(bulk|list|junk)$/i.test(String(headers.precedence || "").trim())) {
    return filterResult_(false, "bulk_mail");
  }
  if (looksLikeFormSubmission_(email.body, ctx)) return filterResult_(true, "form_like");
  if (NO_REPLY_LOCAL_RE.test(local)) return filterResult_(false, "no_reply_sender");
  return filterResult_(true, "default");
}

function filterResult_(pass, reason) {
  return { pass: pass, reason: reason };
}
