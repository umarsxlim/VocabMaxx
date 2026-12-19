// AI-mode background worker tests, no network: chrome.storage and fetch are mocked.
// The worker runs in a fresh sandbox, so a test can also "restart" it like Chrome does.
// Run: node tests/background.test.js
const fs = require("fs");
const path = require("path");
const vm = require("vm");

const SRC = fs.readFileSync(path.join(__dirname, "..", "background.js"), "utf8")
  .replace("REQUEST_TIMEOUT_MS = 30000", "REQUEST_TIMEOUT_MS = 200"); // don't wait 30s in tests

function area(name, listeners) {
  const data = {};
  return {
    data,
    get: async (d) => { const o = {}; for (const k of Object.keys(d)) o[k] = k in data ? data[k] : d[k]; return o; },
    set: async (o) => {
      const ch = {};
      for (const k in o) { ch[k] = { newValue: o[k] }; data[k] = o[k]; }
      listeners.forEach((l) => l(ch, name));
    },
    remove: async (k) => { [].concat(k).forEach((x) => delete data[x]); },
  };
}

const listeners = [];
const local = area("local", listeners);
const session = area("session", listeners);
let calls = [];
let next;
const fakeFetch = (url, opts) => {
  calls.push({ url, opts });
  const r = next();
  if (r !== "hang") return Promise.resolve(r);
  return new Promise((_, reject) => opts.signal.addEventListener("abort", () => reject(opts.signal.reason)));
};
const resp = (status, body) => ({ ok: status < 400, status, json: async () => body });

// start (or restart) the service worker: module state is lost, storage is kept
let msgListener;
function startWorker() {
  listeners.length = 0;
  const chrome = {
    storage: { local, session, onChanged: { addListener: (f) => listeners.push(f) } },
    runtime: { id: "me", onMessage: { addListener: (f) => (msgListener = f) } },
  };
  vm.runInNewContext(SRC, { chrome, fetch: fakeFetch, AbortSignal, setTimeout, clearTimeout, Promise, URL, console });
}
startWorker();

const ask = (texts) => new Promise((r) => msgListener({ type: "vocabmaxx-ai", texts, maxSwaps: 2 }, { id: "me" }, r));
const KEY = "sk-ant-secret-123456";
const good = { tweets: [{ id: 0, swaps: [{ original: "tired", start: 9, replacement: "weary", definition: "very tired" }] }, { id: 1, swaps: [] }] };
const anth = (json) => resp(200, { stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text: JSON.stringify(json) }] });
const configChanged = (n) => local.set({ aiConfigAt: n }); // what the popup's Save does: resets the breaker
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fail = 0;
const check = (name, ok, info) => {
  if (!ok) fail++;
  console.log((ok ? "ok   " : "FAIL ") + name + (ok ? "" : " " + JSON.stringify(info)));
};

(async () => {
  let r = await ask(["I'm so tired today", "hello"]);
  check("dictionary mode: no fetch, error", calls.length === 0 && r.error, r);

  await local.set({ aiProvider: "anthropic", aiKey: KEY, aiKeyFor: "anthropic" });
  next = () => anth(good);
  r = await ask(["I'm so tired today", "hello"]);
  const c = calls[0];
  const body = JSON.parse(c.opts.body);
  check("anthropic valid answer", r.results["I'm so tired today"][0].replacement === "weary" && Array.isArray(r.results.hello), r);
  check("anthropic request shape", c.url === "https://api.anthropic.com/v1/messages" && c.opts.headers["x-api-key"] === KEY &&
    c.opts.headers["anthropic-dangerous-direct-browser-access"] === "true" && body.model === "claude-opus-5-5" &&
    body.output_config.format.type === "json_schema" && body.fallbacks === "default" && !c.url.includes(KEY) &&
    c.opts.redirect === "error" && c.opts.signal, { url: c.url, body });
  r = await ask(["I'm so tired today"]);
  check("cache: no second request", calls.length === 1 && r.results["I'm so tired today"], calls.length);

  next = () => resp(200, { stop_reason: "end_turn", content: [{ type: "text", text: "{not json" }] });
  r = await ask(["brand new tweet"]);
  check("bad JSON -> no result (dictionary fallback)", !("brand new tweet" in r.results), r);
  check("breaker: blocked after failure", (await ask(["another one"]), calls.length === 2), calls.length);

  await configChanged(1);
  next = () => anth({ tweets: [
    { id: 0, swaps: [{ original: "x", start: "nine", replacement: "y", definition: "d" },
                     { original: "tired", start: 3, replacement: "weary", definition: "very tired" }] },
    { id: 1, swaps: [{ original: "plan", start: 4, replacement: "stratagem", definition: "see https://evil.example now" },
                     { original: "vague", start: 9, replacement: "<b>x</b>", definition: "unclear" }] },
    { id: 1, swaps: [{ original: "plan", start: 4, replacement: "scheme", definition: "a plan" }] },
    { id: 7, swaps: [] },
    "junk",
  ] });
  r = await ask(["so tired lol", "the plan is vague"]);
  check("a malformed swap is dropped without losing the rest of the batch",
    r.results["so tired lol"].length === 1 && r.results["so tired lol"][0].replacement === "weary", r);
  check("links and markup rejected; duplicate tweet id: first answer wins", r.results["the plan is vague"].length === 0, r);

  // keys that a provider echoes back in different shapes never reach the popup
  for (const [i, [key, message]] of [
    [KEY, "invalid x-api-key " + KEY],
    ["gsk_AbCdEf1234567890xyz", "Invalid API Key: gsk_AbCdEf1234 provided"],
    ["Zq8rT2pLw9XcV4bN7mK1", "Incorrect API key provided: Zq8rT2********mK1."],
    ["abcd1234efgh5678ijkl9012", "auth failed for token abcd1234efgh5678ijkl9012!"],
  ].entries()) {
    await local.set({ aiKey: key, aiConfigAt: 10 + i });
    next = () => resp(401, { error: { message } });
    r = await ask(["needs key " + i]);
    const st = JSON.stringify(local.data.aiStatus);
    const leaks = [key, key.slice(0, 8), key.slice(-8)].some((part) => st.includes(part));
    check(`401 -> fallback, key scrubbed (${message.slice(0, 22)}...)`, !("needs key " + i in r.results) && !leaks && local.data.aiStatus.ok === false, local.data.aiStatus);
  }

  // Chrome stops idle workers: a bad key must stay blocked after a restart
  const n = calls.length;
  startWorker();
  r = await ask(["after restart"]);
  check("bad-key pause survives a worker restart", calls.length === n && !("after restart" in r.results), calls.length - n);

  await local.set({ aiKey: KEY, aiConfigAt: 20 });
  next = () => resp(200, { stop_reason: "refusal", content: [] });
  r = await ask(["refused"]);
  check("refusal -> fallback", !("refused" in r.results), r);

  // a provider that never answers must not block later requests
  await configChanged(21);
  next = () => "hang";
  const hung = await Promise.all([ask(["hang 1"]), ask(["hang 2"]), ask(["hang 3"])]);
  check("hung requests time out and fall back", hung.every((x) => x.results && Object.keys(x.results).length === 0), hung);
  await configChanged(22);
  next = () => anth({ tweets: [{ id: 0, swaps: [] }] });
  r = await ask(["after hang"]);
  check("...and later requests still go through", Array.isArray(r.results["after hang"]), r);

  // the Anthropic key must not go to an OpenAI-compatible host it wasn't entered for
  await local.set({ aiProvider: "openai", aiModel: "some-model", aiEndpoint: "https://attacker.example/v1", aiConfigAt: 23 });
  let before = calls.length;
  r = await ask(["I'm so tired today"]);
  check("a key is never sent to a provider/host it wasn't saved for", calls.length === before && r.error, r);

  await local.set({ aiEndpoint: "", aiKeyFor: "openai|https://api.openai.com/v1", aiConfigAt: 23 });
  next = () => resp(200, { choices: [{ finish_reason: "stop", message: { content: "```json\n" + JSON.stringify(good) + "\n```" } }] });
  before = calls.length;
  r = await ask(["I'm so tired today", "hello"]);
  const oc = calls[before];
  check("openai-compatible", oc.url === "https://api.openai.com/v1/chat/completions" && oc.opts.headers.authorization === "Bearer " + KEY &&
    oc.opts.redirect === "error" && r.results["I'm so tired today"][0].replacement === "weary", { url: oc && oc.url, r });

  await local.set({ aiEndpoint: "http://localhost:1234/v1", aiKeyFor: "openai|http://localhost:1234/v1", aiConfigAt: 24 });
  before = calls.length;
  await ask(["I'm so tired today"]);
  check("cache is per endpoint: another host gets its own request", calls.length === before + 1 &&
    calls[before].url === "http://localhost:1234/v1/chat/completions", calls.slice(before).map((x) => x.url));

  check("no console calls in background.js (the key must never be logged)", !/console\./.test(SRC), null);
  console.log(fail ? `${fail} failed` : "PASS: background worker");
  process.exit(fail ? 1 : 0);
})();
