// Contact resolution (Sources.gs) and the rule filter (Filter.gs), plus the
// zero-tolerance checks of the 85-fixture rules eval. Synthetic data only.
const assert = require("node:assert/strict");
const { test } = require("./harness");
const { build } = require("./mock");
const { CTX } = require("./corpus");
const { evaluate } = require("./eval_rules");

function ctxHarness() {
  const h = build();
  h.ctx.__ctx = CTX;
  h.resolve = (email) => { h.ctx.__email = email; return JSON.parse(JSON.stringify(h.run("resolveContact_(__email, __ctx)"))); };
  h.filter = (email) => { h.ctx.__email = Object.assign({ headers: {}, threadLabels: [] }, email); return h.run("filterEmail_(__email, __ctx).reason"); };
  return h;
}

// ---- The corpus ----

test("S01 rules eval: no lead is filtered out", () => {
  assert.equal(evaluate().m.leadsFiltered, 0);
});

test("S02 rules eval: no wrong recipient (ambiguous or missing contacts go to review)", () => {
  const { rows, m } = evaluate();
  assert.equal(m.wrongRecipients, 0, rows.filter((r) => r.verdict === "WRONG_RECIPIENT").map((r) => r.id).join(", "));
  assert.equal(m.unresolvedLeads, 0);
});

test("S03 rules eval: portal/form contacts resolved >= 95%", () => {
  const { m } = evaluate();
  assert.ok(m.portalResolvedCorrectly / m.portalResolvable >= 0.95, m.portalResolvedCorrectly + "/" + m.portalResolvable);
  assert.equal(m.portalToReview, m.portalExpectedReview);
});

// ---- Resolution rules ----

test("S04 a person's email: reply to the sender", () => {
  const h = ctxHarness();
  const r = h.resolve({ sender: "Ana Example <Ana@Buyer.Example>", replyTo: "", body: "Still available?" });
  assert.equal(r.status, "resolved");
  assert.equal(r.email, "ana@buyer.example");
  assert.equal(r.name, "Ana Example");
  assert.equal(r.source, "direct");
});

test("S05 a no-reply portal email: Reply-To wins over the body", () => {
  const h = ctxHarness();
  const r = h.resolve({ sender: "Portal <leads-noreply@p.example>", replyTo: "relay123@relay.p.example",
    body: "Name: Ana\nEmail: ana@buyer.example\nPhone: 407-555-0101" });
  assert.equal(r.email, "relay123@relay.p.example");
  assert.equal(r.source, "reply_to");
  assert.equal(r.phone, "407-555-0101");
});

test("S06 a portal email with two leads is ambiguous, never guessed", () => {
  const h = ctxHarness();
  const r = h.resolve({ sender: "Leads <leads@p.example>", replyTo: "",
    body: "Full name: A\nEmail: a@buyer.example\n\nFull name: B\nEmail: b@buyer.example" });
  assert.equal(r.status, "ambiguous");
  assert.equal(r.email, "");
});

test("S07 phone-only portal lead: none, with the phone kept for the alert", () => {
  const h = ctxHarness();
  const r = h.resolve({ sender: "Portal <no-reply@p.example>", replyTo: "", body: "Name: Jo\nPhone: 407-555-0123\nComments: call me" });
  assert.equal(r.status, "none");
  assert.equal(r.phone, "407-555-0123");
});

test("S08 the agent's own address is never chosen as the lead", () => {
  const h = ctxHarness();
  const r = h.resolve({ sender: "Portal <no-reply@p.example>", replyTo: "agent@synthetic.invalid",
    body: "Name: Jo\nEmail: agent@synthetic.invalid" });
  assert.equal(r.status, "none");
});

test("S09 a teammate's forward resolves to the person inside it", () => {
  const h = ctxHarness();
  const r = h.resolve({ sender: "Tara <tara@team.example>", replyTo: "",
    body: "fyi\n\nBegin forwarded message:\n\nFrom: Ana Example <mailto:ana@buyer.example>\nSubject: house\nDate: today\n\nIs it available?" });
  assert.equal(r.email, "ana@buyer.example");
  assert.equal(r.source, "forwarded_direct");
  assert.equal(r.forwardedBy, "tara@team.example");
});

test("S10 a signature's 'Email:' line doesn't steal the sender's own email", () => {
  const h = ctxHarness();
  const r = h.resolve({ sender: "Ned <ned@buyer.example>", replyTo: "",
    body: "Pool home please.\n\nNed\nPhone: 407-555-0800\nEmail: assistant@help.example" });
  assert.equal(r.email, "ned@buyer.example");
});

test("S11 stripQuoted_ drops quoted replies, keeps forwards", () => {
  const h = ctxHarness();
  h.ctx.__b = "Saturday works.\n\nOn Mon, Dec 7, 2026 at 10:00 AM Cam <a@x.example> wrote:\n> old text\n> Email: a@x.example";
  assert.equal(h.run("stripQuoted_(__b)"), "Saturday works.");
  h.ctx.__b = "Sunday.\nOn Mon, Dec 7, 2026 at 10:00 AM Cam <\na@x.example> wrote:\n> old";
  assert.equal(h.run("stripQuoted_(__b)"), "Sunday.");
  h.ctx.__b = "ok\n---------- Forwarded message ---------\nFrom: A <a@b.example>\n\nhi";
  assert.match(h.run("stripQuoted_(__b)"), /Forwarded message[\s\S]*hi$/);
});

test("S12 parseContactBlock_ reads English and Spanish labels, joins first + last name", () => {
  const h = ctxHarness();
  h.ctx.__b = "First Name: Val\nLast Name: Sample\nCorreo electrónico: val@buyer.example\nTeléfono: (407) 555-0500\nMessage: hi";
  const b = JSON.parse(JSON.stringify(h.run("parseContactBlock_(__b)")));
  assert.deepEqual(b.emails, ["val@buyer.example"]);
  assert.deepEqual(b.names, ["Val Sample"]);
  assert.equal(b.phones.length, 1);
});

// ---- Filter rules ----

test("F01 filter: own mail, system mail, do-not-process label, blocklist", () => {
  const h = ctxHarness();
  assert.equal(h.filter({ sender: "Cam <cam.agent@brokerage.example>", subject: "x", body: "" }), "own_mail");
  assert.equal(h.filter({ sender: "a@b.example", subject: "[AutoMyMail] alert", body: "" }), "system_mail");
  assert.equal(h.filter({ sender: "a@b.example", subject: "x", body: "", threadLabels: ["AutoMyMail/do-not-process"] }), "do_not_process_label");
  h.ctx.__ctx = Object.assign({}, CTX, { blocked: ["family.example", "x@y.example"] });
  assert.equal(h.filter({ sender: "Mom <mom@family.example>", subject: "x", body: "" }), "blocked_sender");
  assert.equal(h.filter({ sender: "x@y.example", subject: "x", body: "" }), "blocked_sender");
});

test("F02 filter: a known source passes even with bulk headers; others with bulk headers don't", () => {
  const h = ctxHarness();
  assert.equal(h.filter({ sender: "no-reply@mail.zillow.com", subject: "x", body: "", headers: { listUnsubscribe: "<u>" } }), "known_source");
  assert.equal(h.filter({ sender: "news@n.example", subject: "x", body: "", headers: { listUnsubscribe: "<u>" } }), "bulk_mail");
  assert.equal(h.filter({ sender: "news@n.example", subject: "x", body: "", headers: { precedence: "bulk" } }), "bulk_mail");
});

test("F03 filter: a no-reply form notification with a contact block passes; a plain no-reply email doesn't", () => {
  const h = ctxHarness();
  assert.equal(h.filter({ sender: "noreply@forms.example", subject: "x", body: "Name: Ana\nEmail: ana@buyer.example" }), "form_like");
  assert.equal(h.filter({ sender: "noreply@shop.example", subject: "x", body: "Your order shipped.\nEmail: agent@synthetic.invalid\nName: Cam" }), "no_reply_sender");
});

test("F04 filter: auto-replies and bounces are dropped; ordinary mail passes", () => {
  const h = ctxHarness();
  assert.equal(h.filter({ sender: "a@b.example", subject: "x", body: "", headers: { autoSubmitted: "auto-replied" } }), "auto_submitted");
  assert.equal(h.filter({ sender: "a@b.example", subject: "x", body: "", headers: { autoSubmitted: "no" } }), "default");
  assert.equal(h.filter({ sender: "MAILER-DAEMON@mx.example", subject: "x", body: "" }), "bounce");
});
