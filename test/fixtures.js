// Synthetic fixtures and Claude stubs shared by the tests. No real people.
const { makeMessage, makeThread } = require("./mock");

const hoursAgo = (h) => new Date(Date.now() - h * 3600e3);

const EMPTY_EXTRACTION = { intent: "new_lead", area: null, budget: null, timeline: null,
  property_type: null, availability: null, property_reference: null, must_haves: null,
  vague_listing_reference: false, ready_to_book: false, notes: null };

function extraction(fields) {
  return JSON.stringify(Object.assign({}, EMPTY_EXTRACTION, fields));
}

// Claude stub: extractor calls get `fields`, drafting calls get a short body.
function claudeOk(fields) {
  return (call) => (call.kind === "extract"
    ? { text: extraction(fields || { area: "Winter Park" }) }
    : { text: "Thanks for the details.\n\nTalk soon," });
}

// One inbox thread per lead email, from synthetic buyers.
let seq = 0;
function leadThreads(n, opts) {
  opts = opts || {};
  const out = [];
  for (let i = 0; i < n; i++) {
    seq++;
    const m = makeMessage({ from: "Buyer " + seq + " <buyer" + seq + "@buyer.example>",
      subject: "Looking for a home " + seq, body: "Hi, looking for a 3/2 in Oviedo under 350k. #" + seq,
      date: hoursAgo(opts.hoursAgo === undefined ? 1 + i * 0.01 : opts.hoursAgo) });
    out.push(makeThread("t" + seq, [m]));
  }
  return out;
}

const firstMessage = (thread) => thread.getMessages()[0];

module.exports = { hoursAgo, extraction, claudeOk, leadThreads, firstMessage, EMPTY_EXTRACTION };
