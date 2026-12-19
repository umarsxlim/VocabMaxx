// Builds the zip to upload to the Chrome Web Store: vocabmaxx-<version>.zip in the repo root.
// Packs the committed extension files only (via git archive), so tests, docs and anything
// uncommitted stay out. Run: npm run package
const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");

const root = path.join(__dirname, "..");
const git = (...args) => execFileSync("git", args, { cwd: root, encoding: "utf8" });

// everything the manifest loads, and nothing else
const FILES = ["manifest.json", "background.js", "content.js", "words.js", "style.css",
  "popup.html", "popup.css", "popup.js", "icons/"];

const manifest = JSON.parse(fs.readFileSync(path.join(root, "manifest.json"), "utf8"));
const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
if (manifest.version !== pkg.version) {
  throw new Error(`version mismatch: manifest.json ${manifest.version}, package.json ${pkg.version}`);
}

// every file the manifest names must be in the zip
const named = [
  manifest.background.service_worker,
  manifest.action.default_popup,
  ...Object.values(manifest.icons),
  ...Object.values(manifest.action.default_icon),
  ...manifest.content_scripts.flatMap((c) => [...(c.js || []), ...(c.css || [])]),
];
const missing = named.filter((f) => !FILES.some((x) => f === x || (x.endsWith("/") && f.startsWith(x))));
if (missing.length) throw new Error("manifest uses files not in the package list: " + missing.join(", "));

const dirty = git("status", "--porcelain", "--", ...FILES).trim();
if (dirty) {
  console.warn("Warning: these files have uncommitted changes, which are NOT in the zip:\n" + dirty);
}

const out = `vocabmaxx-${manifest.version}.zip`;
git("archive", "--format=zip", "-o", out, "HEAD", "--", ...FILES);
const list = git("ls-tree", "-r", "--name-only", "HEAD", "--", ...FILES).trim().split("\n");
console.log(`wrote ${out} (${(fs.statSync(path.join(root, out)).size / 1024).toFixed(0)} KB, from commit ${git("rev-parse", "--short", "HEAD").trim()})`);
console.log(list.map((f) => "  " + f).join("\n"));
