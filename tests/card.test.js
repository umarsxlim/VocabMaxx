// Hover card buttons: "Don't swap" (mute a word) and pronounce, plus the popup's list of
// muted words. Needs jsdom: `npm install` once, then `npm test`.
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

// one storage shared by the page and the popup, like Chrome's
const listeners = [];
function area(name) {
  const data = {};
  return {
    data,
    get(d, cb) {
      const o = {};
      for (const k of Object.keys(d)) o[k] = k in data ? structuredClone(data[k]) : d[k];
      if (cb) return void cb(o);
      return Promise.resolve(o);
    },
    set(o, cb) {
      const ch = {};
      for (const k in o) { ch[k] = { newValue: structuredClone(o[k]) }; data[k] = structuredClone(o[k]); }
      setTimeout(() => listeners.forEach((l) => l(ch, name)), 0); // async, like Chrome
      if (cb) return void cb();
      return Promise.resolve();
    },
    remove(k, cb) { [].concat(k).forEach((x) => delete data[x]); if (cb) cb(); return Promise.resolve(); },
  };
}
const sync = area("sync");
const local = area("local");
const chromeStub = () => ({
  storage: { sync, local, onChanged: { addListener: (f) => listeners.push(f) } },
  runtime: { getManifest: () => ({ version: "test" }) },
  permissions: { request: async () => true },
});

const spoken = [];
function addSpeech(window) {
  window.speechSynthesis = { cancel() {}, speak: (u) => spoken.push(u.text) };
  window.SpeechSynthesisUtterance = function (text) { this.text = text; };
}

const dom = new JSDOM('<!DOCTYPE html><html><body><main id="app"></main></body></html>', {
  runScripts: "outside-only",
  pretendToBeVisual: true,
});
const { window } = dom;
const { document } = window;
window.VOCABMAXX_TEST = true; // every possible swap, no randomness
window.chrome = chromeStub();
addSpeech(window);
window.eval(read("words.js"));
window.eval(read("content.js"));

const app = document.getElementById("app");
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const swapsIn = (el) => [...el.querySelectorAll(".vocab-swap")].map((s) => s.dataset.word + ">" + s.textContent);
function tweet(text) {
  const a = document.createElement("article");
  const s = document.createElement("span");
  s.id = "_r_" + Math.random().toString(36).slice(2) + "_-text";
  s.textContent = text;
  a.append(s);
  app.append(a);
  return s;
}
const hover = (span) => span.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
const card = () => document.getElementById("vocabmaxx-card");

let failed = 0;
const check = (name, ok, info) => {
  if (!ok) failed++;
  console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "  " + JSON.stringify(info)));
};

(async () => {
  const TEXT = "They ignored the plan. Later they ignored it again, and the plan was vague.";
  const a = tweet(TEXT);
  const b = tweet("We ignored the warning signs.");
  await wait();
  const first = swapsIn(a);
  check("tweet swapped", first.includes("ignored>disregarded") && first.length >= 3, first);

  hover(a.querySelector(".vocab-swap"));
  const say = card().querySelector(".vsc-say");
  const mute = card().querySelector(".vsc-mute");
  check("card has pronounce and Don't swap buttons", say && mute && card().querySelector(".vsc-report"), card().innerHTML);
  say.click();
  check("pronounce speaks the hard word", spoken.join() === "disregard", spoken);

  mute.click();
  await wait();
  check("muting removes every swap to that word on the page", !swapsIn(a).some((s) => s.startsWith("ignored")) &&
    swapsIn(b).length === 0, { a: swapsIn(a), b: swapsIn(b) });
  check("...and keeps the other swaps as they were", swapsIn(a).join() === first.filter((s) => !s.startsWith("ignored")).join(),
    { before: first, after: swapsIn(a) });
  const restored = a.cloneNode(true);
  restored.querySelectorAll(".vocab-swap").forEach((x) => x.replaceWith(x.dataset.original));
  check("...text is intact", restored.textContent === TEXT && b.textContent === "We ignored the warning signs." &&
    a.childNodes.length === 1 + 2 * swapsIn(a).length, { text: restored.textContent, nodes: a.childNodes.length });
  check("muted word saved to storage.sync", JSON.stringify(sync.data.muted) === '["disregard"]', sync.data);
  check("card closed after muting", card().style.display === "none", card().style.display);

  // X rebuilds the tweet, and a new tweet arrives: the muted word stays off
  const c = tweet(TEXT);
  await wait();
  check("muted word not swapped in new or rebuilt tweets", !swapsIn(c).some((s) => s.startsWith("ignored")) &&
    swapsIn(c).length === first.length - 2, swapsIn(c));

  // the popup lists it and can turn it back on
  const html = read("popup.html").replace(/<script src="popup.js"><\/script>/, "");
  const pdom = new JSDOM(html, { runScripts: "outside-only" });
  pdom.window.chrome = chromeStub();
  addSpeech(pdom.window);
  pdom.window.eval(read("popup.js"));
  await wait();
  const pdoc = pdom.window.document;
  const chips = [...pdoc.querySelectorAll("#muted-list .chip")];
  check("popup lists muted words", !pdoc.getElementById("muted-section").hidden && chips.length === 1 &&
    chips[0].textContent.startsWith("disregard"), pdoc.getElementById("muted-list").innerHTML);
  chips[0].click();
  await wait();
  check("unmuting from the popup", JSON.stringify(sync.data.muted) === "[]" && pdoc.getElementById("muted-section").hidden,
    sync.data.muted);
  const d = tweet("They ignored us again.");
  await wait();
  check("unmuted word swaps again", swapsIn(d).join() === "ignored>disregarded", swapsIn(d));
  check("...also in tweets already on screen, other swaps unchanged",
    swapsIn(a).join() === first.join() && swapsIn(b).join() === "ignored>disregarded", { a: swapsIn(a), b: swapsIn(b), first });

  // the list is capped, oldest first, in memory as well as in storage
  await new Promise((r) => sync.set({ muted: Array.from({ length: 300 }, (_, i) => "word" + i) }, r));
  await wait();
  hover(a.querySelector(".vocab-swap"));
  card().querySelector(".vsc-mute").click();
  await wait();
  check("muted list capped at 300, oldest dropped", sync.data.muted.length === 300 && sync.data.muted[0] === "word1" &&
    sync.data.muted.at(-1) === "disregard", { n: sync.data.muted.length, first: sync.data.muted[0], last: sync.data.muted.at(-1) });
  await new Promise((r) => sync.set({ muted: [] }, r));
  await wait();

  // the popup's word log has pronounce buttons too
  local.set({ wordLog: { disregard: { head: "disregard", def: "to ignore", original: "ignored", count: 1, lastSeen: Date.now() } } });
  await wait();
  const logSay = pdoc.querySelector("#log-list .say");
  logSay && logSay.click();
  check("word log rows have a pronounce button", logSay && spoken.at(-1) === "disregard", pdoc.getElementById("log-list").innerHTML);

  console.log(failed ? `${failed} card checks failed` : "PASS: hover card buttons and muted words");
  process.exit(failed ? 1 : 0);
})();
