// AI mode in the content script (jsdom, background worker faked): batching, the same tweet
// showing up again while its request is in flight, requests that never answer, and the
// checks on what the model proposes. Needs jsdom: `npm install` once, then `npm test`.
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

const dom = new JSDOM('<!DOCTYPE html><html><body><main id="app"></main></body></html>', {
  runScripts: "outside-only",
  pretendToBeVisual: true,
});
const { window } = dom;
const { document } = window;

const sent = [];      // every batch the content script sends
const pending = [];   // callbacks not answered yet
window.chrome = {
  storage: {
    sync: { get: (d, cb) => cb(d) },
    local: { get: (d, cb) => cb({ ...d, aiProvider: "anthropic" }), set() {} },
    onChanged: { addListener() {} },
  },
  runtime: {
    getManifest: () => ({ version: "test" }),
    sendMessage: (msg, cb) => { sent.push(msg.texts); pending.push({ texts: msg.texts, cb }); },
    lastError: undefined,
  },
};
// fast clock for the 60s "no answer" timeout
window.eval(read("words.js"));
window.eval(read("content.js").replace("AI_TIMEOUT_MS = 60000", "AI_TIMEOUT_MS = 1500"));

const app = document.getElementById("app");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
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
const answer = (p, results) => p.cb({ results });
const swap = (original, start, replacement) => ({ original, start, replacement, definition: "a definition" });

let failed = 0;
const check = (name, ok, info) => {
  if (!ok) failed++;
  console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "  " + JSON.stringify(info)));
};

(async () => {
  const T = "They ignored every complaint about the plan.";
  const a = tweet(T);
  await wait(900); // debounce sends the batch
  check("one batch sent after the debounce", sent.length === 1 && sent[0][0] === T, sent);
  check("tweet unchanged while waiting", swapsIn(a).length === 0, swapsIn(a));

  // the same tweet appears again (e.g. its post page) while the request is in flight
  const b = tweet(T);
  await wait(900);
  check("no second request for a text already in flight", sent.length === 1, sent);
  answer(pending.shift(), { [T]: [swap("ignored", 5, "disregarded")] });
  await wait(100);
  check("both copies get the answer", swapsIn(a).join() === "ignored>disregarded" && swapsIn(b).join() === "ignored>disregarded",
    { a: swapsIn(a), b: swapsIn(b) });

  // a third copy later: answered from memory, no request
  const c = tweet(T);
  await wait(900);
  check("later copies use the stored answer", sent.length === 1 && swapsIn(c).join() === "ignored>disregarded", { sent: sent.length, c: swapsIn(c) });

  // 12 new tweets: sent in batches of at most 10
  const many = [];
  for (let i = 0; i < 12; i++) many.push(tweet(`Tweet number ${i}: they ignored the plan again.`));
  await wait(900);
  const sizes = sent.slice(1).map((x) => x.length);
  check("batches of at most 10", sizes.every((n) => n <= 10) && sizes.reduce((x, y) => x + y, 0) === 12, sizes);

  // the model proposes junk: wrong position, a word that isn't there, unsafe text, a link
  const linkTweet = tweet("");
  linkTweet.innerHTML = 'Read <a href="#">the plan</a>, the plan is vague and they ignored it.';
  await wait(900);
  for (const p of pending.splice(0)) {
    const results = {};
    for (const t of p.texts) {
      results[t] = t.startsWith("Read")
        ? [swap("plan", 6, "scheme"), swap("zebra", 0, "quagga"), swap("vague", 0, "<b>x</b>"), swap("ignored", 999, "disregarded")]
        : [];
    }
    answer(p, results);
  }
  await wait(100);
  check("model output re-checked: link skipped, position snapped, junk dropped",
    swapsIn(linkTweet).join() === "plan>scheme,ignored>disregarded" && linkTweet.querySelector("a").textContent === "the plan",
    { swaps: swapsIn(linkTweet), html: linkTweet.innerHTML });

  // no answer at all: after the timeout those tweets fall back to the dictionary
  const lost = tweet("Honestly they ignored every single complaint we made.");
  await wait(900);
  check("request sent for the new tweet", pending.length === 1, pending.length);
  await wait(1700); // past the (shortened) timeout, never answered
  check("no answer: falls back to the dictionary after the timeout", swapsIn(lost).length > 0, swapsIn(lost));

  console.log(failed ? `${failed} AI content checks failed` : "PASS: AI mode in the content script");
  window.close();
  process.exit(failed ? 1 : 0);
})();
