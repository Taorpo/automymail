// Reproduces suspected AutoMyMail defects against the real .gs source.
// Synthetic data only; Claude and Gmail are stubbed. Run: node docs/plan/audit_repro/audit_repro.js
const { build, makeMessage, makeThread } = require("../../../test/mock");

const results = [];
function report(name, ok, detail) {
  results.push({ name, reproduced: ok, detail });
  console.log((ok ? "REPRODUCED  " : "NOT REPRO   ") + name + "\n    " + detail);
}
const hoursAgo = (h) => new Date(Date.now() - h * 3600e3);
const extractNewLead = (fields) => (call) => (call.kind === "extract"
  ? { text: JSON.stringify(Object.assign({ intent: "new_lead", area: null, budget: null, timeline: null,
      property_type: null, availability: null, property_reference: null, must_haves: null,
      vague_listing_reference: false, ready_to_book: false, notes: null }, fields)) }
  : { text: "Thanks for the details.\n\nTalk soon," });

// 1. Portal lead keyed on the no-reply sender; two leads merge into one row; draft addressed to the portal.
(function () {
  const t1 = makeThread("t1", [makeMessage({ from: "Portal Leads <leads-noreply@portal.example>", replyTo: "ana@buyer.example",
    subject: "New lead: 12 Synthetic Ln", body: "Name: Ana Example\nEmail: ana@buyer.example\nPhone: 407-555-0101\nMessage: Is this still available? Budget 350k, Winter Park.", date: hoursAgo(1) })]);
  const t2 = makeThread("t2", [makeMessage({ from: "Portal Leads <leads-noreply@portal.example>", replyTo: "ben@buyer.example",
    subject: "New lead: 99 Example Ave", body: "Name: Ben Example\nEmail: ben@buyer.example\nMessage: Want to see it this weekend. Budget 600k, Lake Nona.", date: hoursAgo(0.5) })]);
  let n = 0;
  const h = build({ threads: [t1, t2], claude: (c) => {
    if (c.kind !== "extract") return { text: "Draft.\n\nTalk soon," };
    n++;
    return extractNewLead(n === 1 ? { area: "Winter Park", budget: "$350k" } : { area: "Lake Nona", budget: "$600k" })(c);
  } });
  h.run("processNewEmails()");
  // h.leadRows() shows cells as Sheets displays them (no leading apostrophe).
  const leads = h.leadRows();
  const keys = leads.map((r) => r[0]);
  const areaCol = h.leadHeaders().indexOf("area");
  const toLines = h.state.drafts.map((d) => d.raw.split("\r\n").find((l) => l.indexOf("To: ") === 0));
  const extractorSawSender = h.state.fetches.filter((f) => f.kind === "extract").some((f) => f.user.indexOf("noreply") !== -1);
  report("portal lead keyed on From, leads merged, draft to no-reply",
    keys.length === 1 && keys[0] === "leads-noreply@portal.example" && toLines.every((l) => l === "To: leads-noreply@portal.example"),
    "lead rows=" + JSON.stringify(keys) + " area of first row=" + JSON.stringify(leads[0] && leads[0][areaCol]) +
    " draft To lines=" + JSON.stringify(toLines) + " extractor saw sender/Reply-To: " + extractorSawSender);
})();

// 2a. Cap applied before the processed filter: a long thread starves new mail.
(function () {
  const longMsgs = [];
  for (let i = 0; i < 20; i++) longMsgs.push(makeMessage({ from: "Old Thread <old@buyer.example>", body: "old " + i, date: hoursAgo(10 - i * 0.1), read: true }));
  const newInLong = makeMessage({ from: "Old Thread <old@buyer.example>", body: "Any update? Can we see it Saturday?", date: hoursAgo(0.05) });
  longMsgs.push(newInLong);
  const t = makeThread("long", longMsgs);
  const h = build({ threads: [t], claude: extractNewLead({ area: "Oviedo" }) });
  // mark the 20 old ones processed, as earlier runs would have
  longMsgs.slice(0, 20).forEach((m) => h.run("markAsProcessed_('" + m._id + "')"));
  h.run("processNewEmails()");
  h.run("processNewEmails()");
  const processedIds = h.processedIds();
  report("21st message of a thread is never processed (cap counts processed mail)",
    processedIds.indexOf(newInLong._id) === -1 && h.state.fetches.length === 0,
    "API calls over 2 runs=" + h.state.fetches.length + ", new message processed=" + (processedIds.indexOf(newInLong._id) !== -1));
})();

// 2b. Starvation across threads: 4 busy threads (6 msgs each) newer than a new lead's thread.
(function () {
  const threads = [];
  const old = [];
  for (let t = 0; t < 4; t++) {
    const ms = [];
    for (let i = 0; i < 6; i++) { const m = makeMessage({ from: "Vendor <news" + t + "@vendor.example>", body: "newsletter", date: hoursAgo(0.5 - t * 0.01 - i * 0.001), read: true }); ms.push(m); old.push(m); }
    threads.push(makeThread("busy" + t, ms));
  }
  const lead = makeMessage({ from: "Cara Example <cara@buyer.example>", body: "Hi, looking for a 3/2 in Apopka under 300k", date: hoursAgo(1) });
  threads.push(makeThread("lead", [lead]));
  const h = build({ threads, claude: extractNewLead({ area: "Apopka" }) });
  old.forEach((m) => h.run("markAsProcessed_('" + m._id + "')"));
  for (let r = 0; r < 3; r++) h.run("processNewEmails()");
  const processedIds = h.processedIds();
  report("new lead in 5th-most-recent thread never seen while 4 newer threads hold 24 msgs",
    processedIds.indexOf(lead._id) === -1,
    "lead processed after 3 runs=" + (processedIds.indexOf(lead._id) !== -1) + ", drafts=" + h.state.drafts.length);
})();

// 3. Every scanned message gets marked read, including newsletters and personal mail.
(function () {
  const ms = [makeMessage({ from: "Bank <alerts@bank.example>", body: "Your statement is ready", date: hoursAgo(1) }),
    makeMessage({ from: "Mom <mom@family.example>", body: "Dinner Sunday?", date: hoursAgo(2) })];
  const h = build({ threads: ms.map((m, i) => makeThread("p" + i, [m])), claude: (c) => ({ text: JSON.stringify({ intent: "unrelated" }) }) });
  h.run("processNewEmails()");
  report("unrelated personal mail is marked read and costs one Haiku call each",
    ms.every((m) => !m.isUnread()) && h.state.fetches.length === 2,
    "marked read=" + ms.map((m) => !m.isUnread()).join(",") + ", Haiku calls=" + h.state.fetches.length);
})();

// 4. Calendar: "Unavailable" event and an in-progress block are offered as showing slots.
(function () {
  const now = new Date();
  const later = (h) => new Date(now.getTime() + h * 3600e3);
  const events = [
    { title: "UNAVAILABLE - dentist", start: later(26), end: later(27) },
    { title: "Not available (closing)", start: later(50), end: later(52) },
    { title: "Available for showings", start: later(-2), end: later(1) }
  ];
  const h = build({ events });
  const slots = h.run("getAvailableSlots(14)");
  const picked = h.run("selectBestSlots({availability: ''}, getAvailableSlots(14))");
  const titles = picked.slots.map((s) => s.title);
  const startsInPast = picked.slots.some((s) => s.start < now);
  report("'Unavailable' events and already-started blocks are proposed",
    titles.some((t) => /unavailable|not available/i.test(t)) && startsInPast,
    "slots found=" + slots.length + ", proposed=" + JSON.stringify(titles) + ", one starts in the past=" + startsInPast);
})();

// 5. Availability keyword matching inverts "not weekends".
(function () {
  const h = build();
  const sat = new Date(); sat.setDate(sat.getDate() + ((6 - sat.getDay() + 7) % 7 || 7)); sat.setHours(10, 0, 0, 0);
  const tue = new Date(sat); tue.setDate(sat.getDate() + 3); tue.setHours(18, 0, 0, 0);
  h.ctx.__slots = [{ start: sat, end: new Date(sat.getTime() + 3600e3), title: "Available" },
    { start: tue, end: new Date(tue.getTime() + 3600e3), title: "Available" }];
  const r = h.run("selectBestSlots({availability: 'not weekends, evenings work'}, __slots)");
  report("'not weekends, evenings work' gets no match and falls back to the weekend slot",
    r.slots[0].start.getDay() === 6,
    "first proposed day=" + ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][r.slots[0].start.getDay()] + ", usedFallback=" + r.usedFallback);
})();

// 6. conversation_history overflow: quoted replies grow the cell past 50,000 chars and the lead goes dark.
(function () {
  const h = build({ claude: extractNewLead({ area: "Clermont" }) });
  let body = "";
  let failedAt = -1;
  for (let i = 1; i <= 40; i++) {
    // Each reply quotes everything before it, as most mail clients do.
    body = "Reply " + i + ": " + "we are still interested, a few more questions about schools and HOA. ".repeat(10) + "\n\nOn a previous day you wrote:\n> " + body.split("\n").join("\n> ");
    try { h.run("upsertLead('dee@buyer.example', {area:'Clermont'}, " + JSON.stringify(body) + ", 't', 'm', 's')"); }
    catch (e) { failedAt = i; break; }
  }
  report("lead's conversation_history cell exceeds 50k chars and every later email for that lead fails",
    failedAt > 0, (failedAt > 0 ? "upsert first throws at email #" + failedAt : "no upsert failed in 40 emails") +
      " (each ~700 chars new text + quoted history)");
})();

// 7. Stale-lead pass: draft creation fails after a billed Sonnet call; retried every run forever.
(function () {
  const h = build({ claude: () => ({ text: "Still interested?\n\nTalk soon," }),
    draftCreate: () => { throw new Error("Requested entity was not found."); } });
  h.run("upsertLead('eve@buyer.example', {area:'Kissimmee',budget:'$300k',timeline:'3 months',property_type:'house',availability:'weekends'}, 'x', 'thread-deleted', '<m@x>', 'Re: homes')");
  h.run("markTimesProposed('eve@buyer.example')");
  // age the lead 3 days
  const tab = h.state.ss.getSheetByName("leads");
  const col = tab.rows[0].indexOf("last_updated");
  tab.rows[1][col] = new Date(Date.now() - 3 * 864e5).toISOString();
  for (let run = 0; run < 6; run++) h.run("runCheck()");
  const sonnet = h.state.fetches.filter((f) => f.kind === "draft").length;
  report("stale follow-up re-bills Sonnet every 10 min when draft creation fails",
    sonnet === 6, "billed Sonnet calls in 6 runs (1 hour)=" + sonnet + ", alerts to the agent=" + h.state.sent.length +
      (sonnet === 6 ? " -> ~144/day for one stuck lead" : ""));
})();

// 8. Empty calendar: times_proposed is set even though no times were offered.
(function () {
  const h = build({ threads: [makeThread("f", [makeMessage({ from: "Finn <finn@buyer.example>", body: "3/2 house in Ocoee, 320k, buying in 2 months, free weekday evenings", date: hoursAgo(1) })])],
    claude: extractNewLead({ area: "Ocoee", budget: "$320k", timeline: "2 months", property_type: "house", availability: "weekday evenings" }) });
  h.run("processNewEmails()");
  const p = h.run("getLead('finn@buyer.example')");
  report("no 'available' blocks on calendar -> lead marked times_proposed with no times; agent not told",
    p.times_proposed === true && h.state.sent.length === 0,
    "times_proposed=" + p.times_proposed + ", agent alerts sent=" + h.state.sent.length);
})();

// 9. Confirmation summary omits which time the lead picked.
(function () {
  const h = build();
  const text = h.run("buildSummaryText_({area:'Winter Park', availability:'weekends'}, 'gia@buyer.example', 'Lead confirmed a showing time')");
  report("agent summary for a confirmed showing does not say which time was confirmed",
    !/\d{1,2}:\d{2}/.test(text) && text.indexOf("Saturday") === -1, JSON.stringify(text.split("\n").slice(0, 3)));
})();

// 10. If Session.getActiveUser() returns "", the agent's own sent replies are treated as leads.
(function () {
  const t = makeThread("s", [makeMessage({ from: "Agent <agent@synthetic.invalid>", body: "Here are some homes I found for you.", date: hoursAgo(1) })]);
  const h = build({ threads: [t], activeUser: "", claude: extractNewLead({ area: "Sanford" }) });
  h.run("processNewEmails()");
  report("blank active-user email -> agent's own sent mail classified and drafted as a lead",
    h.state.drafts.length === 1, "drafts created to the agent's own address=" + h.state.drafts.length + ", API calls=" + h.state.fetches.length);
})();

// 11. A cell value starting with '=' is written raw (Sheets would parse it as a formula).
(function () {
  const h = build();
  const p = h.run("upsertLead('hal@buyer.example', {budget: '=HYPERLINK(\"https://evil.example\",\"350k\")', notes: '+1 407 555 0100'}, 'b', 't', 'm', 's')");
  // Raw values as written: a leading apostrophe makes Sheets store the rest as text.
  const tab = h.state.ss.getSheetByName("leads");
  const row = tab.rows[1];
  const cell = (name) => JSON.stringify(row[tab.rows[0].indexOf(name)]);
  report("untrusted extracted text is written to Sheets unescaped (formula/number coercion)",
    row.some((v) => typeof v === "string" && /^[=+\-@]/.test(v)), "budget cell=" + cell("budget") + ", notes cell=" + cell("notes"));
})();

// 12. Extractor input size is unbounded (full plain body incl. quoted history) and the prompt cache is below the Haiku minimum.
(function () {
  const h = build();
  const sysTokens = Math.round(h.run("EXTRACTOR_SYSTEM_PROMPT").length / 4);
  const replySys = Math.round(h.run("REPLY_SYSTEM_PROMPT").length / 4);
  report("system prompts are below cacheable minimums (Haiku 4.5: 4096 tok, Sonnet 4.6: 1024 tok)",
    sysTokens < 4096 && replySys < 1024, "extractor ~" + sysTokens + " tok, reply ~" + replySys + " tok (chars/4 estimate)");
})();

// 13. storeApiKey uses Browser.inputBox, which only works in a Sheets UI context, not a standalone script.
(function () {
  const h = build();
  let err = "";
  try { h.run("storeApiKey()"); } catch (e) { err = e.message; }
  report("storeApiKey() relies on Browser.inputBox (Sheets-only) in a standalone project",
    /inputBox/.test(err), "mock (models documented behavior) threw: " + err);
})();

// 14. Missing/invalid API key (or a retired model -> 404): every email is dropped permanently, silently.
(function () {
  const ms = [makeMessage({ from: "Ivy <ivy@buyer.example>", body: "Looking for a condo downtown, 250k", date: hoursAgo(1) })];
  const h = build({ threads: [makeThread("k", ms)], claude: () => ({ status: 404, body: '{"type":"error","error":{"type":"not_found_error","message":"model: claude-haiku-4-5-20251001"}}' }) });
  h.run("runCheck()");
  const processed = h.state.ss.getSheetByName("processed").rows.length - 1;
  report("model 404 (retired) or bad key -> lead email marked processed + read, no draft, no alert; non-retriable error retried",
    processed === 1 && !ms[0].isUnread() && h.state.sent.length === 0 && h.state.fetches.length === 2,
    "processed=" + processed + ", marked read=" + !ms[0].isUnread() + ", API attempts=" + h.state.fetches.length + ", alerts=" + h.state.sent.length);
})();

// 15. A7: the Advanced Gmail service returns a plain Draft resource ({ id, message }), so
// draft.getId() throws right after the draft is saved and the "showing confirmed" alert never goes out.
// (The mock models the documented REST shape; confirm once on a throwaway Apps Script project.)
(function () {
  const t = makeThread("c", [makeMessage({ from: "Jo <jo@buyer.example>", body: "Saturday at 1 works, see you then", date: hoursAgo(1) })]);
  const h = build({ threads: [t], claude: (c) => (c.kind === "extract"
    ? { text: JSON.stringify({ intent: "confirming_time", area: null, budget: null, timeline: null, property_type: null,
        availability: "Saturday 1pm", property_reference: null, must_haves: null, vague_listing_reference: false,
        ready_to_book: false, notes: null }) }
    : { text: "See you Saturday.\n\nTalk soon," }) });
  h.run("upsertLead('jo@buyer.example', {}, 'earlier', 'c', '<x@y>', 's'); markTimesProposed('jo@buyer.example')");
  h.run("processNewEmails()");
  const crashed = h.state.logs.some((l) => /getId/.test(l));
  report("A7: draft.getId() on a plain Draft resource crashes; confirmation summary never sent",
    h.state.drafts.length === 1 && h.state.sent.length === 0 && crashed,
    "drafts=" + h.state.drafts.length + ", agent summaries sent=" + h.state.sent.length + ", getId error logged=" + crashed);
})();

console.log("\n" + results.filter((r) => r.reproduced).length + "/" + results.length + " reproduced");
