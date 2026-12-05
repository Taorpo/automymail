// Thin Apps Script mock: runs the real AutoMyMail .gs files in Node.
// Synthetic data only. No network: UrlFetchApp is a stub that records calls,
// GmailApp.sendEmail only records, and Gmail drafts live in memory.
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const REPO = path.resolve(__dirname, "..");

// Apps Script runs each file's top-level code in project file order, and
// Drafting.gs / CalendarMatcher.gs read VOICE_GUIDE at load time, so the
// order is explicit. Any .gs file not listed here fails loudly.
const GS_ORDER = ["Voice.gs", "Guard.gs", "Claude.gs", "Extractor.gs", "LeadDB.gs",
  "Drafting.gs", "CalendarMatcher.gs", "Code.gs", "Setup.gs"];

function gsFiles() {
  const onDisk = fs.readdirSync(REPO).filter((f) => f.endsWith(".gs"));
  const unlisted = onDisk.filter((f) => GS_ORDER.indexOf(f) === -1);
  if (unlisted.length) throw new Error("test/mock.js GS_ORDER is missing: " + unlisted.join(", "));
  return GS_ORDER.filter((f) => onDisk.indexOf(f) !== -1);
}

const CELL_LIMIT = 50000; // Google Sheets per-cell character limit

function makeSheet(name, state) {
  const rows = []; // array of arrays
  const fail = (op) => {
    const msg = state.sheetFail && state.sheetFail(sheet.name, op);
    if (msg) throw new Error(msg);
  };
  const sheet = {
    name,
    rows,
    getName: () => sheet.name,
    setName: (n) => { sheet.name = n; },
    getLastRow: () => rows.length,
    getLastColumn: () => rows.reduce((m, r) => Math.max(m, r.length), 0),
    appendRow: (r) => { fail("appendRow"); checkCells([r]); rows.push(r.slice()); },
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
        fail("setValues");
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

function makeSpreadsheet(state) {
  const sheets = [makeSheet("Sheet1", state)];
  return {
    sheets,
    getSheets: () => sheets,
    getSheetByName: (n) => sheets.find((s) => s.name === n) || null,
    insertSheet: (n) => { const s = makeSheet(n, state); sheets.push(s); return s; },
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
    _thread: null,
    getId: () => id,
    getFrom: () => m._from,
    getSubject: () => m._subject,
    getHeader: (h) => (h === "Message-ID" ? "<" + id + "@synthetic.invalid>" : ""),
    getPlainBody: () => m._body,
    getReplyTo: () => m._replyTo,
    getDate: () => m._date,
    getThread: () => m._thread,
    markRead: () => { m._read = true; },
    isUnread: () => !m._read
  };
  return m;
}

function makeThread(id, messages) {
  const t = {
    _id: id, _messages: messages, _labels: [],
    getId: () => id,
    getMessages: () => messages,
    addLabel: (label) => { if (t._labels.indexOf(label.getName()) === -1) t._labels.push(label.getName()); return t; },
    getLabels: () => t._labels.map((n) => ({ getName: () => n })),
    _last: () => messages.reduce((d, m) => (m._date > d ? m._date : d), new Date(0))
  };
  messages.forEach((m) => { m._thread = t; });
  return t;
}

// Default Claude stub: a plain-text reply with a plausible usage block.
function defaultClaude() {
  return { text: "Draft body.\n\nTalk soon," };
}

function build(opts) {
  opts = opts || {};
  const state = {
    logs: [], fetches: [], drafts: [], sent: [], props: {}, sleeps: [], labels: {},
    threads: opts.threads || [], events: opts.events || [],
    activeUser: opts.activeUser === undefined ? "agent@synthetic.invalid" : opts.activeUser,
    claude: opts.claude || defaultClaude,
    draftCreate: opts.draftCreate || null,
    sheetFail: opts.sheetFail || null,
    lockHeldElsewhere: false,
    lockHeld: false,
    now: opts.now || new Date()
  };
  state.ss = makeSpreadsheet(state);
  if (!opts.noKey) state.props.ANTHROPIC_API_KEY = "sk-ant-synthetic-not-a-key";
  if (opts.agentEmailProp) state.props.AGENT_EMAIL = opts.agentEmailProp;
  Object.assign(state.props, opts.props || {});

  const scriptProps = {
    getProperty: (k) => (Object.prototype.hasOwnProperty.call(state.props, k) ? state.props[k] : null),
    setProperty: (k, v) => { state.props[k] = String(v); return scriptProps; },
    deleteProperty: (k) => { delete state.props[k]; return scriptProps; },
    getKeys: () => Object.keys(state.props),
    getProperties: () => Object.assign({}, state.props)
  };

  const ctx = {
    console,
    Logger: { log: (s) => state.logs.push(String(s)) },
    PropertiesService: { getScriptProperties: () => scriptProps },
    LockService: { getScriptLock: () => ({
      tryLock: () => {
        if (state.lockHeldElsewhere || state.lockHeld) return false;
        state.lockHeld = true;
        return true;
      },
      releaseLock: () => { state.lockHeld = false; },
      hasLock: () => state.lockHeld
    }) },
    SpreadsheetApp: { openById: () => state.ss, create: () => state.ss },
    Session: {
      getActiveUser: () => ({ getEmail: () => state.activeUser }),
      getScriptTimeZone: () => "America/New_York"
    },
    GmailApp: {
      search: (q, start, max) => {
        const cutoff = new Date(state.now.getTime() - 2 * 864e5);
        const hits = state.threads.filter((t) => t._messages.some((m) => m.isUnread() || m._date > cutoff));
        hits.sort((a, b) => b._last() - a._last());
        return hits.slice(start, start + max);
      },
      sendEmail: (to, subj, body) => state.sent.push({ to, subj, body }),
      getUserLabelByName: (n) => state.labels[n] || null,
      createLabel: (n) => { state.labels[n] = { getName: () => n }; return state.labels[n]; }
    },
    // The Advanced Gmail service returns plain REST resources (fields, no
    // getter methods): a Draft is { id, message: { id, threadId } }.
    Gmail: { Users: { Drafts: { create: (res) => {
      if (state.draftCreate) state.draftCreate(res);
      const raw = Buffer.from(res.message.raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
      const d = { id: "d" + (state.drafts.length + 1), raw, threadId: res.message.threadId };
      state.drafts.push(d);
      return { id: d.id, message: { id: "dm" + state.drafts.length, threadId: d.threadId } };
    } } } },
    CalendarApp: { getDefaultCalendar: () => ({ getEvents: (a, b) =>
      state.events.filter((e) => e.start < b && e.end > a).map((e) => ({
        getTitle: () => e.title, getStartTime: () => e.start, getEndTime: () => e.end })) }) },
    UrlFetchApp: { fetch: (url, params) => {
      const payload = JSON.parse(params.payload);
      const sys = payload.system[0].text;
      const user = payload.messages[0].content;
      const call = { model: payload.model, maxTokens: payload.max_tokens, sysChars: sys.length,
        userChars: user.length, kind: sys.indexOf("lead-processing assistant") !== -1 ? "extract" : "draft",
        user, headers: params.headers };
      state.fetches.push(call);
      if (opts.onFetch) opts.onFetch(call, state);
      const r = state.claude(call) || {};
      if (r.throw) throw new Error(r.throw);
      if (r.status && r.status >= 400) {
        return { getResponseCode: () => r.status, getHeaders: () => r.headers || {},
          getContentText: () => r.body || JSON.stringify({ type: "error", error: { type: "api_error", message: "synthetic " + r.status } }) };
      }
      const usage = r.usage || { input_tokens: Math.ceil((sys.length + user.length) / 4),
        output_tokens: Math.ceil(String(r.text || "").length / 4) };
      return { getResponseCode: () => 200, getHeaders: () => ({}), getContentText: () => JSON.stringify({
        content: r.content || [{ type: "text", text: r.text }], stop_reason: r.stop_reason || "end_turn", usage }) };
    } },
    Utilities: {
      sleep: (ms) => { state.sleeps.push(ms); },
      Charset: { UTF_8: "UTF-8" },
      base64EncodeWebSafe: (s) => Buffer.from(s, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_"),
      formatDate: (d, tz, fmt) => {
        if (fmt !== "yyyy-MM-dd") throw new Error("mock formatDate supports yyyy-MM-dd only");
        return new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
      }
    },
    ScriptApp: { getProjectTriggers: () => [], newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => {} }) }) }) },
    Browser: { inputBox: () => { throw new Error("Browser.inputBox: not available in this context"); } }
  };
  vm.createContext(ctx);
  const src = gsFiles().map((f) => fs.readFileSync(path.join(REPO, f), "utf8")).join("\n;\n");
  vm.runInContext(src, ctx, { filename: "automymail.gs" });
  // Create the sheet tabs as setup() would.
  vm.runInContext("setup()", ctx);
  const h = { ctx, state, run: (code) => vm.runInContext(code, ctx) };
  // Test helpers.
  h.processedIds = () => state.ss.getSheetByName("processed").rows.slice(1).map((r) => r[0]);
  h.leadRows = () => state.ss.getSheetByName("leads").rows.slice(1);
  h.setNow = (ms) => { ctx.__nowMs = ms; vm.runInContext("ammNow_ = function () { return __nowMs; };", ctx); };
  return h;
}

module.exports = { build, makeMessage, makeThread, REPO };
