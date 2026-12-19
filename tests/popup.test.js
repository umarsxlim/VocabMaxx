// Popup tests (jsdom, fake chrome.storage): settings and the AI key rules.
// Needs jsdom: `npm install` once, then `npm test`.
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

function area(name, listeners) {
  const data = {};
  return {
    data,
    get(d, cb) {
      const o = {};
      for (const k of Object.keys(d)) o[k] = k in data ? data[k] : d[k];
      if (cb) return void cb(o);
      return Promise.resolve(o);
    },
    set(o, cb) {
      const ch = {};
      for (const k in o) { ch[k] = { newValue: o[k] }; data[k] = o[k]; }
      listeners.forEach((l) => l(ch, name));
      if (cb) return void cb();
      return Promise.resolve();
    },
    remove(k, cb) {
      [].concat(k).forEach((x) => delete data[x]);
      if (cb) return void cb();
      return Promise.resolve();
    },
  };
}

const listeners = [];
const local = area("local", listeners);
const sync = area("sync", listeners);
const permissionRequests = [];
let grant = true;

function openPopup() {
  const html = read("popup.html").replace(/<script src="popup.js"><\/script>/, "");
  const dom = new JSDOM(html, { runScripts: "outside-only" });
  dom.window.chrome = {
    storage: { local, sync, onChanged: { addListener: (f) => listeners.push(f) } },
    permissions: { request: async (p) => { permissionRequests.push(...p.origins); return grant; } },
  };
  dom.window.eval(read("popup.js"));
  return dom.window.document;
}

const wait = (ms = 30) => new Promise((r) => setTimeout(r, ms));
let failed = 0;
const check = (name, ok, info) => {
  if (!ok) failed++;
  console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : "  " + JSON.stringify(info)));
};

async function save(doc, { provider, key = "", model, endpoint }) {
  doc.getElementById("ai-provider").value = provider;
  doc.getElementById("ai-provider").dispatchEvent(new doc.defaultView.Event("change"));
  doc.getElementById("ai-key").value = key;
  if (model !== undefined) doc.getElementById("ai-model").value = model;
  if (endpoint !== undefined) doc.getElementById("ai-endpoint").value = endpoint;
  doc.getElementById("ai-save").click();
  await wait();
  return doc.getElementById("ai-status").textContent;
}

(async () => {
  let doc = openPopup();
  await wait();

  let st = await save(doc, { provider: "anthropic" });
  check("no key: refuses to save", /Paste your API key/.test(st) && local.data.aiProvider === undefined, st);

  st = await save(doc, { provider: "anthropic", key: "  sk-ant-test-key-1  " });
  check("saves the key, trimmed, in storage.local only, bound to the provider",
    local.data.aiKey === "sk-ant-test-key-1" && local.data.aiKeyFor === "anthropic" && !("aiKey" in sync.data), local.data);
  check("key field is emptied and never shown again", doc.getElementById("ai-key").value === "" &&
    /saved/.test(doc.getElementById("ai-key").placeholder), doc.getElementById("ai-key").placeholder);

  // reopen the popup: the key must not be put back into the page
  doc = openPopup();
  await wait();
  check("reopened popup does not contain the key", !doc.documentElement.outerHTML.includes("sk-ant-test-key-1"), null);

  st = await save(doc, { provider: "openai", model: "m", endpoint: "https://attacker.example/v1" });
  check("switching to another host without a new key is refused",
    /Paste the API key for this provider/.test(st) && local.data.aiProvider === "anthropic" && local.data.aiKeyFor === "anthropic", { st, d: local.data });

  st = await save(doc, { provider: "dictionary" });
  check("dictionary mode saves without touching the key", local.data.aiProvider === "dictionary" && local.data.aiKey === "sk-ant-test-key-1", local.data);
  check("...placeholder still says the key is saved", /saved/.test(doc.getElementById("ai-key").placeholder), doc.getElementById("ai-key").placeholder);

  st = await save(doc, { provider: "anthropic" });
  check("back to the same provider reuses the saved key", local.data.aiProvider === "anthropic" && /Saved/.test(st), st);

  st = await save(doc, { provider: "dictionary", key: "sk-typed-in-dictionary" });
  check("a key typed in dictionary mode is not silently dropped", /dictionary mode needs none/.test(st) &&
    local.data.aiKey === "sk-ant-test-key-1", st);

  permissionRequests.length = 0;
  st = await save(doc, { provider: "openai", key: "local-key", model: "llama", endpoint: "http://localhost:11434/v1" });
  check("custom endpoint with a port: permission asked without the port",
    permissionRequests.join() === "http://localhost/*" && local.data.aiEndpoint === "http://localhost:11434/v1" &&
      local.data.aiKeyFor === "openai|http://localhost:11434/v1", { permissionRequests, d: local.data });

  st = await save(doc, { provider: "openai", model: "m", endpoint: "http://evil.example/v1" });
  check("plain http is refused for remote hosts", /https/.test(st), st);

  grant = false;
  st = await save(doc, { provider: "openai", key: "k2", model: "m", endpoint: "https://other.example/v1" });
  check("declined permission saves nothing", /declined/.test(st) && local.data.aiEndpoint === "http://localhost:11434/v1", st);

  // provider errors are shown as text, never as HTML
  local.set({ aiProvider: "anthropic", aiStatus: { ok: false, message: "<img src=x onerror=alert(1)>" } });
  await wait();
  const status = doc.getElementById("ai-status");
  check("error text is rendered as text", !status.querySelector("img") && status.textContent.includes("<img"), status.innerHTML);

  console.log(failed ? `${failed} popup checks failed` : "PASS: popup");
  process.exit(failed ? 1 : 0);
})();
