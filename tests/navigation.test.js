// Swaps must survive X rebuilding a tweet: opening a post, coming back with the Back button,
// or the same tweet showing up again. Runs in normal mode (randomness, spacing and cooldown
// on), where a tweet that lost track of its swaps would come back with different ones.
// Needs jsdom: `npm install` once, then `npm test`.
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

const TEXT = "Honestly they ignored every complaint, the plan was vague and the crowd was rowdy " +
  "and furious about the outrageous prices and the endless delays at the gate.";

const dom = new JSDOM('<!DOCTYPE html><html><body><main id="app"></main></body></html>', {
  runScripts: "outside-only",
  pretendToBeVisual: true,
});
const { window } = dom;
const { document } = window;
window.chrome = {
  storage: {
    sync: { get: (d, cb) => cb(d) },
    local: { get: (d, cb) => cb(d), set() {} },
    onChanged: { addListener() {} },
  },
  runtime: { getManifest: () => ({ version: "test" }) },
};
window.eval(read("words.js"));
window.eval(read("content.js"));

const app = document.getElementById("app");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const swapsIn = (el) => [...el.querySelectorAll(".vocab-swap")].map((s) => s.dataset.word + ">" + s.textContent);

// timeline markup: <article><div lang><span id="..-text"><span>text</span></span></div></article>
function timelineTweet(n) {
  const a = document.createElement("article");
  const d = document.createElement("div");
  d.lang = "en";
  d.dir = "auto";
  const s = document.createElement("span");
  s.id = `_r_${n}_-text`;
  const t = document.createElement("span");
  t.textContent = TEXT;
  s.append(t);
  d.append(s);
  a.append(d);
  return a;
}
// a post's own page: the main tweet has only <div lang dir="auto">, no -text span
function postPageTweet() {
  const a = document.createElement("article");
  const d = document.createElement("div");
  d.lang = "en";
  d.dir = "auto";
  const t = document.createElement("span");
  t.textContent = TEXT;
  d.append(t);
  a.append(d);
  return a;
}

let failed = 0;
const check = (name, ok, info) => {
  if (!ok) failed++;
  console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "  " + JSON.stringify(info)));
};

(async () => {
  app.append(timelineTweet(0));
  await wait(150);
  const first = swapsIn(app);
  check("tweet gets swaps in normal mode", first.length > 0, first);

  // Back button / reopening: X throws the tweet away and builds it again, several times
  let same = true;
  const seen = [];
  for (let i = 1; i <= 10; i++) {
    app.replaceChildren(timelineTweet(i));
    await wait(80);
    const now = swapsIn(app);
    seen.push(now);
    if (now.join() !== first.join()) same = false;
  }
  check("same swaps after the tweet is rebuilt 10 times (Back button)", same, { first, seen });
  const badge = document.getElementById("vocabmaxx-badge").textContent;
  check("badge counts a rebuilt tweet once", badge === `VocabMaxx: ${first.length} swaps in 1 tweets`, badge);

  // opening the post: the main tweet uses different markup
  app.replaceChildren(postPageTweet());
  await wait(150);
  const post = swapsIn(app);
  check("main tweet on a post's own page is swapped", post.length > 0, post);
  check("...with the same swaps as in the timeline", post.join() === first.join(), { first, post });

  // the timeline's div[lang] must not be processed on top of its -text span
  app.replaceChildren(timelineTweet(99));
  await wait(150);
  const wrapper = app.querySelector("div[lang]");
  const inner = app.querySelector('[id$="-text"]');
  check("timeline tweet swapped once, inside its -text span",
    swapsIn(wrapper).join() === swapsIn(inner).join() && swapsIn(inner).join() === first.join() &&
      !wrapper.querySelector(".vocab-swap .vocab-swap"),
    { wrapper: swapsIn(wrapper), inner: swapsIn(inner) });

  // the compose box is never touched, even with tweet-like markup
  const a = document.createElement("article");
  const box = document.createElement("div");
  box.lang = "en";
  box.setAttribute("contenteditable", "true");
  box.textContent = TEXT;
  a.append(box);
  app.replaceChildren(a);
  await wait(150);
  check("editable text is never swapped", swapsIn(app).length === 0 && box.textContent === TEXT, swapsIn(app));

  console.log(failed ? `${failed} navigation checks failed` : "PASS: swaps survive navigation");
  window.close();
  process.exit(failed ? 1 : 0);
})();
