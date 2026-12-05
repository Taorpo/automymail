// Intake (Intake.gs) through the real entry point, runCheck(): which emails
// get looked at, in what order, and that none is lost between runs (A2).
// Synthetic data only.
const assert = require("node:assert/strict");
const { test } = require("./harness");
const { build, makeMessage, makeThread } = require("./mock");
const { claudeOk, leadThreads, firstMessage, hoursAgo } = require("./fixtures");

const T0 = Date.UTC(2026, 11, 7, 15, 0); // Mon Dec 7, 2026, 10:00 New York

function setup(opts) {
  const h = build(Object.assign({ claude: claudeOk() }, opts));
  h.setNow(T0);
  h.runs = (n) => { for (let i = 0; i < (n || 1); i++) h.run("runCheck()"); };
  h.extractCalls = () => h.state.fetches.filter((f) => f.kind === "extract");
  h.pending = () => JSON.parse(h.state.props.AMM_PENDING || "[]");
  h.alerts = (re) => h.state.sent.filter((m) => re.test(m.subj));
  return h;
}
const ids = (threads) => threads.map((t) => firstMessage(t).getId());

test("I01 first run: history id saved first, then the last 2 days of inbox mail, oldest first", () => {
  const old = makeThread("old", [makeMessage({ from: "Old <old@buyer.example>", body: "old", date: hoursAgo(72) })]);
  const sent = makeThread("sent", [makeMessage({ from: "Agent <agent@synthetic.invalid>", body: "x", date: hoursAgo(1), sent: true })]);
  const ts = leadThreads(3);
  const h = setup({ threads: [old, sent].concat(ts) });
  const historyAtStart = String(h.state.historyCounter);
  h.runs(1);
  assert.equal(h.state.props.AMM_HISTORY_ID, historyAtStart);
  assert.deepEqual(h.processedIds(), ids(ts).reverse(), "oldest first; 3-day-old and sent mail not looked at");
  assert.equal(h.state.searchCalls, 1);
  assert.deepEqual(h.pending(), []);
});

test("I02 later runs read Gmail's history: only mail that arrived since, no search", () => {
  const h = setup({ threads: leadThreads(2) });
  h.runs(1);
  const fresh = leadThreads(2);
  h.deliver(...fresh);
  h.runs(1);
  assert.equal(h.state.searchCalls, 1, "no second search");
  assert.equal(h.state.historyCalls, 1);
  assert.deepEqual(h.processedIds().slice(2), ids(fresh).reverse());
  assert.equal(h.state.props.AMM_HISTORY_ID, String(h.state.historyCounter));
  assert.equal(h.state.drafts.length, 4);
});

test("I03 history too old (Gmail 404): alert, catch up from the 2-day search, no duplicate drafts", () => {
  const h = setup({ threads: leadThreads(2) });
  h.runs(1);
  h.state.historyFloor = h.state.historyCounter + 1; // the stored id is now "too old"
  const fresh = leadThreads(1);
  h.deliver(...fresh);
  h.runs(1);
  assert.equal(h.alerts(/caught up from a search/).length, 1);
  assert.equal(h.state.drafts.length, 3, "the 2 old ones are not drafted again");
  assert.notEqual(h.processedIds().indexOf(firstMessage(fresh[0]).getId()), -1);
  const more = leadThreads(1);
  h.deliver(...more);
  h.runs(1);
  assert.equal(h.state.drafts.length, 4, "back on history afterwards");
  assert.equal(h.alerts(/caught up from a search/).length, 1);
});

test("I04 emails not reached this run wait in the queue and go first next run", () => {
  const ts = leadThreads(5);
  const h = setup({ threads: ts, props: { MAX_AI_EMAILS_PER_RUN: "2" } });
  h.runs(1);
  assert.equal(h.extractCalls().length, 2);
  assert.equal(h.pending().length, 3);
  const late = leadThreads(1, { hoursAgo: 0.1 });
  h.deliver(...late);
  h.runs(1);
  h.runs(1);
  assert.deepEqual(h.processedIds(), ids(ts).reverse().concat(ids(late)));
  assert.deepEqual(h.pending(), []);
});

test("I05 [A2] busy threads with handled mail never crowd out a new email", () => {
  // 2a: a 21-message thread whose first 20 were handled earlier.
  const msgs = [];
  for (let i = 0; i < 20; i++) msgs.push(makeMessage({ from: "Old Thread <old@buyer.example>", body: "old " + i, date: hoursAgo(10 - i * 0.1), read: true }));
  const newer = makeMessage({ from: "Old Thread <old@buyer.example>", body: "Any update? Can we see it Saturday?", date: hoursAgo(0.05) });
  const long = makeThread("long", msgs.concat([newer]));
  // 2b: four busy threads, all handled, newer than a new lead's thread.
  const busy = [];
  for (let b = 0; b < 4; b++) {
    const bm = [];
    for (let i = 0; i < 6; i++) bm.push(makeMessage({ from: "Busy " + b + " <busy" + b + "@buyer.example>", body: "msg " + i, date: hoursAgo(1 - b * 0.1 - i * 0.01) }));
    busy.push(makeThread("busy" + b, bm));
  }
  const lead = makeThread("lead", [makeMessage({ from: "New Lead <new@buyer.example>", body: "3/2 in Oviedo?", date: hoursAgo(2) })]);
  const h = setup({ threads: [long, lead].concat(busy) });
  msgs.forEach((m) => h.run("markAsProcessed_('" + m.getId() + "')"));
  busy.forEach((t) => t.getMessages().forEach((m) => h.run("markAsProcessed_('" + m.getId() + "')")));
  h.runs(1);
  assert.equal(h.extractCalls().length, 2);
  assert.notEqual(h.processedIds().indexOf(newer.getId()), -1);
  assert.notEqual(h.processedIds().indexOf(firstMessage(lead).getId()), -1);
});

test("I06 drafts, sent mail, spam, trash, chats and archived mail never reach the AI", () => {
  [false, true].forEach((omitLabels) => {
    const h = setup({ threads: leadThreads(1) });
    h.runs(1);
    h.state.historyOmitLabels = omitLabels;
    const mk = (labelIds, i) => makeThread("x" + i + omitLabels, [makeMessage({ from: "Someone <someone" + i + "@buyer.example>",
      body: "Looking for a 3/2 in Oviedo", labelIds, date: hoursAgo(0.5) })]);
    const odd = [["DRAFT"], ["SENT"], ["SPAM"], ["TRASH"], ["CHAT"], []].map(mk);
    h.deliver(...odd);
    h.runs(1);
    assert.equal(h.extractCalls().length, 1, "only the first run's lead (labels omitted: " + omitLabels + ")");
    assert.equal(h.state.drafts.length, 1);
    assert.deepEqual(h.pending(), []);
  });
});

test("I07 the queue keeps the newest 300 and alerts about any it drops", () => {
  const h = setup();
  h.ctx.__ids = Array.from({ length: 305 }, (_, i) => "id" + i);
  h.run("intakeSavePending_(__ids)");
  const q = h.pending();
  assert.equal(q.length, 300);
  assert.equal(q[0], "id5");
  assert.equal(h.alerts(/Too many emails waiting/).length, 1);
  assert.ok(h.state.props.AMM_PENDING.length < 9000, "fits in one Script Property");
});

test("I08 history is read page by page; a page limit carries the rest to the next run", () => {
  const h = setup({ threads: leadThreads(1) });
  h.runs(1);
  h.run("HISTORY_PAGE_SIZE = 2");
  const five = leadThreads(5);
  h.deliver(...five);
  h.runs(1);
  assert.equal(h.extractCalls().length, 6);
  h.run("HISTORY_MAX_PAGES = 1");
  const more = leadThreads(5);
  h.deliver(...more);
  h.runs(1);
  assert.equal(h.extractCalls().length, 8);
  h.runs(2);
  assert.equal(h.extractCalls().length, 11);
  assert.deepEqual(h.processedIds().slice(6), ids(more).reverse());
});

test("I09 a message Gmail can't open is retried, then handed to the agent; the rest go on", () => {
  const ts = leadThreads(2);
  const bad = firstMessage(ts[1]).getId(); // the oldest, tried first
  const h = setup({ threads: ts });
  h.state.messageFail = (id) => id === bad;
  h.runs(1);
  assert.equal(h.state.drafts.length, 1, "the other email is drafted in the same run");
  h.runs(2);
  const a = h.alerts(/An email needs your review/);
  assert.equal(a.length, 1);
  assert.match(a[0].body, new RegExp("Gmail id: " + bad));
  assert.notEqual(h.processedIds().indexOf(bad), -1);
  h.runs(1);
  assert.equal(h.alerts(/An email needs your review/).length, 1, "not retried after parking");
});

test("I10 a message deleted before the run is skipped quietly", () => {
  const h = setup({ threads: leadThreads(1) });
  h.runs(1);
  const gone = leadThreads(1);
  h.deliver(...gone);
  h.state.threads = h.state.threads.filter((t) => t !== gone[0]);
  h.runs(1);
  assert.equal(h.extractCalls().length, 1);
  assert.deepEqual(h.pending(), []);
  assert.equal(h.state.sent.length, 0);
});

test("I11 a failed first-run search is simply tried again next run; nothing is skipped", () => {
  const ts = leadThreads(2);
  const h = setup({ threads: ts });
  h.state.searchFail = () => true;
  h.runs(1);
  assert.equal(h.state.props.AMM_HISTORY_ID, undefined, "history position not saved yet");
  assert.equal(h.alerts(/hit an error/).length, 1);
  h.state.searchFail = null;
  h.runs(1);
  assert.deepEqual(h.processedIds(), ids(ts).reverse());
});
