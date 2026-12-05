// Unit tests for Guard.gs (kill switch, cap, breaker, attempts, alerts) and
// for the classified errors in Claude.gs / Extractor.gs. Synthetic data only.
const assert = require("node:assert/strict");
const { test } = require("./harness");
const { build } = require("./mock");
const { extraction } = require("./fixtures");

const DAY = 864e5;
const T0 = Date.UTC(2026, 11, 7, 15, 0); // Mon Dec 7, 2026, 10:00 New York

function guard(opts) {
  const h = build(opts);
  h.setNow(T0);
  return h;
}

function kindOf(h, code) {
  try { h.run(code); } catch (e) { return e.ammKind || "item"; }
  return "ok";
}

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + " != " + b);

// ---- Cost ----

test("G01 cost from usage: input, cache write at 1.25x, cache read at full rate, output", () => {
  const h = guard();
  near(h.run("guardCostUsd_('claude-haiku-4-5-20251001', {input_tokens: 1e6})"), 1);
  near(h.run("guardCostUsd_('claude-haiku-4-5-20251001', {cache_creation_input_tokens: 1e6})"), 1.25);
  near(h.run("guardCostUsd_('claude-haiku-4-5-20251001', {cache_read_input_tokens: 1e6})"), 1);
  near(h.run("guardCostUsd_('claude-sonnet-4-6', {output_tokens: 1e6})"), 15);
  near(h.run("guardCostUsd_('claude-haiku-5-5', {input_tokens: 1e6, output_tokens: 1e6})"), 0.6);
});

test("G02 an unknown model is priced above every listed model", () => {
  const h = guard();
  const unknown = h.run("guardCostUsd_('claude-made-up', {input_tokens: 1e6, output_tokens: 1e6})");
  const sonnet = h.run("guardCostUsd_('claude-sonnet-4-6', {input_tokens: 1e6, output_tokens: 1e6})");
  assert.ok(unknown > sonnet);
});

test("G03 the pre-call estimate is at least the real cost of a full-length answer", () => {
  const h = guard();
  const est = h.run("guardEstimateUsd_('claude-sonnet-4-6', 4000, 300)");
  const actual = h.run("guardCostUsd_('claude-sonnet-4-6', {input_tokens: 1000, cache_creation_input_tokens: 0, output_tokens: 300})");
  assert.ok(est >= actual, est + " < " + actual);
});

// ---- Cap ----

test("G04 the cap blocks a call that would pass it, alerts once per day, and resets the next day", () => {
  const h = guard({ props: { DAILY_CAP_USD: "0.05" } });
  assert.equal(kindOf(h, "guardAllow_('claude-sonnet-4-6', 3000, 300)"), "ok");
  h.run("guardRecordUsage_('claude-sonnet-4-6', {input_tokens: 10000, output_tokens: 1000})"); // $0.045
  assert.equal(kindOf(h, "guardAllow_('claude-sonnet-4-6', 3000, 300)"), "blocked");
  h.setNow(T0 + 3600e3 * 2);
  assert.equal(kindOf(h, "guardAllow_('claude-sonnet-4-6', 3000, 300)"), "blocked");
  assert.equal(h.state.sent.length, 1, "one cap alert per day");
  assert.match(h.state.sent[0].subj, /^\[AutoMyMail\] .*spending cap/);
  h.setNow(T0 + DAY);
  assert.equal(kindOf(h, "guardAllow_('claude-sonnet-4-6', 3000, 300)"), "ok");
});

test("G05 DAILY_CAP_USD can be overridden; a bad value falls back to the default", () => {
  const h = guard({ props: { DAILY_CAP_USD: "abc", MAX_ATTEMPTS: "5" } });
  assert.equal(h.run("guardSetting_('DAILY_CAP_USD')"), 1);
  assert.equal(h.run("guardSetting_('MAX_ATTEMPTS')"), 5);
});

// ---- Kill switch and breaker ----

test("G06 pause blocks calls and alerts once; resume clears it and the error streak", () => {
  const h = guard();
  h.run("guardRecordApiError_('x'); pauseAutoMyMail(); pauseAutoMyMail()");
  assert.equal(kindOf(h, "guardAllow_('claude-haiku-4-5-20251001', 100, 100)"), "blocked");
  assert.equal(h.state.sent.length, 1);
  assert.match(h.state.sent[0].body, /resumeAutoMyMail\(\)/);
  h.run("resumeAutoMyMail()");
  assert.equal(kindOf(h, "guardAllow_('claude-haiku-4-5-20251001', 100, 100)"), "ok");
  assert.equal(h.run("guardStatus_().consecutiveApiErrors"), 0);
});

test("G07 the breaker trips on the 5th error in a row; a success in between resets the streak", () => {
  const h = guard();
  for (let i = 0; i < 4; i++) assert.equal(h.run("guardRecordApiError_('HTTP 529')"), false);
  h.run("guardRecordUsage_('claude-haiku-4-5-20251001', {input_tokens: 10})");
  for (let i = 0; i < 4; i++) assert.equal(h.run("guardRecordApiError_('HTTP 529')"), false);
  assert.equal(h.run("guardRecordApiError_('HTTP 529')"), true);
  assert.ok(h.run("guardPausedReason_()").indexOf("5 AI errors in a row") !== -1);
  assert.equal(h.state.sent.length, 1);
});

// ---- Attempts ----

test("G08 an item failure is retried until MAX_ATTEMPTS, then parked exactly once", () => {
  const h = guard();
  h.run("var __parks = 0; function __park() { __parks++; }");
  const out = [];
  for (let i = 0; i < 3; i++) out.push(h.run("guardHandleFailure_('msg_1', ammError_('item', 'bad JSON'), __park)"));
  assert.deepEqual(out, ["item", "item", "parked"]);
  assert.equal(h.run("__parks"), 1);
  assert.equal(h.state.props.AMM_ATTEMPTS_msg_1, undefined, "counter cleared after parking");
});

test("G09 blocked and fatal failures are not counted against the email", () => {
  const h = guard();
  h.run("function __park() { throw new Error('should not park'); }");
  for (let i = 0; i < 4; i++) {
    h.run("guardHandleFailure_('msg_2', ammError_('blocked', 'cap'), __park)");
    h.run("guardHandleFailure_('msg_2', ammError_('fatal', '401'), __park)");
  }
  assert.equal(h.state.props.AMM_ATTEMPTS_msg_2, undefined);
});

test("G10 a plain exception counts as an item failure", () => {
  const h = guard();
  assert.equal(h.run("guardHandleFailure_('msg_3', new Error('Sheets timed out'), function () {})"), "item");
  assert.equal(h.state.props.AMM_ATTEMPTS_msg_3, "1");
});

// ---- Alerts ----

test("G11 alerts are throttled per kind for ALERT_THROTTLE_MIN", () => {
  const h = guard();
  assert.equal(h.run("guardAlert_('needs_review', 's', 'b')"), true);
  assert.equal(h.run("guardAlert_('needs_review', 's', 'b')"), false);
  assert.equal(h.run("guardAlert_('run_error', 's', 'b')"), true);
  h.setNow(T0 + 61 * 60e3);
  assert.equal(h.run("guardAlert_('needs_review', 's', 'b')"), true);
  assert.equal(h.state.sent.length, 3);
  assert.ok(h.state.sent.every((m) => m.to === "agent@synthetic.invalid"));
});

test("G12 with no known agent address, an alert is logged and nothing throws", () => {
  // Step b: a blank active user alone isn't enough; the Gmail profile is the last fallback.
  const h = guard({ activeUser: "", effectiveUser: "", profileEmail: "" });
  assert.equal(h.run("guardAlert_('paused', 's', 'b')"), false);
  assert.equal(h.state.sent.length, 0);
  assert.ok(h.state.logs.some((l) => /AGENT_EMAIL/.test(l)));
});

// ---- Runs ----

test("G13 a run stops starting new work after RUN_BUDGET_SEC", () => {
  const h = guard();
  h.run("var __run = guardBeginRun_()");
  assert.equal(h.run("guardShouldStop_(__run)"), "");
  h.setNow(T0 + 271e3);
  assert.equal(h.run("guardShouldStop_(__run)"), "time budget");
});

test("G14 old ledger entries and cap-alert markers are pruned after 14 days", () => {
  const h = guard({ props: { "AMM_COST_2026-11-01": "0.5", "AMM_COST_2026-12-01": "0.2", "AMM_ALERTED_cap_2026-11-02": "1" } });
  h.run("guardBeginRun_()");
  assert.equal(h.state.props["AMM_COST_2026-11-01"], undefined);
  assert.equal(h.state.props["AMM_ALERTED_cap_2026-11-02"], undefined);
  assert.equal(h.state.props["AMM_COST_2026-12-01"], "0.2");
});

// ---- Claude.gs: classified errors ----

const CALL = "callClaude_('system prompt', 'user text', MODEL_HAIKU, 500)";

test("K01 success: text blocks only, usage recorded against today's cap", () => {
  const h = guard({ claude: () => ({ content: [{ type: "thinking", thinking: "x" }, { type: "text", text: "hello" }],
    usage: { input_tokens: 1000, output_tokens: 200 } }) });
  assert.equal(h.run(CALL + ".text"), "hello");
  near(Number(h.state.props["AMM_COST_2026-12-07"]), (1000 * 1 + 200 * 5) / 1e6);
});

test("K02 HTTP 401 (bad key): pause, alert, one request, no retry", () => {
  const h = guard({ claude: () => ({ status: 401 }) });
  assert.equal(kindOf(h, CALL), "fatal");
  assert.equal(h.state.fetches.length, 1);
  assert.ok(h.run("guardPausedReason_()").indexOf("HTTP 401") !== -1);
  assert.equal(h.state.sent.length, 1);
});

test("K03 HTTP 404 (retired model): pause and alert", () => {
  const h = guard({ claude: () => ({ status: 404, body: '{"type":"error","error":{"type":"not_found_error","message":"model: x"}}' }) });
  assert.equal(kindOf(h, CALL), "fatal");
  assert.ok(h.run("guardPausedReason_()").indexOf("not_found_error") !== -1);
});

test("K04 HTTP 429 then success: one retry after 2 s", () => {
  let n = 0;
  const h = guard({ claude: () => (++n === 1 ? { status: 429 } : { text: "ok" }) });
  assert.equal(h.run(CALL + ".text"), "ok");
  assert.equal(h.state.fetches.length, 2);
  assert.deepEqual(h.state.sleeps, [2000]);
  assert.equal(h.run("guardStatus_().consecutiveApiErrors"), 0);
});

test("K05 Retry-After is honored and clamped to 8 s", () => {
  let n = 0;
  const h = guard({ claude: () => (++n === 1 ? { status: 529, headers: { "Retry-After": "30" } } : { text: "ok" }) });
  h.run(CALL);
  assert.deepEqual(h.state.sleeps, [8000]);
});

test("K06 HTTP 529 twice: retriable error after 2 requests", () => {
  const h = guard({ claude: () => ({ status: 529 }) });
  assert.equal(kindOf(h, CALL), "retriable");
  assert.equal(h.state.fetches.length, 2);
  assert.equal(h.run("guardPausedReason_()"), null);
});

test("K07 network failure twice: retriable", () => {
  const h = guard({ claude: () => ({ throw: "Address unavailable: https://api.anthropic.com/v1/messages" }) });
  assert.equal(kindOf(h, CALL), "retriable");
  assert.equal(h.state.fetches.length, 2);
});

test("K08 HTTP 400: this email's problem, no retry", () => {
  const h = guard({ claude: () => ({ status: 400 }) });
  assert.equal(kindOf(h, CALL), "item");
  assert.equal(h.state.fetches.length, 1);
});

test("K09 a refusal is an item error and its usage still counts", () => {
  const h = guard({ claude: () => ({ text: "", stop_reason: "refusal", usage: { input_tokens: 500, output_tokens: 0 } }) });
  assert.equal(kindOf(h, CALL), "item");
  assert.ok(Number(h.state.props["AMM_COST_2026-12-07"]) > 0);
});

test("K10 no API key: pause and alert before any request", () => {
  const h = guard({ noKey: true });
  assert.equal(kindOf(h, CALL), "fatal");
  assert.equal(h.state.fetches.length, 0);
  assert.ok(h.run("guardPausedReason_()").indexOf("ANTHROPIC_API_KEY") !== -1);
});

test("K11 over the cap: blocked before any request", () => {
  const h = guard({ props: { DAILY_CAP_USD: "0" } });
  assert.equal(kindOf(h, CALL), "blocked");
  assert.equal(h.state.fetches.length, 0);
});

test("K12 the breaker trips mid-call and turns the error fatal", () => {
  const h = guard({ claude: () => ({ status: 529 }), props: { AMM_CONSECUTIVE_API_ERRORS: "4" } });
  assert.equal(kindOf(h, CALL), "fatal");
  assert.equal(h.state.fetches.length, 1);
  assert.ok(h.run("guardPausedReason_()"));
});

// ---- Extractor.gs ----

test("E01 extractor: invalid JSON is an item error, never 'unrelated'", () => {
  const h = guard({ claude: () => ({ text: "I can't help with that." }) });
  assert.equal(kindOf(h, "extractLeadInfo('hi')"), "item");
});

test("E02 extractor: an answer cut off by max_tokens is an item error", () => {
  const h = guard({ claude: () => ({ text: '{"intent": "new_lead", "area": "Win', stop_reason: "max_tokens" }) });
  assert.equal(kindOf(h, "extractLeadInfo('hi')"), "item");
});

test("E03 extractor: fenced valid JSON parses", () => {
  const h = guard({ claude: () => ({ text: "```json\n" + extraction({ area: "Oviedo" }) + "\n```" }) });
  assert.equal(h.run("extractLeadInfo('hi').area"), "Oviedo");
});
