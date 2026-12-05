// Fault injection through the real entry point, runCheck(). Each test also
// checks the two side-effect rules: read state never changes, and the only
// emails sent go to the agent. Covers the step-a gate: A3, A4, A5, A7, B2.
const assert = require("node:assert/strict");
const { test } = require("./harness");
const { build, makeMessage, makeThread } = require("./mock");
const { claudeOk, extraction, leadThreads, firstMessage, hoursAgo } = require("./fixtures");

const T0 = Date.UTC(2026, 11, 7, 15, 0); // Mon Dec 7, 2026, 10:00 New York
const AGENT = "agent@synthetic.invalid";

function setup(opts) {
  const h = build(opts);
  h.setNow(T0);
  h.runs = (n) => { for (let i = 0; i < (n || 1); i++) h.run("runCheck()"); };
  h.paused = () => h.run("guardPausedReason_()");
  h.attempts = (msgId) => Number(h.state.props["AMM_ATTEMPTS_msg_" + msgId] || 0);
  h.alerts = (re) => h.state.sent.filter((m) => re.test(m.subj));
  h.spent = () => Number(h.state.props[Object.keys(h.state.props).find((k) => k.indexOf("AMM_COST_") === 0)] || 0);
  return h;
}

function sideEffectRules(h, threads) {
  threads.forEach((t) => t.getMessages().forEach((m) => {
    assert.equal(m.isUnread(), !m._initiallyRead, "read state changed on " + m.getId());
  }));
  h.state.sent.forEach((s) => assert.equal(s.to, AGENT, "email sent to someone other than the agent"));
}

function threadsOf(n) {
  const ts = leadThreads(n);
  ts.forEach((t) => t.getMessages().forEach((m) => { m._initiallyRead = !m.isUnread(); }));
  return ts;
}

// ---- A3: setup errors pause and alert instead of dropping leads ----

test("F01 [A3] retired model (404): pause, alert, lead kept for later; resume finishes it", () => {
  const ts = threadsOf(1);
  let broken = true;
  const ok = claudeOk();
  const h = setup({ threads: ts, claude: (c) => (broken
    ? { status: 404, body: '{"type":"error","error":{"type":"not_found_error","message":"model: claude-haiku-4-5-20251001"}}' }
    : ok(c)) });
  h.runs(1);
  const m = firstMessage(ts[0]);
  assert.ok(h.paused(), "paused");
  assert.equal(h.state.fetches.length, 1, "no retry on 404");
  assert.equal(h.processedIds().indexOf(m.getId()), -1, "not marked processed");
  assert.equal(h.alerts(/paused itself/).length, 1);
  h.runs(2);
  assert.equal(h.state.fetches.length, 1, "kill switch holds: no more API calls");
  broken = false;
  h.run("resumeAutoMyMail()");
  h.runs(1);
  assert.notEqual(h.processedIds().indexOf(m.getId()), -1);
  assert.equal(h.state.drafts.length, 1);
  sideEffectRules(h, ts);
});

test("F02 [A3] bad key (401): same, one request", () => {
  const ts = threadsOf(2);
  const h = setup({ threads: ts, claude: () => ({ status: 401 }) });
  h.runs(1);
  assert.ok(h.paused());
  assert.equal(h.state.fetches.length, 1);
  assert.equal(h.processedIds().length, 0);
  sideEffectRules(h, ts);
});

test("F03 [A3] no API key: pause and alert before any request", () => {
  const ts = threadsOf(1);
  const h = setup({ threads: ts, noKey: true });
  h.runs(1);
  assert.ok(/ANTHROPIC_API_KEY/.test(h.paused()));
  assert.equal(h.state.fetches.length, 0);
  assert.equal(h.alerts(/paused itself/).length, 1);
});

// ---- Temporary API trouble ----

test("F04 persistent 429: retried each run, breaker pauses on the 5th error, nothing parked or lost", () => {
  const ts = threadsOf(3);
  const h = setup({ threads: ts, claude: () => ({ status: 429 }) });
  h.runs(1);
  assert.equal(h.state.fetches.length, 2, "run 1: one email, two tries, then the run stops");
  h.runs(1);
  assert.equal(h.state.fetches.length, 4);
  h.runs(1);
  assert.equal(h.state.fetches.length, 5, "breaker trips on the 5th consecutive error");
  assert.ok(/5 AI errors in a row/.test(h.paused()));
  h.runs(2);
  assert.equal(h.state.fetches.length, 5);
  assert.equal(h.processedIds().length, 0, "nothing processed or parked");
  assert.equal(h.alerts(/paused itself/).length, 1);
  // Oldest first: ts[2] is the one tried every run.
  assert.equal(h.attempts(firstMessage(ts[2]).getId()), 2);
  sideEffectRules(h, ts);
});

test("F05 one 529 blip: retried in the same run, drafted, no alert", () => {
  const ts = threadsOf(1);
  let n = 0;
  const ok = claudeOk();
  const h = setup({ threads: ts, claude: (c) => (++n === 1 ? { status: 529 } : ok(c)) });
  h.runs(1);
  assert.equal(h.state.drafts.length, 1);
  assert.equal(h.processedIds().length, 1);
  assert.equal(h.state.sent.length, 0);
  assert.deepEqual(h.state.sleeps, [2000]);
});

test("F06 network failure: the run stops after the first email instead of hammering the API", () => {
  const ts = threadsOf(3);
  const h = setup({ threads: ts, claude: () => ({ throw: "Timeout: https://api.anthropic.com/v1/messages" }) });
  h.runs(1);
  assert.equal(h.state.fetches.length, 2);
  assert.equal(h.processedIds().length, 0);
  sideEffectRules(h, ts);
});

// ---- Item failures: retried a few times, then parked with a label and an alert ----

test("F07 draft creation keeps failing: billed at most 3 times, then parked, labeled, alerted", () => {
  const ts = threadsOf(1);
  const h = setup({ threads: ts, claude: claudeOk(), draftCreate: () => { throw new Error("Requested entity was not found."); } });
  h.runs(5);
  const drafting = h.state.fetches.filter((f) => f.kind === "draft").length;
  assert.equal(drafting, 3);
  assert.notEqual(h.processedIds().indexOf(firstMessage(ts[0]).getId()), -1, "parked = processed");
  assert.deepEqual(ts[0]._labels, ["AutoMyMail/needs-review"]);
  assert.equal(h.alerts(/needs your review/).length, 1);
  assert.match(h.alerts(/needs your review/)[0].body, /tried 3 times/);
  assert.equal(h.paused(), null, "an item problem doesn't pause everything");
  sideEffectRules(h, ts);
});

test("F08 unusable extractor output for one email doesn't block the next email", () => {
  const ts = threadsOf(2);
  // ts[1] is the oldest thread, so it is handled first; its extraction is garbage.
  const badBody = firstMessage(ts[1]).getPlainBody();
  const h = setup({ threads: ts, claude: (c) => {
    if (c.kind !== "extract") return { text: "Thanks.\n\nTalk soon," };
    return c.user.includes(badBody) ? { text: "not json" } : { text: extraction({ area: "Oviedo" }) };
  } });
  h.runs(1);
  assert.equal(h.processedIds().length, 1, "the good email was handled in the same run");
  assert.equal(h.state.drafts.length, 1);
  h.runs(2);
  assert.equal(h.processedIds().length, 2, "the bad one is parked after 3 attempts");
  assert.deepEqual(ts[1]._labels, ["AutoMyMail/needs-review"]);
  assert.equal(h.state.drafts.length, 1, "never drafted off a bad extraction");
  sideEffectRules(h, ts);
});

test("F09 [A4] stale follow-up whose draft keeps failing: at most 3 bills, then given up with an alert", () => {
  const h = setup({ claude: () => ({ text: "Still interested?\n\nTalk soon," }),
    draftCreate: () => { throw new Error("Requested entity was not found."); } });
  h.run("upsertLead('eve@buyer.example', {area:'Kissimmee',budget:'$300k',timeline:'3 months',property_type:'house',availability:'weekends'}, 'x', 'thread-deleted', '<m@x>', 'Re: homes')");
  h.run("markTimesProposed('eve@buyer.example')");
  const tab = h.state.ss.getSheetByName("leads");
  tab.rows[1][tab.rows[0].indexOf("last_updated")] = new Date(Date.now() - 3 * 864e5).toISOString();
  h.runs(6);
  assert.equal(h.state.fetches.length, 3);
  assert.equal(h.run("getLead('eve@buyer.example').follow_up_sent"), true);
  assert.equal(h.alerts(/follow-up needs your attention/).length, 1);
});

test("F10 empty draft text is an item failure, not an empty draft", () => {
  const ts = threadsOf(1);
  const h = setup({ threads: ts, claude: (c) => (c.kind === "extract" ? { text: extraction({ area: "Oviedo" }) } : { text: "   " }) });
  h.runs(1);
  assert.equal(h.state.drafts.length, 0);
  assert.equal(h.attempts(firstMessage(ts[0]).getId()), 1);
});

// ---- A4: the daily cap ----

test("F11 [A4] daily cap: spend never passes it, one alert, the rest wait until tomorrow", () => {
  const ts = threadsOf(6);
  const h = setup({ threads: ts, props: { DAILY_CAP_USD: "0.03" }, claude: (c) => (c.kind === "extract"
    ? { text: extraction({ area: "Oviedo" }), usage: { input_tokens: 2000, output_tokens: 200 } }
    : { text: "Thanks.\n\nTalk soon,", usage: { input_tokens: 2000, output_tokens: 300 } }) });
  h.runs(3);
  const doneDay1 = h.processedIds().length;
  assert.ok(doneDay1 >= 1 && doneDay1 < 6, "some handled, some waiting: " + doneDay1);
  assert.ok(h.spent() <= 0.03, "spent " + h.spent());
  assert.equal(h.alerts(/spending cap/).length, 1);
  const callsDay1 = h.state.fetches.length;
  h.runs(2);
  assert.equal(h.state.fetches.length, callsDay1, "no API calls once capped");
  h.setNow(T0 + 864e5);
  h.runs(3);
  assert.ok(h.processedIds().length > doneDay1, "work resumes the next day");
  sideEffectRules(h, ts);
});

// ---- Time budget, lock, kill switch ----

test("F12 time budget: stops starting new emails, carries the rest to the next run", () => {
  const ts = threadsOf(4);
  let h;
  h = setup({ threads: ts, props: { RUN_BUDGET_SEC: "1" }, claude: claudeOk(),
    onFetch: () => { h.ctx.__nowMs += 600; } });
  h.runs(1);
  assert.equal(h.processedIds().length, 1);
  assert.equal(h.state.sent.length, 0, "running out of time is normal, not an alert");
  h.runs(3);
  assert.equal(h.processedIds().length, 4);
});

test("F13 [B2] a second run while one is going does nothing", () => {
  const ts = threadsOf(2);
  const h = setup({ threads: ts, claude: claudeOk() });
  h.state.lockHeldElsewhere = true;
  h.runs(1);
  assert.equal(h.state.fetches.length, 0);
  assert.ok(h.state.logs.some((l) => /Another AutoMyMail run/.test(l)));
  h.state.lockHeldElsewhere = false;
  h.runs(1);
  assert.equal(h.processedIds().length, 2);
  assert.equal(h.state.lockHeld, false, "lock released after the run");
});

test("F14 manual kill switch: pauseAutoMyMail stops everything; resume continues", () => {
  const ts = threadsOf(2);
  const h = setup({ threads: ts, claude: claudeOk() });
  h.run("pauseAutoMyMail()");
  h.runs(2);
  assert.equal(h.state.fetches.length, 0);
  h.run("resumeAutoMyMail()");
  h.runs(1);
  assert.equal(h.processedIds().length, 2);
});

// ---- A5, A7 ----

test("F15 [A5] read state is never touched: personal mail, leads, skips and failures", () => {
  const personal = makeMessage({ from: "Mom <mom@family.example>", body: "Dinner Sunday?", date: hoursAgo(2) });
  const alreadyRead = makeMessage({ from: "Bank <alerts@bank.example>", body: "Statement ready", date: hoursAgo(3), read: true });
  const ts = threadsOf(2).concat([makeThread("p1", [personal]), makeThread("p2", [alreadyRead])]);
  [personal, alreadyRead].forEach((m) => { m._initiallyRead = !m.isUnread(); });
  const h = setup({ threads: ts, claude: (c) => {
    if (c.kind !== "extract") return { text: "Thanks.\n\nTalk soon," };
    return /Dinner|Statement/.test(c.user) ? { text: JSON.stringify({ intent: "unrelated" }) } : { text: extraction({ area: "Oviedo" }) };
  } });
  h.runs(2);
  assert.equal(h.processedIds().length, 4);
  sideEffectRules(h, ts);
  assert.equal(personal.isUnread(), true);
  assert.equal(alreadyRead.isUnread(), false);
});

test("F16 [A7] confirmation path: plain Draft resource, agent summary still sent", () => {
  const t = makeThread("c", [makeMessage({ from: "Jo <jo@buyer.example>", body: "Saturday at 1 works, see you then", date: hoursAgo(1) })]);
  const h = setup({ threads: [t], claude: (c) => (c.kind === "extract"
    ? { text: extraction({ intent: "confirming_time", availability: "Saturday 1pm" }) }
    : { text: "See you Saturday.\n\nTalk soon," }) });
  h.run("upsertLead('jo@buyer.example', {}, 'earlier', 'c', '<x@y>', 's'); markTimesProposed('jo@buyer.example')");
  h.runs(1);
  assert.equal(h.state.drafts.length, 1);
  assert.equal(h.state.sent.length, 1);
  assert.match(h.state.sent[0].subj, /Showing confirmed: jo@buyer.example/);
  assert.ok(h.state.logs.some((l) => /draft id: d1/.test(l)));
});

test("F17 a failed proposal draft doesn't mark times as proposed; the retry proposes again", () => {
  const t = makeThread("r", [makeMessage({ from: "Kai <kai@buyer.example>", body: "3/2 in Ocoee, 320k, 2 months, free weekday evenings", date: hoursAgo(1) })]);
  let fail = true;
  const sat = new Date(); sat.setDate(sat.getDate() + 3); sat.setHours(18, 0, 0, 0);
  const h = setup({ threads: [t], events: [{ title: "Available for showings", start: sat, end: new Date(sat.getTime() + 7200e3) }],
    claude: claudeOk({ area: "Ocoee", budget: "$320k", timeline: "2 months", property_type: "house", availability: "weekday evenings" }),
    draftCreate: () => { if (fail) { fail = false; throw new Error("Gmail: service unavailable"); } } });
  h.runs(1);
  assert.equal(h.run("getLead('kai@buyer.example').times_proposed"), false);
  h.runs(1);
  assert.equal(h.run("getLead('kai@buyer.example').times_proposed"), true);
  const proposals = h.state.fetches.filter((f) => f.kind === "draft" && /Exact slots/.test(f.user));
  assert.equal(proposals.length, 2, "both attempts were proposals, not an ack");
});

// ---- Errors outside a single email ----

test("F18 a broken sheet (processed tab missing) alerts instead of failing silently", () => {
  const ts = threadsOf(1);
  const h = setup({ threads: ts, claude: claudeOk() });
  const ss = h.state.ss;
  ss.sheets.splice(ss.sheets.findIndex((s) => s.name === "processed"), 1);
  h.runs(1);
  assert.equal(h.alerts(/hit an error/).length, 1);
  assert.match(h.alerts(/hit an error/)[0].body, /inbox pass/);
});

test("F19 lead sheet writes failing: retried, then parked with an alert", () => {
  const ts = threadsOf(1);
  const h = setup({ threads: ts, claude: claudeOk() });
  h.state.sheetFail = (tab) => (tab === "leads" ? "Service Spreadsheets timed out while accessing document" : null);
  h.runs(3);
  assert.equal(h.processedIds().length, 1);
  assert.equal(h.alerts(/needs your review/).length, 1);
  assert.equal(h.state.drafts.length, 0);
  sideEffectRules(h, ts);
});
