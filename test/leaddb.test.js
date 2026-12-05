// The lead sheet (LeadDB.gs): text is stored as text (B10), the summary is
// bounded (B1), contact columns, and sheets made by v1 keep working.
// Synthetic data only.
const assert = require("node:assert/strict");
const { test } = require("./harness");
const { build } = require("./mock");

const plain = (x) => JSON.parse(JSON.stringify(x));
function upsert(h, email, info, body, contact) {
  h.ctx.__a = [email, info || {}, body || "body", contact || null];
  return plain(h.run("upsertLead(__a[0], __a[1], __a[2], 't', '<m@x>', 's', __a[3])"));
}
const cellOf = (h, header, row) => {
  const tab = h.state.ss.getSheetByName("leads");
  return tab.rows[row || 1][tab.rows[0].indexOf(header)];
};

test("L01 [B10] text that looks like a formula or a number is stored as text, read back unchanged", () => {
  const h = build();
  const evil = '=HYPERLINK("https://evil.example","350k")';
  upsert(h, "hal@buyer.example", { budget: evil, notes: "+1 407 555 0100", area: "$350,000", timeline: "3/2" });
  ["budget", "notes", "area", "timeline", "email"].forEach((col) => {
    assert.equal(cellOf(h, col)[0], "'", col + " is written with a leading apostrophe");
  });
  const p = plain(h.run("getLead('hal@buyer.example')"));
  assert.equal(p.budget, evil);
  assert.equal(p.notes, "+1 407 555 0100");
  assert.equal(p.area, "$350,000");
  assert.equal(cellOf(h, "ready_to_book"), "FALSE", "flags stay TRUE/FALSE");
});

test("L02 [B1] 60 long emails with quoted history: summary stays under 1,000 characters", () => {
  const h = build();
  let thread = "";
  for (let i = 0; i < 60; i++) {
    const body = "Reply " + i + ": " + "still looking, ".repeat(40) +
      "\n\nOn Mon, Dec 7, 2026 at 9:00 AM Cam <cam@x.example> wrote:\n" + thread;
    thread = body.split("\n").map((l) => "> " + l).join("\n");
    upsert(h, "dee@buyer.example", { area: "Clermont" }, body);
  }
  const p = plain(h.run("getLead('dee@buyer.example')"));
  assert.ok(p.summary.length <= 1000, String(p.summary.length));
  assert.match(p.summary, /Reply 59:/);
  assert.doesNotMatch(p.summary, /wrote:/);
  h.state.ss.getSheetByName("leads").rows.forEach((r) => r.forEach((v) => assert.ok(String(v).length < 50000)));
});

test("L03 contact details: name and phone stored; the first source is kept", () => {
  const h = build();
  upsert(h, "ana@buyer.example", {}, "hi", { name: "Ana Example", phone: "(407) 555-0101", source: "contact_block" });
  const p = upsert(h, "ana@buyer.example", {}, "again", { name: "", phone: "", source: "direct" });
  assert.equal(p.name, "Ana Example");
  assert.equal(p.phone, "(407) 555-0101");
  assert.equal(p.source, "contact_block");
  assert.ok(p.first_seen_at && p.last_inbound_at);
});

test("L04 a v1 sheet: missing columns are added; old conversation_history and the agent's own columns are untouched", () => {
  const h = build();
  const tab = h.state.ss.getSheetByName("leads");
  const v1 = ["email", "area", "budget", "timeline", "property_type", "availability", "property_reference",
    "must_haves", "ready_to_book", "confirming_notified", "times_proposed", "follow_up_sent",
    "listing_link_pending", "last_updated", "last_thread_id", "last_message_id", "last_subject", "notes",
    "conversation_history", "my_notes"];
  tab.rows.length = 0;
  tab.rows.push(v1.slice());
  const row = v1.map(() => "");
  row[0] = "old@buyer.example"; row[1] = "Sanford"; row[8] = "FALSE";
  row[18] = '["first email"]'; row[19] = "call after 5";
  tab.rows.push(row);
  const p = upsert(h, "old@buyer.example", { budget: "$300k" }, "second email");
  assert.equal(p.area, "Sanford");
  assert.equal(p.budget, "$300k");
  ["name", "phone", "source", "summary", "first_seen_at", "last_inbound_at"].forEach((c) =>
    assert.notEqual(tab.rows[0].indexOf(c), -1, c + " header added"));
  assert.equal(tab.rows[1][18], '["first email"]', "conversation_history untouched");
  assert.equal(tab.rows[1][19], "call after 5", "agent's column untouched");
  upsert(h, "new@buyer.example", { area: "Deltona" }, "hello");
  assert.equal(h.run("getLead('new@buyer.example').area"), "Deltona");
  assert.equal(h.leadRows().length, 2);
});

test("L05 setLeadThread points later drafts at a new conversation", () => {
  const h = build();
  upsert(h, "ana@buyer.example", {}, "hi");
  h.run("setLeadThread('ana@buyer.example', 'dthread9', 'Your home search')");
  const p = plain(h.run("getLead('ana@buyer.example')"));
  assert.equal(p.last_thread_id, "dthread9");
  assert.equal(p.last_message_id, "");
  assert.equal(p.last_subject, "Your home search");
});

test("L06 a v1 sheet already 26 columns wide gets room for the new columns", () => {
  const h = build();
  const tab = h.state.ss.getSheetByName("leads");
  const v1 = ["email", "area", "budget", "timeline", "property_type", "availability", "property_reference",
    "must_haves", "ready_to_book", "confirming_notified", "times_proposed", "follow_up_sent",
    "listing_link_pending", "last_updated", "last_thread_id", "last_message_id", "last_subject", "notes",
    "conversation_history", "a", "b", "c", "d", "e", "f", "g"];
  tab.rows.length = 0;
  tab.rows.push(v1.slice());
  upsert(h, "old@buyer.example", { area: "Sanford" }, "hi");
  assert.equal(tab.rows[0].length, 32);
  assert.equal(h.run("getLead('old@buyer.example').area"), "Sanford");
});
