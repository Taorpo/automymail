// Characterization ("parity") tests: lock in the behavior of today's code that
// is correct and must survive the v2 refactor. Written before any .gs change.
// They replace the lost 20-check parity harness mentioned in the README.
const assert = require("node:assert/strict");
const { test } = require("./harness");
const { build } = require("./mock");

const plain = (x) => JSON.parse(JSON.stringify(x));

function upsert(h, email, info, body, threadId, msgId, subject) {
  h.ctx.__info = info;
  h.ctx.__args = [email, body || "body", threadId || "", msgId || "", subject || ""];
  return plain(h.run("upsertLead(__args[0], __info, __args[1], __args[2], __args[3], __args[4])"));
}

// ---- LeadDB merge rules ----

test("C01 new lead gets a row keyed by the lowercased, trimmed email", () => {
  const h = build();
  upsert(h, "  Ana@Buyer.Example ", { area: "Winter Park" });
  const rows = h.leadRows();
  assert.equal(rows.length, 1);
  assert.equal(rows[0][0], "ana@buyer.example");
});

test("C02 empty, null and missing new values never erase stored ones", () => {
  const h = build();
  upsert(h, "a@b.example", { area: "Altamonte Springs", budget: "$300k", timeline: "2 months" });
  const p = upsert(h, "a@b.example", { area: null, budget: "", availability: "weekends" });
  assert.equal(p.area, "Altamonte Springs");
  assert.equal(p.budget, "$300k");
  assert.equal(p.timeline, "2 months");
  assert.equal(p.availability, "weekends");
});

test("C03 non-empty new values overwrite stored ones", () => {
  const h = build();
  upsert(h, "a@b.example", { area: "Apopka", budget: "$250k" });
  const p = upsert(h, "a@b.example", { budget: "$275k" });
  assert.equal(p.budget, "$275k");
  assert.equal(p.area, "Apopka");
});

test("C04 must_haves: per-item dedup ('yard' is inside 'large backyard...') and new items added", () => {
  const h = build();
  upsert(h, "a@b.example", { must_haves: "large backyard for the dog" });
  const p = upsert(h, "a@b.example", { must_haves: "yard, no HOA" });
  assert.equal(p.must_haves, "large backyard for the dog, no HOA");
});

test("C05 must_haves: case-insensitive exact repeats are not added again", () => {
  const h = build();
  upsert(h, "a@b.example", { must_haves: "Pool, 3+ bedrooms" });
  const p = upsert(h, "a@b.example", { must_haves: "pool" });
  assert.equal(p.must_haves, "Pool, 3+ bedrooms");
});

test("C06 must_haves: first value is stored as given", () => {
  const h = build();
  const p = upsert(h, "a@b.example", { must_haves: "no HOA" });
  assert.equal(p.must_haves, "no HOA");
});

test("C07 vague listing reference sets listing_link_pending and blocks booking", () => {
  const h = build();
  const p = upsert(h, "a@b.example", { vague_listing_reference: true, area: "Dr. Phillips",
    budget: "$500k", timeline: "soon", property_type: "house", availability: "weekends" });
  assert.equal(p.listing_link_pending, true);
  assert.equal(p.ready_to_book, false);
});

test("C08 listing_link_pending stays set when a later email doesn't mention the listing", () => {
  const h = build();
  upsert(h, "a@b.example", { vague_listing_reference: true });
  const p = upsert(h, "a@b.example", { budget: "$400k" });
  assert.equal(p.listing_link_pending, true);
});

test("C09 a real property_reference clears listing_link_pending", () => {
  const h = build();
  upsert(h, "a@b.example", { vague_listing_reference: true });
  const p = upsert(h, "a@b.example", { property_reference: "123 Synthetic Ave, Orlando, FL" });
  assert.equal(p.listing_link_pending, false);
});

test("C10 specific listing + availability is ready to book without area/budget/type", () => {
  const h = build();
  const p = upsert(h, "a@b.example", { property_reference: "123 Synthetic Ave", availability: "Saturday morning" });
  assert.equal(p.ready_to_book, true);
});

test("C11 specific listing without availability is not ready", () => {
  const h = build();
  const p = upsert(h, "a@b.example", { property_reference: "123 Synthetic Ave" });
  assert.equal(p.ready_to_book, false);
});

test("C12 general search needs all five fields to be ready", () => {
  const h = build();
  const four = upsert(h, "a@b.example", { area: "Oviedo", budget: "$350k", timeline: "3 months", property_type: "house" });
  assert.equal(four.ready_to_book, false);
  const five = upsert(h, "a@b.example", { availability: "weekday evenings" });
  assert.equal(five.ready_to_book, true);
});

test("C13 every upsert resets follow_up_sent; times_proposed and confirming_notified persist", () => {
  const h = build();
  upsert(h, "a@b.example", { area: "Oviedo" });
  h.run("markFollowUpSent('a@b.example'); markTimesProposed('a@b.example'); markConfirmingNotified('a@b.example')");
  const p = upsert(h, "a@b.example", { budget: "$300k" });
  assert.equal(p.follow_up_sent, false);
  assert.equal(p.times_proposed, true);
  assert.equal(p.confirming_notified, true);
});

test("C14 thread id, Message-ID and subject keep their old values when the new email has none", () => {
  const h = build();
  upsert(h, "a@b.example", {}, "b1", "thread-1", "<m1@x>", "Homes in Oviedo");
  const p = upsert(h, "a@b.example", {}, "b2", "", "", "");
  assert.equal(p.last_thread_id, "thread-1");
  assert.equal(p.last_message_id, "<m1@x>");
  assert.equal(p.last_subject, "Homes in Oviedo");
});

// v2 (audit B1): the unbounded conversation_history list became a rolling
// summary of the last 3 emails, so a long thread can't outgrow its cell.
test("C15 summary keeps the last 3 emails in order, one dated line each, quotes stripped", () => {
  const h = build();
  upsert(h, "a@b.example", {}, "first");
  upsert(h, "a@b.example", {}, "second\nline two");
  upsert(h, "a@b.example", {}, "third\n\nOn Mon, Dec 7, 2026 at 9:00 AM Cam <c@x.example> wrote:\n> old");
  const p = upsert(h, "a@b.example", {}, "fourth");
  const lines = p.summary.split("\n");
  assert.equal(lines.length, 3);
  assert.match(lines[0], /^\d{4}-\d{2}-\d{2}: second line two$/);
  assert.match(lines[1], /: third$/);
  assert.match(lines[2], /: fourth$/);
});

test("C16 unknown email returns an empty profile with false flags", () => {
  const h = build();
  const p = plain(h.run("getLead('nobody@buyer.example')"));
  assert.equal(p.email, "nobody@buyer.example");
  assert.equal(p.ready_to_book, false);
  assert.equal(p.times_proposed, false);
  assert.equal(p.summary, "");
});

test("C17 boolean flags round-trip through the sheet as TRUE/FALSE text", () => {
  const h = build();
  upsert(h, "a@b.example", { property_reference: "1 Example St", availability: "weekends" });
  const tab = h.state.ss.getSheetByName("leads");
  const col = tab.rows[0].indexOf("ready_to_book");
  assert.equal(tab.rows[1][col], "TRUE");
  assert.equal(plain(h.run("getLead('a@b.example')")).ready_to_book, true);
});

test("C18 stale leads: ready, times proposed, unconfirmed, not followed up, older than cutoff", () => {
  const h = build();
  const base = { area: "Kissimmee", budget: "$300k", timeline: "3 months", property_type: "house", availability: "weekends" };
  ["stale@x.example", "fresh@x.example", "confirmed@x.example", "nudged@x.example"].forEach((e) => {
    upsert(h, e, base, "b", "t", "<m@x>", "s");
    h.run("markTimesProposed('" + e + "')");
  });
  h.run("markConfirmingNotified('confirmed@x.example'); markFollowUpSent('nudged@x.example')");
  const tab = h.state.ss.getSheetByName("leads");
  const col = tab.rows[0].indexOf("last_updated");
  const old = new Date(Date.now() - 3 * 864e5).toISOString();
  tab.rows.slice(1).forEach((r) => { if (h.shown(r[0]) !== "fresh@x.example") r[col] = old; });
  const stale = plain(h.run("getStaleReadyLeads(2)")).map((p) => p.email);
  assert.deepEqual(stale, ["stale@x.example"]);
});

// ---- Slot selection and formatting (plain code, never the model) ----

test("C19 formatSlot computes the weekday and 12-hour times in code", () => {
  const h = build();
  h.ctx.__slot = { start: new Date(2026, 7, 15, 13, 0), end: new Date(2026, 7, 15, 17, 0) };
  assert.equal(h.run("formatSlot(__slot)"), "Saturday, August 15, 2026, 1:00 PM - 5:00 PM");
});

test("C20 formatTime_ handles midnight, noon and minutes", () => {
  const h = build();
  assert.equal(h.run("formatTime_(new Date(2026, 0, 1, 0, 5))"), "12:05 AM");
  assert.equal(h.run("formatTime_(new Date(2026, 0, 1, 12, 0))"), "12:00 PM");
  assert.equal(h.run("formatTime_(new Date(2026, 0, 1, 18, 30))"), "6:30 PM");
});

function weekSlots() {
  // Wed Jan 6 2027 7pm, Sat Jan 9 2pm, Sun Jan 10 10am, Sat Jan 16 3pm
  const mk = (y, mo, d, hr, len) => ({ start: new Date(y, mo, d, hr), end: new Date(y, mo, d, hr + len), title: "Available" });
  return [mk(2027, 0, 16, 15, 1), mk(2027, 0, 6, 19, 1), mk(2027, 0, 9, 14, 4), mk(2027, 0, 10, 10, 2)];
}

test("C21 selectBestSlots matches 'weekend afternoons' and keeps chronological order", () => {
  const h = build();
  h.ctx.__slots = weekSlots();
  const r = h.run("selectBestSlots({availability: 'weekend afternoons'}, __slots)");
  assert.equal(r.usedFallback, false);
  assert.deepEqual(r.slots.map((s) => s.start.getDate()), [9, 16]);
});

test("C22 no match ('weekday mornings') falls back to the soonest slots and says so", () => {
  const h = build();
  h.ctx.__slots = weekSlots();
  const r = h.run("selectBestSlots({availability: 'weekday mornings'}, __slots)");
  assert.equal(r.usedFallback, true);
  assert.deepEqual(r.slots.map((s) => s.start.getDate()), [6, 9, 10]);
});

test("C23 at most 3 slots are proposed", () => {
  const h = build();
  h.ctx.__slots = weekSlots();
  const r = h.run("selectBestSlots({availability: ''}, __slots)");
  assert.equal(r.slots.length, 3);
});

// ---- Small helpers ----

test("C24 extractEmailAddress_ pulls and lowercases the address", () => {
  const h = build();
  assert.equal(h.run("extractEmailAddress_('Ana Example <Ana@Buyer.Example>')"), "ana@buyer.example");
  assert.equal(h.run("extractEmailAddress_(' ben@buyer.example ')"), "ben@buyer.example");
});

test("C25 stripMarkdownFence_ removes ```json fences and leaves plain JSON alone", () => {
  const h = build();
  assert.equal(h.run("stripMarkdownFence_('```json\\n{\"a\":1}\\n```')"), "{\"a\":1}");
  assert.equal(h.run("stripMarkdownFence_('  {\"a\":1} ')"), "{\"a\":1}");
});

test("C26 the agent's own [AutoMyMail] emails and own address are skipped without an API call", () => {
  const { makeMessage, makeThread } = require("./mock");
  const own = makeMessage({ from: "Agent <agent@synthetic.invalid>", body: "note to self" });
  const sys = makeMessage({ from: "Someone <x@y.example>", subject: "[AutoMyMail] Showing confirmed: z", body: "summary" });
  const h = build({ threads: [makeThread("o", [own]), makeThread("s", [sys])] });
  h.run("processNewEmails()");
  assert.equal(h.state.fetches.length, 0);
  assert.equal(h.state.drafts.length, 0);
});
