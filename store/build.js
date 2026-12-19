// Builds the Chrome Web Store images from the real extension UI.
// Run: node store/build.js   (needs Chrome or Edge installed; output goes to store/images/)
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const { pathToFileURL } = require("url");

const root = path.join(__dirname, "..");
const out = path.join(__dirname, "images");
const tmp = path.join(__dirname, ".build");

const browser = [
  process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((p) => p && fs.existsSync(p));
if (!browser) throw new Error("Chrome not found: set CHROME=/path/to/chrome");
fs.mkdirSync(out, { recursive: true });
fs.rmSync(tmp, { recursive: true, force: true });
fs.mkdirSync(tmp, { recursive: true });
process.on("exit", () => fs.rmSync(tmp, { recursive: true, force: true })); // also after an error

const url = (file, q = "") => pathToFileURL(path.resolve(file)).href + q;
function shoot(page, file, w, h) {
  const dest = path.join(out, file);
  fs.rmSync(dest, { force: true }); // never leave an old image behind if this one fails
  execFileSync(browser, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=1",
    `--window-size=${w},${h}`, "--virtual-time-budget=4000", `--screenshot=${dest}`, page],
    { stdio: "ignore", timeout: 60000 });
  // a PNG starts with its signature; width and height are at bytes 16-23
  const png = fs.existsSync(dest) ? fs.readFileSync(dest) : Buffer.alloc(0);
  if (png.length < 24 || png.readUInt32BE(16) !== w || png.readUInt32BE(20) !== h) {
    throw new Error(`screenshot failed: ${file}`);
  }
  console.log("wrote store/images/" + file);
}

// The popup with a filled-in word log, built from the real popup.html, popup.css and popup.js.
const now = Date.now();
const log = {
  weary: { head: "weary", def: "tired, especially after long effort", original: "tired", count: 7, lastSeen: now - 60e3 },
  disregard: { head: "disregard", def: "to pay no attention to", original: "ignored", count: 5, lastSeen: now - 8 * 60e3 },
  indolent: { head: "indolent", def: "unwilling to work; lazy", original: "lazy", count: 2, lastSeen: now - 40 * 60e3 },
  endeavor: { head: "endeavor", def: "to try hard to do something", original: "trying", count: 4, lastSeen: now - 2 * 3600e3 },
  predominantly: { head: "predominantly", def: "for the most part", original: "mostly", count: 3, lastSeen: now - 5 * 3600e3 },
  exceedingly: { head: "exceedingly", def: "to a very great degree", original: "very", count: 9, lastSeen: now - 26 * 3600e3 },
};
const stub = `<script>
  const sync = { enabled: true, highlight: true, badge: false, intensity: "medium", muted: ["chortle"] };
  const local = { aiProvider: "dictionary", wordLog: ${JSON.stringify(log)} };
  const pick = (src, d) => Object.fromEntries(Object.keys(d).map((k) => [k, k in src ? src[k] : d[k]]));
  const area = (src) => ({ get: (d, cb) => cb ? cb(pick(src, d)) : Promise.resolve(pick(src, d)), set() {}, remove() {} });
  window.chrome = { storage: { sync: area(sync), local: area(local), onChanged: { addListener() {} } },
    permissions: { request: async () => true } };
</script>`;
const popup = fs.readFileSync(path.join(root, "popup.html"), "utf8")
  .replace('href="popup.css"', 'href="../../popup.css"')
  .replace('<script src="popup.js"></script>', stub + '<script src="../../popup.js"></script>');
fs.writeFileSync(path.join(tmp, "popup.html"), popup);

const icon = url(path.join(root, "icons", "icon128.png"));
const css = `
  * { box-sizing: border-box; margin: 0; }
  body { width: 1280px; height: 800px; overflow: hidden; display: flex; align-items: center;
         background: radial-gradient(circle at 15% 20%, #10314a, #05080b 60%); color: #e7e9ea;
         font-family: system-ui, -apple-system, "Segoe UI", sans-serif; }
  .copy { width: 470px; padding: 0 40px 0 72px; flex: none; }
  .brand { display: flex; align-items: center; gap: 12px; font-weight: 800; font-size: 22px; margin-bottom: 36px; }
  .brand img { width: 44px; height: 44px; }
  h1 { font-size: 46px; line-height: 1.08; font-weight: 800; letter-spacing: -0.02em; }
  h1 em { font-style: normal; color: #1d9bf0; }
  p { margin-top: 20px; font-size: 19px; line-height: 1.5; color: #a4b0bc; }
  .frame { flex: 1; height: 800px; position: relative; overflow: hidden; }
  iframe { border: 0; position: absolute; }
  ul { margin-top: 28px; padding: 0; list-style: none; }
  li { font-size: 19px; color: #c9d3dc; padding: 10px 0 10px 34px; position: relative; }
  .fine { margin-top: 36px; font-size: 13px; color: #5b6670; }
  li::before { content: "\\2713"; position: absolute; left: 0; color: #1d9bf0; font-weight: 800; }`;

function slide(name, title, text, frame) {
  fs.writeFileSync(path.join(tmp, name + ".html"), `<!DOCTYPE html><meta charset="utf-8"><style>${css}</style>
    <div class="copy"><div class="brand"><img src="${icon}">VocabMaxx</div><h1>${title}</h1>${text}
    ${frame.includes("demo.html") ? '<p class="fine">Simulated feed with made-up posts. VocabMaxx is not affiliated with X Corp.</p>' : ""}</div>
    <div class="frame">${frame}</div>`);
  shoot(url(path.join(tmp, name + ".html")), name + ".png", 1280, 800);
}
const demo = (q) => `<iframe src="${url(path.join(root, "docs", "demo.html"), q)}" style="left:0;top:0;width:810px;height:800px"></iframe>`;
// the popup is taller than the image: show its top and fade out the bottom edge
const popupFrame = `<div style="position:absolute;left:200px;top:40px;width:330px;height:760px;overflow:hidden;
  border-radius:14px 14px 0 0;-webkit-mask-image:linear-gradient(#000 80%,transparent)">
  <iframe src="${url(path.join(tmp, "popup.html"))}" style="left:0;top:0;width:330px;height:1100px"></iframe></div>`;

slide("screenshot-1", "Learn hard words <em>while you scroll</em>",
  "<p>VocabMaxx swaps a few everyday words in tweets for harder synonyms. Hover one to see what it means.</p>",
  demo("?shot=1"));
slide("screenshot-2", "Hover for the meaning. <em>Hear it said.</em>",
  "<p>Every swap shows its definition and the word it replaced. Click the speaker to hear it, or turn off a swap you don't like.</p>",
  demo("?shot=3"));
slide("screenshot-3", "Every word you've learned, <em>in one place</em>",
  "<p>The popup keeps a log of the words you've seen, how often, and what they mean. Pick how many swaps you want.</p>",
  popupFrame);
slide("screenshot-4", "Private <em>by design</em>",
  `<ul><li>Works offline with a built-in dictionary</li><li>No accounts, no tracking, no analytics</li>
   <li>Never touches what you type</li><li>Optional AI mode with your own API key</li><li>Free and open source</li></ul>`,
  demo("?shot=5"));

// small promo tile, 440x280
fs.writeFileSync(path.join(tmp, "tile.html"), `<!DOCTYPE html><meta charset="utf-8"><style>
  * { margin: 0; box-sizing: border-box; }
  body { width: 440px; height: 280px; overflow: hidden; padding: 34px 36px; color: #e7e9ea;
         background: radial-gradient(circle at 85% 10%, #135a8a, #05080b 70%); font-family: system-ui, "Segoe UI", sans-serif; }
  .brand { display: flex; align-items: center; gap: 12px; font-size: 30px; font-weight: 800; }
  .brand img { width: 52px; height: 52px; }
  h1 { margin-top: 26px; font-size: 25px; line-height: 1.2; font-weight: 800; }
  .swap { color: #1d9bf0; border-bottom: 2px dotted #1d9bf0; }
  s { color: #71767b; }
  p { margin-top: 10px; color: #a4b0bc; font-size: 15px; }
</style><div class="brand"><img src="${icon}">VocabMaxx</div>
<h1>Stop brainrotting.<br>Start vocabmaxxing.</h1>
<p>I am so <s>tired</s> <span class="swap">weary</span> of doomscrolling.</p>`);
shoot(url(path.join(tmp, "tile.html")), "promo-tile-440x280.png", 440, 280);
