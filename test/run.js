// Runs every test/*.test.js file. Usage: node test/run.js [filter]
// Synthetic data only; nothing here touches the network or a real inbox.
process.env.TZ = "America/New_York"; // the timezone appsscript.json declares
const fs = require("fs");
const path = require("path");
const { tests, setFile } = require("./harness");

const filter = process.argv[2] || "";
const files = fs.readdirSync(__dirname).filter((f) => f.endsWith(".test.js")).sort();
files.forEach((f) => { setFile(f); require(path.join(__dirname, f)); });

let pass = 0;
let fail = 0;
let lastFile = "";
tests.filter((t) => (t.file + " " + t.name).indexOf(filter) !== -1).forEach((t) => {
  if (t.file !== lastFile) { console.log("\n" + t.file); lastFile = t.file; }
  try {
    t.fn();
    pass++;
    console.log("  PASS  " + t.name);
  } catch (e) {
    fail++;
    console.log("  FAIL  " + t.name + "\n        " + String(e && e.stack || e).split("\n").slice(0, 4).join("\n        "));
  }
});
console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
