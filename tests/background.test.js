// AI-mode background worker tests, no network: chrome.storage and fetch are mocked.
// Run: node tests/background.test.js
const fs = require("fs");
const path = require("path");
const SRC = path.join(__dirname, "..", "background.js");
const store = {}; const listeners = []; let msgListener;
global.chrome = {
  storage: { local: {
    get: async (d) => { const o = {}; for (const k of Object.keys(d)) o[k] = k in store ? store[k] : d[k]; return o; },
    set: async (o) => { const ch = {}; for (const k in o) { ch[k] = { newValue: o[k] }; store[k] = o[k]; } listeners.forEach((l) => l(ch, "local")); },
  }, onChanged: { addListener: (f) => listeners.push(f) } },
  runtime: { id: "me", onMessage: { addListener: (f) => (msgListener = f) } },
};
let calls = []; let next;
global.fetch = async (url, opts) => { calls.push({ url, opts }); return next(); };
const resp = (status, body) => ({ ok: status < 400, status, json: async () => body });
eval(fs.readFileSync(SRC, "utf8"));
const ask = (texts) => new Promise((r) => msgListener({ type: "vocabmaxx-ai", texts, maxSwaps: 2 }, { id: "me" }, r));
const KEY = "sk-ant-secret-123456";
const good = { tweets: [{ id: 0, swaps: [{ original: "tired", start: 9, replacement: "weary", definition: "very tired" }] }, { id: 1, swaps: [] }] };
const anth = (json) => resp(200, { stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text: JSON.stringify(json) }] });
let fail = 0; const check = (name, ok, info) => { if (!ok) fail++; console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : " " + JSON.stringify(info))); };
(async () => {
  let r = await ask(["I'm so tired today", "hello"]);
  check("dictionary mode: no fetch, error", calls.length === 0 && r.error, r);

  await chrome.storage.local.set({ aiProvider: "anthropic", aiKey: KEY });
  next = () => anth(good);
  r = await ask(["I'm so tired today", "hello"]);
  const c = calls[0];
  const body = JSON.parse(c.opts.body);
  check("anthropic valid answer", r.results["I'm so tired today"][0].replacement === "weary" && Array.isArray(r.results.hello), r);
  check("anthropic request shape", c.url === "https://api.anthropic.com/v1/messages" && c.opts.headers["x-api-key"] === KEY &&
    c.opts.headers["anthropic-dangerous-direct-browser-access"] === "true" && body.model === "claude-opus-5-5" &&
    body.output_config.format.type === "json_schema" && body.fallbacks === "default" && !c.url.includes(KEY), { url: c.url, body });
  r = await ask(["I'm so tired today"]);
  check("cache: no second request", calls.length === 1 && r.results["I'm so tired today"], calls.length);

  next = () => resp(200, { stop_reason: "end_turn", content: [{ type: "text", text: "{not json" }] });
  r = await ask(["brand new tweet"]);
  check("bad JSON -> no result (dictionary fallback)", !("brand new tweet" in r.results), r);
  check("breaker: blocked after failure", (await ask(["another one"]), calls.length === 2), calls.length);

  await chrome.storage.local.set({ aiConfigAt: 1 }); // saving settings resets the breaker
  next = () => anth({ tweets: [{ id: 0, swaps: [{ original: "x", start: "nine", replacement: "y", definition: "d" }] }] });
  r = await ask(["wrong types"]);
  check("wrong field types rejected", !("wrong types" in r.results), r);

  await chrome.storage.local.set({ aiConfigAt: 2 });
  next = () => resp(401, { error: { message: "invalid x-api-key " + KEY } });
  r = await ask(["needs key"]);
  await new Promise((res) => setTimeout(res, 10));
  check("401 -> fallback, key scrubbed from status", !("needs key" in r.results) && !JSON.stringify(store.aiStatus).includes(KEY) && store.aiStatus.ok === false, store.aiStatus);

  await chrome.storage.local.set({ aiConfigAt: 3 });
  next = () => resp(200, { stop_reason: "refusal", content: [] });
  r = await ask(["refused"]);
  check("refusal -> fallback", !("refused" in r.results), r);

  await chrome.storage.local.set({ aiProvider: "openai", aiModel: "some-model", aiEndpoint: "", aiConfigAt: 4 });
  next = () => resp(200, { choices: [{ finish_reason: "stop", message: { content: "```json\n" + JSON.stringify(good) + "\n```" } }] });
  const before = calls.length;
  r = await ask(["I'm so tired today", "hello"]);
  const oc = calls[before];
  check("openai-compatible", oc.url === "https://api.openai.com/v1/chat/completions" && oc.opts.headers.authorization === "Bearer " + KEY &&
    r.results["I'm so tired today"][0].replacement === "weary", { url: oc && oc.url, r });

  check("no console calls in background.js (the key must never be logged)", !/console\./.test(fs.readFileSync(SRC, "utf8")), null);
  console.log(fail ? `${fail} failed` : "PASS: background worker");
  process.exit(fail ? 1 : 0);
})();
