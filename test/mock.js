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
const GS_ORDER = ["Voice.gs", "Guard.gs", "Claude.gs", "Sources.gs", "Filter.gs", "Intake.gs", "Extractor.gs", "LeadDB.gs",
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
    // A new spreadsheet's tab has 26 columns. appendRow grows it; a range
    // past the last column throws, as in Sheets.
    _maxCols: 26,
    getMaxColumns: () => sheet._maxCols,
    insertColumnsAfter: (after, n) => { sheet._maxCols += n; },
    appendRow: (r) => { fail("appendRow"); checkCells([r]); rows.push(r.slice()); sheet._maxCols = Math.max(sheet._maxCols, r.length); },
    setFrozenRows: () => {},
    deleteRows: (start, n) => { fail("deleteRows"); rows.splice(start - 1, n); },
    getRange: (row, col, numRows, numCols) => ({
      getValues: () => {
        const out = [];
        for (let i = 0; i < (numRows || 1); i++) {
          const src = rows[row - 1 + i] || [];
          const line = [];
          for (let j = 0; j < (numCols || 1); j++) {
            const v = src[col - 1 + j];
            // Sheets stores "'=x" as the text "=x": the apostrophe isn't part of the value.
            line.push(v === undefined ? "" : (typeof v === "string" && v[0] === "'" ? v.slice(1) : v));
          }
          out.push(line);
        }
        return out;
      },
      setValues: (vals) => {
        fail("setValues");
        checkCells(vals);
        if (col - 1 + vals[0].length > sheet._maxCols) throw new Error("The coordinates of the range are outside the dimensions of the sheet.");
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
    _thread: null, _historyId: 0,
    _labelIds: opts.labelIds || (opts.sent ? ["SENT"] : ["INBOX"]),
    _headers: Object.keys(opts.headers || {}).reduce((o, k) => { o[k.toLowerCase()] = opts.headers[k]; return o; }, {}),
    getId: () => id,
    getFrom: () => m._from,
    getSubject: () => m._subject,
    getHeader: (h) => (String(h).toLowerCase() === "message-id" ? "<" + id + "@synthetic.invalid>" : (m._headers[String(h).toLowerCase()] || "")),
    getPlainBody: () => m._body,
    getReplyTo: () => m._replyTo,
    getDate: () => m._date,
    getThread: () => m._thread,
    markRead: () => { m._read = true; },
    isUnread: () => !m._read,
    isDraft: () => m._labelIds.indexOf("DRAFT") !== -1,
    isInTrash: () => m._labelIds.indexOf("TRASH") !== -1,
    isInChats: () => m._labelIds.indexOf("CHAT") !== -1,
    isInInbox: () => m._labelIds.indexOf("INBOX") !== -1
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
    isInSpam: () => messages.some((m) => m._labelIds.indexOf("SPAM") !== -1),
    _last: () => messages.reduce((d, m) => (m._date > d ? m._date : d), new Date(0))
  };
  messages.forEach((m) => { m._thread = t; });
  return t;
}

// Default Claude stub: a plain-text reply with a plausible usage block.
function defaultClaude() {
  return { text: "Draft body.\n\nTalk soon," };
}

// Gmail's mailbox history: every delivered message gets the next history id.
function assignHistory(state, threads) {
  const msgs = [];
  threads.forEach((t) => t._messages.forEach((m) => { if (!m._historyId) msgs.push(m); }));
  msgs.sort((a, b) => a._date - b._date);
  msgs.forEach((m) => { m._historyId = ++state.historyCounter; });
}

function allMessages(state) {
  const out = [];
  state.threads.forEach((t) => t._messages.forEach((m) => out.push(m)));
  return out;
}

// Supports the handful of Gmail search operators the code uses.
function matchesQuery(state, m, q) {
  return String(q || "").split(/\s+/).filter(Boolean).every((tok) => {
    const neg = tok[0] === "-";
    const t = neg ? tok.slice(1) : tok;
    let hit;
    const nd = t.match(/^newer_than:(\d+)d$/);
    if (nd) hit = m._date > new Date(state.now.getTime() - Number(nd[1]) * 864e5);
    else if (t === "in:inbox") hit = m._labelIds.indexOf("INBOX") !== -1;
    else if (t === "in:sent") hit = m._labelIds.indexOf("SENT") !== -1;
    else if (t === "in:drafts") hit = m._labelIds.indexOf("DRAFT") !== -1;
    else if (t === "in:chats") hit = m._labelIds.indexOf("CHAT") !== -1;
    else if (t === "is:unread") hit = m.isUnread();
    else throw new Error("mock search: unsupported operator " + t);
    return neg ? !hit : hit;
  });
}

function build(opts) {
  opts = opts || {};
  const state = {
    logs: [], fetches: [], drafts: [], sent: [], props: {}, sleeps: [], labels: {},
    threads: (opts.threads || []).slice(), events: opts.events || [],
    activeUser: opts.activeUser === undefined ? "agent@synthetic.invalid" : opts.activeUser,
    effectiveUser: opts.effectiveUser === undefined ? "agent@synthetic.invalid" : opts.effectiveUser,
    profileEmail: opts.profileEmail === undefined ? "agent@synthetic.invalid" : opts.profileEmail,
    historyCounter: 1000,
    historyFloor: 0, // history ids below this are "too old": history.list returns 404
    claude: opts.claude || defaultClaude,
    draftCreate: opts.draftCreate || null,
    sheetFail: opts.sheetFail || null,
    lockHeldElsewhere: false,
    lockHeld: false,
    now: opts.now || new Date()
  };
  state.ss = makeSpreadsheet(state);
  assignHistory(state, state.threads);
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
      getEffectiveUser: () => ({ getEmail: () => state.effectiveUser }),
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
      getMessageById: (id) => {
        if (state.messageFail && state.messageFail(id)) throw new Error("Service error: Gmail (synthetic, " + id + ")");
        return allMessages(state).find((m) => m.getId() === id) || null;
      },
      getUserLabelByName: (n) => state.labels[n] || null,
      createLabel: (n) => { state.labels[n] = { getName: () => n }; return state.labels[n]; }
    },
    // The Advanced Gmail service returns plain REST resources (fields, no
    // getter methods): a Draft is { id, message: { id, threadId } }.
    Gmail: { Users: {
      getProfile: () => ({ emailAddress: state.profileEmail, historyId: String(state.historyCounter) }),
      History: { list: (user, args) => {
        state.historyCalls = (state.historyCalls || 0) + 1;
        const start = Number(args.startHistoryId);
        if (!start || start < state.historyFloor) {
          throw new Error("API call to gmail.users.history.list failed with error: Requested entity was not found.");
        }
        const added = allMessages(state).filter((m) => m._historyId > start).sort((a, b) => a._historyId - b._historyId);
        const offset = Number(args.pageToken || 0);
        const size = Number(args.maxResults || 100);
        const page = added.slice(offset, offset + size);
        const out = { historyId: String(state.historyCounter) };
        if (page.length) {
          // Google documents only id and threadId on these messages; historyOmitLabels models that.
          out.history = page.map((m) => ({ id: String(m._historyId), messagesAdded: [{ message: Object.assign(
            { id: m.getId(), threadId: m._thread.getId() }, state.historyOmitLabels ? {} : { labelIds: m._labelIds.slice() }) }] }));
        }
        if (offset + size < added.length) out.nextPageToken = String(offset + size);
        return out;
      } },
      Messages: { list: (user, args) => {
        state.searchCalls = (state.searchCalls || 0) + 1;
        if (state.searchFail && state.searchFail()) throw new Error("Service error: Gmail (synthetic search failure)");
        const hits = allMessages(state).filter((m) => matchesQuery(state, m, args.q)).sort((a, b) => b._date - a._date);
        const offset = Number(args.pageToken || 0);
        const size = Number(args.maxResults || 100);
        const out = { resultSizeEstimate: hits.length };
        const page = hits.slice(offset, offset + size);
        if (page.length) out.messages = page.map((m) => ({ id: m.getId(), threadId: m._thread.getId() }));
        if (offset + size < hits.length) out.nextPageToken = String(offset + size);
        return out;
      } },
      Drafts: { create: (res) => {
      if (state.draftCreate) state.draftCreate(res);
      const raw = Buffer.from(res.message.raw.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8");
      // A draft with no threadId starts a new thread, as in Gmail.
      const d = { id: "d" + (state.drafts.length + 1), raw, threadId: res.message.threadId || "dthread" + (state.drafts.length + 1) };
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
  // What a person sees in the sheet: Sheets hides a leading apostrophe.
  h.shown = (v) => (typeof v === "string" && v[0] === "'" ? v.slice(1) : v);
  h.processedIds = () => state.ss.getSheetByName("processed").rows.slice(1).map((r) => h.shown(r[0]));
  h.leadRows = () => state.ss.getSheetByName("leads").rows.slice(1).map((r) => r.map(h.shown));
  h.leadHeaders = () => state.ss.getSheetByName("leads").rows[0].slice();
  // Delivers new mail after build: the threads join the mailbox with new history ids.
  h.deliver = (...threads) => { threads.forEach((t) => state.threads.push(t)); assignHistory(state, threads); };
  // The To: and Subject: lines of each draft, for checking who a draft goes to.
  h.draftHeader = (d, name) => ((d.raw.split("\r\n").find((l) => l.indexOf(name + ": ") === 0) || "").slice(name.length + 2));
  h.draftTo = () => state.drafts.map((d) => h.draftHeader(d, "To"));
  h.setNow = (ms) => { ctx.__nowMs = ms; vm.runInContext("ammNow_ = function () { return __nowMs; };", ctx); };
  return h;
}

module.exports = { build, makeMessage, makeThread, REPO };
