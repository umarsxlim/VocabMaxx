// Dictionary sanity checks. Run with:  node tests/words.test.js
const path = require("path");
global.window = {};
require(path.join(__dirname, "..", "words.js"));
const entries = window.VOCAB_ENTRIES;

// Easy words that are commonly used with another meaning or as slang on X.
// Never add these back: "big fan", "that's insane", "crazy good", "happy birthday", "gross revenue"...
const BANNED = [
  "big", "great", "amazing", "insane", "crazy", "gross", "funny", "rich", "happy", "silly", "dumb",
  // cut in the same audit
  "huge", "stupid", "sad", "scary", "ugly", "ate", "eating", "joke", "jokes", "awful", "obvious",
  "problem", "problems", "truth", "excited", "good", "bad", "mad", "kind", "mean", "like", "pretty", "real",
];
const MIN_ENTRIES = 300;

const failures = [];
const fail = (msg) => failures.push(msg);

if (!Array.isArray(entries)) fail("words.js must expose window.VOCAB_ENTRIES");
if (entries.length < MIN_ENTRIES) fail(`only ${entries.length} entries, need at least ${MIN_ENTRIES}`);

const seen = new Map();
let forms = 0;
entries.forEach(([def, map, ctx], i) => {
  const where = `entry ${i} (${Object.keys(map || {})[0]})`;
  if (typeof def !== "string" || !def.trim()) fail(`${where}: missing definition`);
  if (!map || !Object.keys(map).length) fail(`${where}: no forms`);
  for (const [easy, hard] of Object.entries(map || {})) {
    forms++;
    if (!/^[a-z]+$/.test(easy)) fail(`${where}: easy word "${easy}" must be lowercase letters`);
    if (typeof hard !== "string" || !/^[a-z]+$/.test(hard)) fail(`${where}: hard form "${hard}" for "${easy}" must be non-empty lowercase letters`);
    if (easy === hard) fail(`${where}: "${easy}" maps to itself`);
    if (seen.has(easy)) fail(`duplicate easy word "${easy}" in ${seen.get(easy)} and ${where}`);
    else seen.set(easy, where);
    if (BANNED.includes(easy)) fail(`banned word "${easy}" in ${where}`);
  }
  if (ctx) {
    for (const k of Object.keys(ctx)) {
      if (!["notBefore", "notAfter", "onlyBefore", "onlyAfter", "head", "lowercase"].includes(k)) fail(`${where}: unknown guard "${k}"`);
    }
    for (const k of ["notBefore", "notAfter", "onlyBefore", "onlyAfter"]) {
      if (ctx[k] && ![].concat(ctx[k]).every((r) => r instanceof RegExp)) fail(`${where}: ${k} must be a RegExp or list of them`);
    }
  }
});

const heads = new Set(Object.values(window.VOCAB_MAP).map((v) => v.head));
if (failures.length) {
  console.error(`FAIL: ${failures.length} problem(s)`);
  for (const f of failures) console.error("  - " + f);
  process.exit(1);
}
console.log(`PASS: ${entries.length} entries, ${forms} word forms, ${heads.size} hard headwords, no duplicates, no banned words`);
