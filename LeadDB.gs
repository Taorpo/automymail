/**
 * LeadDB.gs — the bot's memory. One row per lead, keyed by their email
 * address, in the "leads" tab of the AutoMyMail spreadsheet.
 * Port of lead_db.py (SQLite) — same merge rules, same computed fields.
 *
 * Why a spreadsheet instead of a database file: the Python version needed
 * ALTER TABLE migrations whenever a column was added, and the DB file had
 * to live on Render's persistent disk. A sheet is schema-free (columns are
 * looked up by header name, so adding one never breaks old rows), survives
 * on its own, and you can open it and read your leads any time.
 */

var LEADS_TAB = "leads";
var LEAD_COLUMNS = [
  "email", "name", "phone", "source",
  "area", "budget", "timeline", "property_type", "availability",
  "property_reference", "must_haves", "ready_to_book", "confirming_notified",
  "times_proposed", "follow_up_sent", "listing_link_pending", "last_updated",
  "last_thread_id", "last_message_id", "last_subject", "notes", "summary",
  "first_seen_at", "last_inbound_at"
];
var LEAD_FLAGS = ["ready_to_book", "confirming_notified", "times_proposed",
  "follow_up_sent", "listing_link_pending"];

// The rolling summary: the last few emails, trimmed, so a long thread can
// never outgrow a cell (audit B1). The old conversation_history column, if
// a sheet has one, is no longer read or written.
var SUMMARY_SNIPPETS = 3;
var SUMMARY_SNIPPET_CHARS = 300;
var SUMMARY_MAX_CHARS = 1000;

function getSheet_() {
  var id = PropertiesService.getScriptProperties().getProperty("LEAD_SHEET_ID");
  if (!id) throw new Error("LEAD_SHEET_ID is not set. Run setup() in Setup.gs first.");
  return SpreadsheetApp.openById(id);
}

function getLeadsTab_() {
  return getSheet_().getSheetByName(LEADS_TAB);
}

/** Header name -> 0-based column index, so column order never matters. */
function columnIndex_(tab) {
  var headers = tab.getRange(1, 1, 1, tab.getLastColumn()).getValues()[0];
  var map = {};
  headers.forEach(function (h, i) { map[String(h).trim()] = i; });
  return map;
}

/** Adds any LEAD_COLUMNS header an older sheet doesn't have, at the end. */
function ensureLeadColumns_(tab) {
  var colIdx = columnIndex_(tab);
  var missing = LEAD_COLUMNS.filter(function (name) { return colIdx[name] === undefined; });
  if (!missing.length) return colIdx;
  var width = tab.getLastColumn();
  var short = width + missing.length - tab.getMaxColumns();
  if (short > 0) tab.insertColumnsAfter(tab.getMaxColumns(), short);
  tab.getRange(1, width + 1, 1, missing.length).setValues([missing]);
  return columnIndex_(tab);
}

/**
 * How a value is written to the sheet. Sheets reads a typed-in "=..." as a
 * formula and "$350,000" or "3/2" as a number or date. A leading apostrophe
 * stores the text exactly as given, and Sheets hides the apostrophe: the
 * value read back has none (audit B10). Flags stay TRUE/FALSE.
 */
function leadCell_(name, val) {
  if (LEAD_FLAGS.indexOf(name) !== -1) return val ? "TRUE" : "FALSE";
  if (val === null || val === undefined || val === "") return "";
  return textCell_(val);
}

function textCell_(val) {
  return "'" + String(val);
}

function rowToProfile_(row, colIdx) {
  var profile = {};
  LEAD_COLUMNS.forEach(function (name) {
    var v = colIdx[name] === undefined ? "" : row[colIdx[name]];
    profile[name] = (v === null || v === undefined) ? "" : v;
  });
  LEAD_FLAGS.forEach(function (name) {
    profile[name] = (profile[name] === true || profile[name] === "TRUE" || profile[name] === 1);
  });
  return profile;
}

function emptyProfile_(email) {
  var p = {};
  LEAD_COLUMNS.forEach(function (name) { p[name] = ""; });
  LEAD_FLAGS.forEach(function (name) { p[name] = false; });
  p.email = email;
  return p;
}

/** Find the 1-based row number for this email, or -1. */
function findLeadRow_(tab, email, colIdx) {
  var last = tab.getLastRow();
  if (last < 2) return -1;
  var col = (colIdx || columnIndex_(tab)).email + 1;
  var emails = tab.getRange(2, col, last - 1, 1).getValues();
  for (var i = 0; i < emails.length; i++) {
    if (String(emails[i][0]).trim().toLowerCase() === email) return i + 2;
  }
  return -1;
}

function getLead(email) {
  email = String(email).trim().toLowerCase();
  var tab = getLeadsTab_();
  var colIdx = columnIndex_(tab);
  var rowNum = findLeadRow_(tab, email, colIdx);
  if (rowNum === -1) return emptyProfile_(email);
  var row = tab.getRange(rowNum, 1, 1, tab.getLastColumn()).getValues()[0];
  return rowToProfile_(row, colIdx);
}

/**
 * Writes the profile's LEAD_COLUMNS cells only. Columns the agent added
 * (and an old conversation_history column) are never touched: each run of
 * adjacent lead columns is written with one call.
 */
function writeProfile_(tab, profile) {
  var colIdx = ensureLeadColumns_(tab);
  var rowNum = findLeadRow_(tab, profile.email, colIdx);
  var cells = {};
  LEAD_COLUMNS.forEach(function (name) { cells[colIdx[name]] = leadCell_(name, profile[name]); });
  var cols = Object.keys(cells).map(Number).sort(function (a, b) { return a - b; });

  if (rowNum === -1) {
    var row = [];
    for (var c = 0; c <= cols[cols.length - 1]; c++) row.push(cells.hasOwnProperty(c) ? cells[c] : "");
    tab.appendRow(row);
    return;
  }
  var runStart = 0;
  for (var i = 1; i <= cols.length; i++) {
    if (i === cols.length || cols[i] !== cols[i - 1] + 1) {
      var vals = cols.slice(runStart, i).map(function (col) { return cells[col]; });
      tab.getRange(rowNum, cols[runStart] + 1, 1, vals.length).setValues([vals]);
      runStart = i;
    }
  }
}

/**
 * Adds today's email to the rolling summary: one line per email, newest
 * last, quoted replies stripped, at most SUMMARY_SNIPPETS lines and
 * SUMMARY_MAX_CHARS characters.
 */
function rollSummary_(summary, latestEmailBody) {
  var lines = String(summary || "").split("\n").filter(function (l) { return l.trim(); });
  var text = stripQuoted_(latestEmailBody).replace(/\s+/g, " ").trim();
  if (text.length > SUMMARY_SNIPPET_CHARS) text = text.slice(0, SUMMARY_SNIPPET_CHARS - 3) + "...";
  if (text) lines.push(guardToday_() + ": " + text);
  lines = lines.slice(-SUMMARY_SNIPPETS);
  while (lines.length > 1 && lines.join("\n").length > SUMMARY_MAX_CHARS) lines.shift();
  return lines.join("\n").slice(0, SUMMARY_MAX_CHARS);
}

/**
 * Merges newly extracted info into the stored profile. Only overwrites a
 * field when the new extraction actually has a value — info from earlier
 * emails is never lost because a later email didn't repeat it.
 * (Port of lead_db.upsert_lead, same rules including the must_haves
 * per-item dedup and the listing_link_pending / ready_to_book computation.)
 *
 * `contact` (optional) is what Sources.gs found: { name, phone, source }.
 * A new name or phone replaces the stored one; the source is kept from the
 * lead's first email.
 */
function upsertLead(email, newInfo, latestEmailBody, threadId, messageIdHeader, subject, contact) {
  email = String(email).trim().toLowerCase();
  newInfo = newInfo || {};
  contact = contact || {};
  var existing = getLead(email);
  var now = new Date(ammNow_()).toISOString();

  var pick = function (key) {
    var nv = newInfo[key];
    return (nv !== null && nv !== undefined && nv !== "") ? nv : existing[key];
  };

  var merged = {
    area: pick("area"), budget: pick("budget"), timeline: pick("timeline"),
    property_type: pick("property_type"), availability: pick("availability"),
    property_reference: pick("property_reference"), notes: pick("notes")
  };

  // must_haves accumulates across emails. Dedup is per comma-separated
  // item: a whole-string substring check would let one matched item
  // silently swallow genuinely new items in the same merge.
  var newMH = newInfo.must_haves, existingMH = existing.must_haves;
  if (newMH && existingMH) {
    var existingItems = existingMH.split(",").map(function (s) { return s.trim(); }).filter(Boolean);
    var existingLower = existingItems.map(function (s) { return s.toLowerCase(); });
    var added = newMH.split(",").map(function (s) { return s.trim(); }).filter(function (item) {
      var low = item.toLowerCase();
      if (existingLower.indexOf(low) !== -1) return false;
      return !existingLower.some(function (ex) { return ex.indexOf(low) !== -1; });
    });
    merged.must_haves = added.length ? existingItems.concat(added).join(", ") : existingMH;
  } else {
    merged.must_haves = newMH || existingMH;
  }

  // listing_link_pending stays true until a real property_reference arrives.
  // It does NOT clear just because the lead didn't mention it again.
  var listingLinkPending;
  if (merged.property_reference) {
    listingLinkPending = false;
  } else if (newInfo.vague_listing_reference) {
    listingLinkPending = true;
  } else {
    listingLinkPending = existing.listing_link_pending;
  }

  // ready_to_book is computed, never extracted:
  // - pending listing link: hard block, never book without knowing the property
  // - specific listing known: only availability is needed (the listing
  //   already implies area/type/rough price)
  // - general search: area + budget + timeline + property_type + availability
  var readyToBook;
  if (listingLinkPending) {
    readyToBook = false;
  } else if (merged.property_reference) {
    readyToBook = !!merged.availability;
  } else {
    readyToBook = !!(merged.area && merged.budget && merged.timeline &&
                     merged.property_type && merged.availability);
  }

  var profile = {
    email: email,
    name: contact.name || existing.name,
    phone: contact.phone || existing.phone,
    source: existing.source || contact.source || "",
    area: merged.area, budget: merged.budget, timeline: merged.timeline,
    property_type: merged.property_type, availability: merged.availability,
    property_reference: merged.property_reference, must_haves: merged.must_haves,
    ready_to_book: readyToBook,
    confirming_notified: existing.confirming_notified,
    times_proposed: existing.times_proposed,
    follow_up_sent: false, // every upsert resets this, same as the Python version
    listing_link_pending: listingLinkPending,
    last_updated: now,
    last_thread_id: threadId || existing.last_thread_id,
    last_message_id: messageIdHeader || existing.last_message_id,
    last_subject: subject || existing.last_subject,
    notes: merged.notes,
    summary: rollSummary_(existing.summary, latestEmailBody),
    first_seen_at: existing.first_seen_at || now,
    last_inbound_at: now
  };

  writeProfile_(getLeadsTab_(), profile);
  return profile;
}

function markConfirmingNotified(email) {
  var p = getLead(email); p.confirming_notified = true; writeProfile_(getLeadsTab_(), p);
}

function markTimesProposed(email) {
  var p = getLead(email); p.times_proposed = true; writeProfile_(getLeadsTab_(), p);
}

function markFollowUpSent(email) {
  var p = getLead(email); p.follow_up_sent = true; writeProfile_(getLeadsTab_(), p);
}

/** After a draft starts a new conversation: later drafts reply in its thread. */
function setLeadThread(email, threadId, subject) {
  var p = getLead(email);
  p.last_thread_id = threadId;
  p.last_message_id = "";
  if (subject) p.last_subject = subject;
  writeProfile_(getLeadsTab_(), p);
}

/**
 * Leads that are ready, were already sent proposed times, never confirmed,
 * and haven't heard from us in `days` days. (Port of get_stale_ready_leads)
 */
function getStaleReadyLeads(days) {
  days = days || 2;
  var cutoff = new Date(ammNow_() - days * 24 * 60 * 60 * 1000);
  var tab = getLeadsTab_();
  var last = tab.getLastRow();
  if (last < 2) return [];
  var colIdx = columnIndex_(tab);
  var rows = tab.getRange(2, 1, last - 1, tab.getLastColumn()).getValues();
  var stale = [];
  rows.forEach(function (row) {
    var p = rowToProfile_(row, colIdx);
    var updated = p.last_updated ? new Date(p.last_updated) : null;
    if (p.ready_to_book && p.times_proposed && !p.confirming_notified &&
        !p.follow_up_sent && updated && updated < cutoff) {
      stale.push(p);
    }
  });
  return stale;
}
