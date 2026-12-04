// Thin Apps Script mock for auditing AutoMyMail .gs files in Node.
// Synthetic data only. No network: UrlFetchApp is a stub that records calls.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

// Repo root: two levels up from docs/plan/audit_repro/
const REPO = path.resolve(__dirname, "..", "..", "..");
const GS_FILES = ["Voice.gs", "Claude.gs", "Extractor.gs", "LeadDB.gs", "Drafting.gs",
  "CalendarMatcher.gs", "Code.gs", "Setup.gs"];

const CELL_LIMIT = 50000; // Google Sheets per-cell character limit

function makeSheet(name) {
  const rows = []; // array of arrays
  const sheet = {
    name,
    rows,
    getName: () => name,
    setName: (n) => { sheet.name = n; },
    getLastRow: () => rows.length,
    getLastColumn: () => rows.reduce((m, r) => Math.max(m, r.length), 0),
    appendRow: (r) => { checkCells([r]); rows.push(r.slice()); },
    setFrozenRows: () => {},
    getRange: (row, col, numRows, numCols) => ({
      getValues: () => {
        const out = [];
        for (let i = 0; i < (numRows || 1); i++) {
          const src = rows[row - 1 + i] || [];
          const line = [];
          for (let j = 0; j < (numCols || 1); j++) {
            const v = src[col - 1 + j];
            line.push(v === undefined ? "" : v);
          }
          out.push(line);
        }
        return out;
      },
      setValues: (vals) => {
        checkCells(vals);
        vals.forEach((line, i) => {
          const r = row - 1 + i;
          while (rows.length <= r) rows.push([]);
          line.forEach((v, j) => { rows[r][col - 1 + j] = v; });
        });
      }
    })
  };
  return sheet;
}

function checkCells(vals) {
  vals.forEach((line) => line.forEach((v) => {
    if (typeof v === "string" && v.length > CELL_LIMIT) {
      throw new Error("Your input contains more than the maximum of 50000 characters in a single cell.");
    }
  }));
}

function makeSpreadsheet() {
  const sheets = [makeSheet("Sheet1")];
  return {
    sheets,
    getSheets: () => sheets,
    getSheetByName: (n) => sheets.find((s) => s.name === n) || null,
    insertSheet: (n) => { const s = makeSheet(n); sheets.push(s); return s; },
    getId: () => "SHEET_ID",
    getUrl: () => "https://example.invalid/sheet"
  };
}

let msgSeq = 0;
function makeMessage(opts) {
  const id = opts.id || ("m" + (++msgSeq));
  const m = {
    _id: id, _read: !!opts.read, _from: opts.from, _subject: opts.subject || "(subj)",
    _body: opts.body || "", _date: opts.date || new Date(), _replyTo: opts.replyTo || "",
    getId: () => id,
    getFrom: () => m._from,
    getSubject: () => m._subject,
    getHeader: (h) => (h === "Message-ID" ? "<" + id + "@synthetic.invalid>" : ""),
    getPlainBody: () => m._body,
    getReplyTo: () => m._replyTo,
    getDate: () => m._date,
    markRead: () => { m._read = true; },
    isUnread: () => !m._read
  };
  return m;
}

function makeThread(id, messages) {
  return { _id: id, _messages: messages, getId: () => id, getMessages: () => messages,
    _last: () => messages.reduce((d, m) => (m._date > d ? m._date : d), new Date(0)) };
}

function build(opts) {
  opts = opts || {};
  const state = {
    logs: [], fetches: [], drafts: [], sent: [], props: {}, ss: makeSpreadsheet(),
    threads: opts.threads || [], events: opts.events || [],
    activeUser: opts.activeUser === undefined ? "agent@synthetic.invalid" : opts.activeUser,
    claude: opts.claude || (() => ({ text: "Draft body.\n\nTalk soon," })),
    draftCreate: opts.draftCreate || null,
    now: opts.now || new Date()
  };
  state.props.LEAD_SHEET_ID = "SHEET_ID";
  if (!opts.noKey) state.props.ANTHROPIC_API_KEY = "sk-ant-synthetic-not-a-key";
  if (opts.agentEmailProp) state.props.AGENT_EMAIL = opts.agentEmailProp;

  const ctx = {
    console,
    Logger: { log: (s) => state.logs.push(String(s)) },
    PropertiesService: { getScriptProperties: () => ({
      getProperty: (k) => (k in state.props ? state.props[k] : null),
      setProperty: (k, v) => { state.props[k] = v; } }) },
    SpreadsheetApp: { openById: () => state.ss, create: () => state.ss },
    Session: { getActiveUser: () => ({ getEmail: () => state.activeUser }) },
    GmailApp: {
      search: (q, start, max) => {
        const cutoff = new Date(state.now.getTime() - 2 * 864e5);
        const hits = state.threads.filter((t) => t._messages.some((m) => m.isUnread() || m._date > cutoff));
        hits.sort((a, b) => b._last() - a._last());
        return hits.slice(start, start + max);
      },
      sendEmail: (to, subj, body) => state.sent.push({ to, subj, body })
    },
    Gmail: { Users: { Drafts: { create: (res) => {
      if (state.draftCreate) state.draftCreate(res);
      const raw = Buffer.from(res.message.raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
      const d = { id: "d" + (state.drafts.length + 1), raw, threadId: res.message.threadId };
      state.drafts.push(d);
      return { id: d.id, getId: () => d.id };
    } } } },
    CalendarApp: { getDefaultCalendar: () => ({ getEvents: (a, b) =>
      state.events.filter((e) => e.start < b && e.end > a).map((e) => ({
        getTitle: () => e.title, getStartTime: () => e.start, getEndTime: () => e.end })) }) },
    UrlFetchApp: { fetch: (url, params) => {
      const payload = JSON.parse(params.payload);
      const sys = payload.system[0].text;
      const user = payload.messages[0].content;
      const call = { model: payload.model, sysChars: sys.length, userChars: user.length,
        kind: sys.indexOf("lead-processing assistant") !== -1 ? "extract" : "draft", user };
      state.fetches.push(call);
      const r = state.claude(call);
      if (r.status && r.status >= 400) {
        return { getResponseCode: () => r.status, getContentText: () => r.body || "err" };
      }
      return { getResponseCode: () => 200, getContentText: () => JSON.stringify({
        content: [{ type: "text", text: r.text }], stop_reason: "end_turn" }) };
    } },
    Utilities: {
      sleep: () => {},
      Charset: { UTF_8: "UTF-8" },
      base64EncodeWebSafe: (s) => Buffer.from(s, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_")
    },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => {} }) }) }) },
    Browser: { inputBox: () => { throw new Error("Browser.inputBox: not available in this context"); } }
  };
  // Freeze "now" for Date-based code paths where the test needs it.
  vm.createContext(ctx);
  const src = GS_FILES.map((f) => fs.readFileSync(path.join(REPO, f), "utf8")).join("\n;\n");
  vm.runInContext(src, ctx, { filename: "automymail.gs" });
  // Create the sheet tabs as setup() would.
  vm.runInContext("PropertiesService.getScriptProperties().setProperty('LEAD_SHEET_ID','');", ctx);
  state.props.LEAD_SHEET_ID = undefined; delete state.props.LEAD_SHEET_ID;
  vm.runInContext("setup()", ctx);
  return { ctx, state, run: (code) => vm.runInContext(code, ctx) };
}

module.exports = { build, makeMessage, makeThread };
