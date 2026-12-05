/**
 * Sources.gs — works out WHO an email is about, so the reply goes to the
 * right person (audit A1, B17). Rules only, no AI call.
 *
 * A person writing directly is the easy case: reply to them (or to their
 * Reply-To, like any mail client). Lead portals and website forms are the
 * hard case: the email comes from a shared, often no-reply, address and the
 * buyer's details are in the body. For those, in order:
 *   1. a usable Reply-To header (portals often set it to the buyer or a relay);
 *   2. one email address in a labeled contact block ("Email: ...");
 *   3. exactly one other email address anywhere in the text.
 * More than one candidate (e.g. a digest of several leads) is "ambiguous" and
 * nothing is found is "none": both go to the agent for review, never guessed.
 * A teammate's forward is unwrapped first and resolved as the inner email.
 *
 * Portal email formats are NOT verified: these rules are generic on purpose.
 * Per-portal parsers come only from real, redacted samples (plan 03 §8.1).
 */

var EMAIL_RE_SOURCE = "[A-Za-z0-9._%+'-]+@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)*\\.[A-Za-z]{2,}";

// Local parts of addresses no person reads.
var NO_REPLY_LOCAL_RE = /no-?reply|do-?not-?reply|^(mailer-daemon|postmaster|bounces?|calendar-notification)$/i;
// Local parts that usually mean "a system sent this on someone's behalf".
var SYSTEM_LOCAL_RE = /^(notifications?|alerts?|leads?|forms?|wordpress|website|web|mailer|system|automated|inquiry|inquiries)([._+-].*)?$/i;

var CONTACT_LABELS = {
  email: /^(e-?mail|e-?mail address|contact e-?mail|buyer'?s? e-?mail( address)?|lead e-?mail|correo|correo electr[oó]nico)$/,
  phone: /^(phone|phone number|mobile|mobile number|cell|cell phone|contact phone|buyer'?s? phone( number)?|lead phone|tel|tel[eé]fono|telephone)$/,
  name: /^(name|full name|contact name|buyer'?s? name|lead name|nombre|nombre completo)$/,
  first: /^(first name|nombre de pila)$/,
  last: /^(last name|surname|apellido|apellidos)$/
};

var FORWARD_MARKERS = [
  /^-{5,}\s*Forwarded message\s*-{5,}\s*$/im,
  /^Begin forwarded message:\s*$/im,
  /^-{3,}\s*Mensaje reenviado\s*-{3,}\s*$/im
];

/** All email addresses in a string, lowercased, in order, without repeats. */
function findEmails_(text) {
  var re = new RegExp(EMAIL_RE_SOURCE, "g");
  var out = [];
  var m;
  while ((m = re.exec(String(text || ""))) !== null) {
    var e = m[0].toLowerCase().replace(/^['.]+|['.]+$/g, "");
    if (out.indexOf(e) === -1) out.push(e);
  }
  return out;
}

function localPart_(address) { return String(address).split("@")[0]; }
function domainOf_(address) { return String(address).split("@")[1] || ""; }

/** True if `domain` is one of `domains` or a subdomain of one. */
function domainMatches_(domain, domains) {
  domain = String(domain || "").toLowerCase();
  return (domains || []).some(function (d) {
    d = String(d).toLowerCase().trim();
    return d && (domain === d || domain.slice(-(d.length + 1)) === "." + d);
  });
}

/** "Ana Example <ana@x>" -> "Ana Example"; "" if there's no display name. */
function displayName_(fromHeader) {
  var m = String(fromHeader || "").match(/^\s*"?([^"<]+?)"?\s*</);
  return m ? m[1].trim() : "";
}

/**
 * The text a person actually wrote: drops quoted replies (">" lines and
 * everything after "On ... wrote:" or an Outlook "Original Message" line).
 * Forwarded-message blocks are kept.
 */
function stripQuoted_(body) {
  var lines = String(body || "").replace(/\r\n?/g, "\n").split("\n");
  var out = [];
  for (var i = 0; i < lines.length; i++) {
    var l = lines[i];
    var next = i + 1 < lines.length ? lines[i + 1] : "";
    if (/^\s*(On|El)\s.{3,200}(wrote|escribi[oó]):\s*$/.test(l)) break;
    if (/^\s*(On|El)\s.{3,200}$/.test(l) && /^.{0,120}(wrote|escribi[oó]):\s*$/.test(next)) break;
    if (/^\s*-{2,}\s*Original Message\s*-{2,}/i.test(l)) break;
    if (/^\s*From:\s.+$/.test(l) && /^\s*Sent:\s.+$/.test(next)) break;
    if (/^\s*>/.test(l)) continue;
    out.push(l);
  }
  return out.join("\n").trim();
}

/**
 * Reads "Label: value" lines. Returns the emails, phones and names found
 * under contact labels, and how many contact fields there were.
 */
function parseContactBlock_(text) {
  var found = { emails: [], phones: [], names: [], fieldCount: 0 };
  var first = "";
  var last = "";
  String(text || "").split("\n").forEach(function (line) {
    var m = line.match(/^\s*[*•\-]?\s*([A-Za-zÀ-ÿ' .]{2,40}?)\s*[:：]\s*(.*\S)\s*$/);
    if (!m) return;
    var label = m[1].toLowerCase().replace(/\s+/g, " ").replace(/\.$/, "").trim();
    var value = m[2].replace(/^\*+|\*+$/g, "").trim();
    if (CONTACT_LABELS.email.test(label)) {
      var emails = findEmails_(value);
      if (emails.length) {
        found.fieldCount++;
        emails.forEach(function (e) { if (found.emails.indexOf(e) === -1) found.emails.push(e); });
      }
    } else if (CONTACT_LABELS.phone.test(label)) {
      var digits = value.replace(/[^\d+]/g, "");
      if (digits.replace(/\D/g, "").length >= 10) { found.fieldCount++; found.phones.push(value); }
    } else if (CONTACT_LABELS.name.test(label)) {
      found.fieldCount++; found.names.push(value);
    } else if (CONTACT_LABELS.first.test(label)) {
      found.fieldCount++; first = value;
    } else if (CONTACT_LABELS.last.test(label)) {
      found.fieldCount++; last = value;
    }
  });
  if (first || last) found.names.unshift((first + " " + last).trim());
  return found;
}

/**
 * A labeled contact block with someone else's email or phone plus another
 * field: probably a form record or a portal notification about a person.
 */
function looksLikeFormSubmission_(body, ctx) {
  var b = parseContactBlock_(stripQuoted_(body));
  var emails = b.emails.filter(function (e) { return !ctx.agentAddresses[e]; });
  return (emails.length > 0 || b.phones.length > 0) && b.fieldCount >= 2;
}

/** If the body holds a forwarded email, its From/Reply-To/Subject and text. */
function parseForwarded_(body) {
  var text = String(body || "").replace(/\r\n?/g, "\n");
  for (var i = 0; i < FORWARD_MARKERS.length; i++) {
    var m = text.match(FORWARD_MARKERS[i]);
    if (!m) continue;
    var after = text.slice(m.index + m[0].length).replace(/^\n+/, "");
    var lines = after.split("\n");
    var headers = {};
    var j = 0;
    for (; j < lines.length && j < 12; j++) {
      var h = lines[j].match(/^\s*\**(From|Reply-To|Subject|Date|To|Cc|De|Asunto|Para|Fecha)\**:\s*(.*)$/i);
      if (!h) break;
      headers[h[1].toLowerCase()] = h[2].trim();
    }
    var from = headers.from || headers.de || "";
    if (!from) continue;
    return {
      sender: from,
      replyTo: headers["reply-to"] || "",
      subject: headers.subject || headers.asunto || "",
      body: lines.slice(j).join("\n")
    };
  }
  return null;
}

/**
 * Is this an address a system sends from, rather than a person? Judged by
 * the local part only: a portal's relay addresses (random-looking, on the
 * portal's domain) carry a real person's replies and are answered directly.
 */
function isSystemSender_(address) {
  var local = localPart_(address);
  return NO_REPLY_LOCAL_RE.test(local) || SYSTEM_LOCAL_RE.test(local);
}

/** Addresses that can never be "the lead": the agent, the sender, no-reply boxes. */
function isExcludedContact_(address, ctx, senderAddress) {
  return !address || ctx.agentAddresses[address] || address === senderAddress ||
    NO_REPLY_LOCAL_RE.test(localPart_(address));
}

/**
 * Resolves who to reply to. Returns
 *   { status: "resolved" | "ambiguous" | "none", email, name, phone, source, reason }
 * source: "direct", "reply_to", "contact_block", "body_email", or one of
 * those prefixed "forwarded_" when it came from inside a forward.
 */
function resolveContact_(email, ctx) {
  var fwd = parseForwarded_(email.body);
  if (fwd) {
    var inner = resolveFromMessage_(fwd, ctx);
    inner.source = "forwarded_" + inner.source;
    inner.forwardedBy = senderAddress_(email.sender);
    return inner;
  }
  return resolveFromMessage_(email, ctx);
}

/** The sender's address, tolerating "Name <mailto:x@y>" from forwarded headers. */
function senderAddress_(fromHeader) {
  return findEmails_(fromHeader)[0] || extractEmailAddress_(fromHeader);
}

function resolveFromMessage_(msg, ctx) {
  var from = senderAddress_(msg.sender);
  var text = stripQuoted_(msg.body);
  var block = parseContactBlock_(text);
  var labeled = block.emails.filter(function (e) { return !isExcludedContact_(e, ctx, from); });
  var info = { name: block.names[0] || "", phone: block.phones[0] || "" };

  var replyTos = findEmails_(msg.replyTo).filter(function (e) { return !isExcludedContact_(e, ctx, from); });
  // A labeled record with someone else's email AND a name field reads as a
  // form or portal notification. (A signature with "Phone:"/"Email:" lines
  // usually has no "Name:" line, so a person's own email stays theirs.)
  var formRelay = labeled.length > 0 && block.names.length > 0;
  var system = isSystemSender_(from) || formRelay;

  if (!system) {
    // A person wrote this: reply to them, or to their Reply-To like any mail client.
    var personal = replyTos.length === 1 ? replyTos[0] : from;
    if (!personal || ctx.agentAddresses[personal]) return contactResult_("none", "", info, "", "sender is the agent");
    return contactResult_("resolved", personal, { name: displayName_(msg.sender) || info.name, phone: info.phone },
      replyTos.length === 1 ? "reply_to" : "direct");
  }

  if (replyTos.length === 1) return contactResult_("resolved", replyTos[0], info, "reply_to");
  if (replyTos.length > 1) return contactResult_("ambiguous", "", info, "", "several Reply-To addresses");
  if (labeled.length === 1) return contactResult_("resolved", labeled[0], info, "contact_block");
  if (labeled.length > 1) return contactResult_("ambiguous", "", info, "", "several contact emails (a digest of more than one lead?)");

  var senderDomain = domainOf_(from);
  var loose = findEmails_(text).filter(function (e) {
    return !isExcludedContact_(e, ctx, from) && domainOf_(e) !== senderDomain &&
      !domainMatches_(domainOf_(e), ctx.sourceDomains) && !SYSTEM_LOCAL_RE.test(localPart_(e));
  });
  if (loose.length === 1) return contactResult_("resolved", loose[0], info, "body_email");
  if (loose.length > 1) return contactResult_("ambiguous", "", info, "", "several email addresses in the notification");
  return contactResult_("none", "", info, "", "no email address to reply to");
}

function contactResult_(status, email, info, source, reason) {
  return {
    status: status, email: email || "", name: info.name || "", phone: info.phone || "",
    source: source || "", reason: reason || ""
  };
}
