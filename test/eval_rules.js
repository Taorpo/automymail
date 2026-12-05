// Deterministic eval of the no-AI rules (Filter.gs + Sources.gs) on the
// 85-email synthetic corpus. Usage: node test/eval_rules.js [--all]
// Zero-tolerance checks: no lead filtered out, no wrong recipient.
const { build } = require("./mock");
const { fixtures, CTX } = require("./corpus");

function evaluate() {
  const h = build();
  h.ctx.__ctx = CTX;
  const rows = fixtures.map((f) => {
    h.ctx.__email = { sender: f.sender, replyTo: f.replyTo, subject: f.subject, body: f.body,
      headers: { listUnsubscribe: f.headers["List-Unsubscribe"] || "", listId: f.headers["List-Id"] || "",
        precedence: f.headers.Precedence || "", autoSubmitted: f.headers["Auto-Submitted"] || "" },
      threadLabels: f.threadLabels };
    const filt = h.run("filterEmail_(__email, __ctx)");
    const c = h.run("resolveContact_(__email, __ctx)");
    const got = c.status === "resolved" ? c.email : null;
    let verdict = "ok";
    if (f.expect.lead && !filt.pass) verdict = "LEAD_FILTERED";
    else if (f.expect.lead && filt.pass) {
      if (f.expect.contact && got && got !== f.expect.contact) verdict = "WRONG_RECIPIENT";
      else if (!f.expect.contact && got) verdict = "WRONG_RECIPIENT"; // should have gone to review
      else if (f.expect.contact && !got) verdict = "UNRESOLVED";
    }
    return { id: f.id, category: f.category, lead: f.expect.lead, filter: filt.reason, pass: filt.pass,
      status: c.status, source: c.source, got, want: f.expect.contact, verdict };
  });
  const leads = rows.filter((r) => r.lead);
  const nonLeads = rows.filter((r) => !r.lead);
  const portal = rows.filter((r) => r.category === "portal");
  const portalResolvable = portal.filter((r) => r.want);
  const m = {
    fixtures: rows.length,
    leadsFiltered: leads.filter((r) => r.verdict === "LEAD_FILTERED").length,
    wrongRecipients: rows.filter((r) => r.verdict === "WRONG_RECIPIENT").length,
    unresolvedLeads: rows.filter((r) => r.verdict === "UNRESOLVED").length,
    portalResolvedCorrectly: portalResolvable.filter((r) => r.got === r.want).length,
    portalResolvable: portalResolvable.length,
    portalToReview: portal.filter((r) => !r.want && r.status !== "resolved").length,
    portalExpectedReview: portal.filter((r) => !r.want).length,
    nonLeadsFiltered: nonLeads.filter((r) => !r.pass).length,
    nonLeads: nonLeads.length
  };
  return { rows, m };
}

if (require.main === module) {
  const { rows, m } = evaluate();
  const all = process.argv.indexOf("--all") !== -1;
  rows.filter((r) => all || r.verdict !== "ok").forEach((r) => {
    console.log([r.id.padEnd(16), (r.pass ? "pass" : "drop").padEnd(5), r.filter.padEnd(22), r.status.padEnd(10),
      (r.source || "").padEnd(24), String(r.got), r.verdict === "ok" ? "" : "  <-- " + r.verdict + " (want " + r.want + ")"].join(" "));
  });
  const pct = (a, b) => (b ? Math.round((1000 * a) / b) / 10 : 0) + "%";
  console.log("\nRules eval on " + m.fixtures + " synthetic fixtures (provenance: synthetic-guess)");
  console.log("  Leads filtered out (target 0):            " + m.leadsFiltered);
  console.log("  Wrong recipients (target 0):              " + m.wrongRecipients);
  console.log("  Leads left unresolved (should be review): " + m.unresolvedLeads);
  console.log("  Portal/form contact resolved correctly:   " + m.portalResolvedCorrectly + "/" + m.portalResolvable +
    " (" + pct(m.portalResolvedCorrectly, m.portalResolvable) + ", target >= 95%)");
  console.log("  Portal/form sent to review as expected:   " + m.portalToReview + "/" + m.portalExpectedReview);
  console.log("  Non-leads filtered with no AI call:       " + m.nonLeadsFiltered + "/" + m.nonLeads +
    " (" + pct(m.nonLeadsFiltered, m.nonLeads) + ", target >= 80%)");
  process.exit(m.leadsFiltered || m.wrongRecipients ? 1 : 0);
}

module.exports = { evaluate };
