// VocabMaxx background service worker: AI mode only.
//
// In dictionary mode (the default) nothing here ever runs a network request: the content
// script never sends a message, and this worker refuses anything while the provider is
// "dictionary".
//
// In AI mode the content script sends batches of up to 10 tweet texts. This worker asks the
// provider the user picked for context-correct swaps, validates the JSON strictly, caches
// the result per tweet text, and answers. Any failure is answered with an error, and the
// content script falls back to the dictionary for those tweets.
//
// The API key lives in chrome.storage.local only (never sync). It is never logged, never
// put in a URL, and only ever sent to the provider's own endpoint.

const PROVIDERS = {
  anthropic: { endpoint: "https://api.anthropic.com/v1/messages", model: "claude-opus-5-5" },
  openai: { endpoint: "https://api.openai.com/v1", model: "" },
};
const MAX_BATCH = 10;
const MAX_CHARS = 2000;           // longer posts: only the first 2000 characters are sent
const CACHE_KEY = "aiCache";
const CACHE_CAP = 2000;
const STATUS_KEY = "aiStatus";
const REQUEST_TIMEOUT_MS = 30000; // a hung provider must not block later requests

// ---------- cache (memory + storage.local), keyed by provider, model and tweet text ----------
let cache = null; // Map key -> swaps
let cacheSave = null;

async function loadCache() {
  if (cache) return cache;
  const v = await chrome.storage.local.get({ [CACHE_KEY]: [] });
  cache = new Map(Array.isArray(v[CACHE_KEY]) ? v[CACHE_KEY] : []);
  return cache;
}

function cacheSet(key, swaps) {
  cache.delete(key);
  cache.set(key, swaps);
  while (cache.size > CACHE_CAP) cache.delete(cache.keys().next().value); // oldest first
}

function saveCacheSoon() {
  clearTimeout(cacheSave);
  cacheSave = setTimeout(() => chrome.storage.local.set({ [CACHE_KEY]: [...cache] }), 1000);
}

function hash(str) {
  // two FNV-1a variants -> 64 bits, plenty to tell tweets apart
  let a = 2166136261, b = 5381;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    a = Math.imul(a ^ c, 16777619);
    b = Math.imul(b, 33) ^ c;
  }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36);
}

// ---------- circuit breaker ----------
// After a failure, stop calling the provider for a while so a bad key or an outage
// doesn't turn every scroll into a failed request. Saving the settings again resets it.
// The state is kept in chrome.storage.session too, because Chrome stops idle service
// workers: without it a restarted worker would retry a bad key straight away.
let blockedUntil = 0;
let failures = 0;
let breakerLoaded = false;
const BREAKER_KEY = "aiBreaker";
const session = chrome.storage.session;

async function loadBreaker() {
  if (breakerLoaded || !session) return;
  breakerLoaded = true;
  const v = (await session.get({ [BREAKER_KEY]: null }))[BREAKER_KEY];
  if (v) {
    blockedUntil = v.auth ? Infinity : v.until;
    failures = v.failures;
  }
}

function saveBreaker() {
  if (!session) return;
  const auth = blockedUntil === Infinity;
  session.set({ [BREAKER_KEY]: { auth, until: auth ? 0 : blockedUntil, failures } });
}

function trip(status) {
  failures++;
  const auth = status === 401 || status === 403;
  // bad key: stop until the settings change; otherwise back off 30s, 60s, ... up to 10 min
  blockedUntil = auth ? Infinity : Date.now() + Math.min(600000, 30000 * 2 ** (failures - 1));
  saveBreaker();
}

function resetBreaker() {
  blockedUntil = 0;
  failures = 0;
  breakerLoaded = true;
  if (session) session.remove(BREAKER_KEY);
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.aiProvider || changes.aiKey || changes.aiKeyFor || changes.aiModel || changes.aiEndpoint || changes.aiConfigAt) {
    resetBreaker();
    wrongKeyReported = false;
  }
});

function setStatus(ok, message) {
  chrome.storage.local.set({ [STATUS_KEY]: { ok, message, at: Date.now() } });
}

// Error text from a provider can echo the key, whole or in part ("Incorrect API key
// provided: sk-ab***", "Invalid API Key: gsk_AbCd..."). Strip anything that could be key
// material before the text is stored for the popup, then shorten it.
function clean(msg, key) {
  let s = String(msg || "");
  if (key) {
    s = s.split(key).join("[key]");
    if (key.length >= 8) {
      // any run that starts with the key's first 6 characters
      const head = key.slice(0, 6).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      s = s.replace(new RegExp(head + "\\S*", "g"), "[key]");
    }
  }
  s = s
    .replace(/\b(sk|key|gsk|xai|pk|rk)[-_][\w*.-]{3,}/gi, "[key]")       // common key prefixes
    .replace(/\S*\*{2,}\S*/g, "[key]")                                   // masked keys: abc***xyz
    .replace(/\b(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{20,}\b/g, "[key]"); // long random tokens
  return s.slice(0, 300);
}

// ---------- prompt and validation ----------
const SYSTEM = `You help people build vocabulary while they read tweets.
For each tweet, pick everyday words that can be replaced by a harder, less common synonym
that means exactly the same thing in that sentence, so the tweet still reads naturally.

Rules:
- Only swap a word when the harder word is a true drop-in in this context (same meaning,
  same part of speech and form: "ignored" -> "disregarded", "tired" -> "weary").
- Never swap slang, jokes, intensifiers used as slang ("insane", "crazy", "sick"), names,
  brands, quotes of other people, code, URLs, @mentions, #hashtags or emoji.
- Skip a tweet entirely if nothing fits well. Fewer, better swaps are the goal.
- "original" is the word exactly as it appears in the tweet. "start" is its character
  index in the tweet. "replacement" is the harder word in the same form (tense, plural).
- "definition" is a short plain-English definition of the replacement, at most 12 words.
- At most MAX swaps per tweet.`;

const SCHEMA = {
  type: "object",
  properties: {
    tweets: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "integer" },
          swaps: {
            type: "array",
            items: {
              type: "object",
              properties: {
                original: { type: "string" },
                start: { type: "integer" },
                replacement: { type: "string" },
                definition: { type: "string" },
              },
              required: ["original", "start", "replacement", "definition"],
              additionalProperties: false,
            },
          },
        },
        required: ["id", "swaps"],
        additionalProperties: false,
      },
    },
  },
  required: ["tweets"],
  additionalProperties: false,
};

function userPrompt(texts) {
  return "Tweets (JSON):\n" + JSON.stringify(texts.map((text, id) => ({ id, text }))) +
    '\n\nAnswer with JSON only: {"tweets":[{"id":0,"swaps":[{"original":"...","start":0,"replacement":"...","definition":"..."}]}]}';
}

// Strict validation: the answer must be {tweets: [...]}, or the whole batch is rejected.
// Inside it, a malformed tweet entry or swap is dropped on its own rather than costing the
// other tweets their answers. The content script re-checks every swap against the real
// tweet text before showing it.
const WORD = /^[A-Za-z][A-Za-z' -]{0,40}$/;
// plain words and punctuation only: no links, markup or code in a definition
const DEFINITION = /^[\p{L}\p{N} ,;:'"()\u2019\u2014\u2013.!?-]{1,200}$/u;

function validate(json, count, maxSwaps) {
  if (!json || typeof json !== "object" || !Array.isArray(json.tweets)) throw new Error("no tweets array");
  const out = new Array(count).fill(null);
  for (const t of json.tweets) {
    if (!t || !Number.isInteger(t.id) || t.id < 0 || t.id >= count || !Array.isArray(t.swaps)) continue;
    if (out[t.id]) continue; // duplicate id: the first answer wins
    const swaps = [];
    for (const s of t.swaps) {
      if (swaps.length >= maxSwaps) break;
      if (!s || typeof s !== "object") continue;
      const { original, start, replacement, definition } = s;
      if (typeof original !== "string" || typeof replacement !== "string" || typeof definition !== "string") continue;
      if (!Number.isInteger(start) || start < 0) continue;
      if (!WORD.test(original) || !WORD.test(replacement)) continue;
      const def = definition.trim();
      if (!DEFINITION.test(def) || /\b(?:https?|www)\b|\.(?:com|net|org|io|ly|co)\b/i.test(def)) continue;
      swaps.push({ original, start, replacement, definition: def });
    }
    out[t.id] = swaps;
  }
  return out; // null for tweets the model left out
}

function parseJson(text) {
  const s = String(text || "").trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  return JSON.parse(s);
}

// ---------- providers ----------
async function callAnthropic(cfg, texts, maxSwaps) {
  const model = cfg.aiModel || PROVIDERS.anthropic.model;
  // Server-side refusal fallback, for the models that support it.
  const fallback = /^claude-(fable-5-[12]|opus-5(-5)?|sonnet-5-5)$/.test(model);
  const headers = {
    "content-type": "application/json",
    "x-api-key": cfg.aiKey,
    "anthropic-version": "2026-10-21",
    "anthropic-dangerous-direct-browser-access": "true",
  };
  if (fallback) headers["anthropic-beta"] = "server-side-fallback-2026-07-01";
  const body = {
    model,
    max_tokens: 16000,
    system: SYSTEM.replace("MAX", maxSwaps),
    messages: [{ role: "user", content: userPrompt(texts) }],
    output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
  };
  if (fallback) body.fallbacks = "default";

  const res = await fetch(PROVIDERS.anthropic.endpoint, {
    method: "POST", headers, body: JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    redirect: "error", // never follow a redirect with the key attached
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(data?.error?.message || "HTTP " + res.status), { status: res.status });
  if (data?.stop_reason !== "end_turn") throw new Error("stopped: " + data?.stop_reason);
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  return parseJson(text);
}

async function callOpenAI(cfg, texts, maxSwaps) {
  const base = (cfg.aiEndpoint || PROVIDERS.openai.endpoint).replace(/\/+$/, "");
  if (!cfg.aiModel) throw new Error("Set a model name for your OpenAI-compatible provider.");
  const res = await fetch(base + "/chat/completions", {
    method: "POST",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    redirect: "error", // never follow a redirect with the key attached
    headers: { "content-type": "application/json", authorization: "Bearer " + cfg.aiKey },
    body: JSON.stringify({
      model: cfg.aiModel,
      messages: [
        { role: "system", content: SYSTEM.replace("MAX", maxSwaps) },
        { role: "user", content: userPrompt(texts) },
      ],
      response_format: { type: "json_object" },
    }),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(data?.error?.message || "HTTP " + res.status), { status: res.status });
  const choice = data?.choices?.[0];
  if (!choice || choice.finish_reason !== "stop") throw new Error("stopped: " + (choice?.finish_reason || "no answer"));
  return parseJson(choice.message?.content);
}

// ---------- requests from the content script ----------
let inFlight = 0;
let wrongKeyReported = false;

async function handle(msg) {
  const cfg = await chrome.storage.local.get({ aiProvider: "dictionary", aiKey: "", aiKeyFor: "", aiModel: "", aiEndpoint: "" });
  if (!PROVIDERS[cfg.aiProvider]) return { error: "dictionary mode" }; // never touches the network
  if (!cfg.aiKey) return { error: "no key" };
  // The key must have been entered for this provider and host (set by the popup on Save).
  const target = cfg.aiProvider === "openai"
    ? "openai|" + (cfg.aiEndpoint || PROVIDERS.openai.endpoint).replace(/\/+$/, "")
    : cfg.aiProvider;
  if (cfg.aiKeyFor !== target) {
    if (!wrongKeyReported) {
      wrongKeyReported = true;
      setStatus(false, "Enter your API key again and click Save");
    }
    return { error: "key not for this provider" };
  }

  const maxSwaps = Math.max(1, Math.min(3, Number(msg.maxSwaps) || 2));
  const texts = (Array.isArray(msg.texts) ? msg.texts : [])
    .filter((t) => typeof t === "string" && t.trim())
    .slice(0, MAX_BATCH);
  if (!texts.length) return { results: {} };

  await loadCache();
  await loadBreaker();
  const endpoint = cfg.aiProvider === "openai" ? (cfg.aiEndpoint || PROVIDERS.openai.endpoint) : "";
  const prefix = [cfg.aiProvider, endpoint, cfg.aiModel || PROVIDERS[cfg.aiProvider].model, maxSwaps, ""].join("|");
  const results = {};
  const todo = [];
  for (const t of texts) {
    const k = prefix + hash(t);
    if (cache.has(k)) results[t] = cache.get(k);
    else todo.push(t);
  }
  if (!todo.length) return { results };
  while (inFlight >= 2) await new Promise((r) => setTimeout(r, 250)); // at most 2 calls at once
  if (Date.now() < blockedUntil) return { results }; // missing ones fall back to the dictionary

  inFlight++;
  try {
    const sent = todo.map((t) => t.slice(0, MAX_CHARS));
    const json = cfg.aiProvider === "anthropic"
      ? await callAnthropic(cfg, sent, maxSwaps)
      : await callOpenAI(cfg, sent, maxSwaps);
    const swaps = validate(json, todo.length, maxSwaps);
    todo.forEach((t, i) => {
      if (!swaps[i]) return;
      results[t] = swaps[i];
      cacheSet(prefix + hash(t), swaps[i]);
    });
    saveCacheSoon();
    if (failures) resetBreaker();
    setStatus(true, "Working");
  } catch (e) {
    trip(e.status);
    setStatus(false, clean(e.message, cfg.aiKey));
  } finally {
    inFlight--;
  }
  return { results };
}

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.type !== "vocabmaxx-ai" || sender.id !== chrome.runtime.id) return;
  handle(msg).then(reply, () => reply({ error: "failed" }));
  return true; // answer asynchronously
});
