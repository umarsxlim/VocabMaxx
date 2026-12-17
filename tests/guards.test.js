// Context-guard tests in node (the same cases as tests/guards.html), plus the hover card's
// "Bad swap?" report link. Needs jsdom: run `npm install` once, then `npm test`.
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

const dom = new JSDOM('<!DOCTYPE html><html><body><div id="feed"></div></body></html>', {
  runScripts: "outside-only",
  pretendToBeVisual: true, // gives the page requestAnimationFrame
});
const { window } = dom;
const { document } = window;

window.eval(read("tests/cases.js"));
const CASES = window.CASES;
for (const [text] of CASES) {
  const a = document.createElement("article");
  const s = document.createElement("span");
  const i = document.createElement("span");
  s.id = "_R_test_-text";
  i.textContent = text;
  s.append(i);
  a.append(s);
  document.getElementById("feed").append(a);
}

window.VOCABMAXX_TEST = true;
window.chrome = {
  storage: {
    sync: { get: (d, cb) => cb(d) },
    local: { get: (d, cb) => cb(d), set() {} },
    onChanged: { addListener() {} },
  },
  runtime: { getManifest: () => JSON.parse(read("manifest.json")) },
};
window.eval(read("words.js"));
window.eval(read("content.js"));

let failed = 0;
const fail = (msg) => {
  failed++;
  console.log("FAIL " + msg);
};

setTimeout(() => {
  // ---- guard cases ----
  document.querySelectorAll("#feed article").forEach((a, i) => {
    const got = [...a.querySelectorAll(".vocab-swap")].map((s) => s.dataset.word.toLowerCase()).sort();
    const want = [...CASES[i][1]].sort();
    if (got.join() !== want.join()) fail(`"${CASES[i][0]}": expected [${want}] got [${got}]`);
  });
  const guardFails = failed;

  // ---- "Bad swap?" link ----
  const article = document.createElement("article");
  const tweet = document.createElement("span");
  tweet.id = "_R_report_-text";
  tweet.textContent = "Long day at work. Honestly they ignored every single complaint we made about it.";
  article.append(tweet);
  document.getElementById("feed").append(article);

  setTimeout(() => {
    const span = [...tweet.querySelectorAll(".vocab-swap")].find((s) => s.dataset.word === "ignored");
    if (!span) {
      fail("report test: 'ignored' was not swapped");
    } else {
      span.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
      const link = document.querySelector("#vocabmaxx-card .vsc-report");
      if (!link) fail("report test: no link in the hover card");
      else {
        const url = new URL(link.href);
        const q = url.searchParams;
        const version = JSON.parse(read("manifest.json")).version;
        const checks = [
          [url.origin + url.pathname === "https://github.com/umarsxlim/VocabMaxx/issues/new", "issue URL " + url.pathname],
          [q.get("template") === "bad-swap.yml", "template"],
          [q.get("swap") === "ignored → disregard", "swap: " + q.get("swap")],
          [q.get("title") === "Bad swap: ignored → disregard", "title: " + q.get("title")],
          // original wording, swapped word in brackets, the other swaps put back
          [q.get("tweet") === "Long day at work. Honestly they [ignored] every single complaint we made about it.", "tweet: " + q.get("tweet")],
          [q.get("source") === "Dictionary", "source: " + q.get("source")],
          [q.get("version") === version, "version: " + q.get("version")],
          [link.target === "_blank" && link.rel.includes("noopener"), "opens safely in a new tab"],
        ];
        for (const [ok, what] of checks) if (!ok) fail("report link " + what);
      }

      // the link must stay reachable: moving from the word into the card keeps it open
      const card = document.getElementById("vocabmaxx-card");
      span.dispatchEvent(new window.MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
      card.dispatchEvent(new window.MouseEvent("mouseover", { bubbles: true }));
      setTimeout(() => {
        if (card.style.display !== "block") fail("hover card closed while the mouse was on it");
        card.dispatchEvent(new window.MouseEvent("mouseleave"));
        setTimeout(() => {
          if (card.style.display !== "none") fail("hover card stayed open after the mouse left");
          console.log(guardFails ? `${guardFails} of ${CASES.length} guard cases failed` : `PASS: all ${CASES.length} guard cases`);
          console.log(failed > guardFails ? "report link tests failed" : "PASS: report link and hover card");
          window.close();
          process.exit(failed ? 1 : 0);
        }, 400);
      }, 400);
    }
    if (!span) process.exit(1);
  }, 200);
}, 300);
