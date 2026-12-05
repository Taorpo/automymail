// Minimal test registry: test files call test(name, fn); run.js runs them.
const tests = [];
let currentFile = "";
function setFile(f) { currentFile = f; }
function test(name, fn) { tests.push({ file: currentFile, name, fn }); }
module.exports = { test, tests, setFile };
