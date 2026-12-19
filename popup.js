// Settings live in chrome.storage.sync; content.js listens for changes and applies them live.
const DEFAULTS = { enabled: true, highlight: true, badge: false, intensity: "medium" };
const LEVELS = ["low", "medium", "high"];
const LEVEL_NAMES = { low: "Low", medium: "Medium", high: "High" };

const slider = document.getElementById("intensity");
const sliderLabel = document.getElementById("intensity-label");

chrome.storage.sync.get(DEFAULTS, (values) => {
  for (const box of document.querySelectorAll(".switch[data-key]")) {
    const key = box.dataset.key;
    box.checked = values[key];
    box.addEventListener("change", () => chrome.storage.sync.set({ [key]: box.checked }));
  }

  const level = LEVELS.includes(values.intensity) ? values.intensity : "medium";
  slider.value = LEVELS.indexOf(level);
  sliderLabel.textContent = LEVEL_NAMES[level];
  slider.addEventListener("input", () => {
    sliderLabel.textContent = LEVEL_NAMES[LEVELS[slider.value]];
  });
  slider.addEventListener("change", () => {
    chrome.storage.sync.set({ intensity: LEVELS[slider.value] });
  });
});

// ---------- pronunciation: the browser's own text-to-speech, no network ----------
const canSpeak = typeof speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined";
function sayButton(word) {
  const b = document.createElement("button");
  b.type = "button";
  b.className = "say";
  b.textContent = "\u{1F50A}";
  b.title = "Pronounce";
  b.setAttribute("aria-label", "Pronounce " + word);
  b.addEventListener("click", () => {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(word);
    u.lang = "en-US";
    u.rate = 0.9;
    speechSynthesis.speak(u);
  });
  return b;
}

// ---------- muted words (storage.sync, set from the hover card's "Don't swap") ----------
const mutedSection = document.getElementById("muted-section");
const mutedList = document.getElementById("muted-list");
const mutedCount = document.getElementById("muted-count");

function renderMuted(list) {
  const words = Array.isArray(list) ? [...list].sort() : [];
  mutedList.replaceChildren();
  for (const w of words) {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "chip";
    chip.textContent = w + " \u00d7";
    chip.title = `Swap "${w}" again`;
    chip.addEventListener("click", () => {
      chrome.storage.sync.get({ muted: [] }, (v) => {
        const list = Array.isArray(v.muted) ? v.muted : [];
        chrome.storage.sync.set({ muted: list.filter((x) => x !== w) });
      });
    });
    mutedList.append(chip);
  }
  mutedCount.textContent = words.length ? `(${words.length})` : "";
  mutedSection.hidden = words.length === 0;
}

chrome.storage.sync.get({ muted: [] }, (v) => renderMuted(v.muted));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "sync" && changes.muted) renderMuted(changes.muted.newValue);
});

// ---------- word log (chrome.storage.local, written by content.js) ----------
const LOG_KEY = "wordLog";
const LOG_SHOWN = 50;
const logList = document.getElementById("log-list");
const logEmpty = document.getElementById("log-empty");
const logCount = document.getElementById("log-count");
const logClear = document.getElementById("log-clear");

function ago(t) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return Math.floor(s / 60) + "m ago";
  if (s < 86400) return Math.floor(s / 3600) + "h ago";
  return Math.floor(s / 86400) + "d ago";
}

function renderLog(log) {
  const entries = Object.values(log || {}).sort((a, b) => b.lastSeen - a.lastSeen);
  logList.replaceChildren();
  for (const e of entries.slice(0, LOG_SHOWN)) {
    const li = document.createElement("li");
    const head = document.createElement("span");
    head.className = "log-head";
    head.textContent = e.head;
    const meta = document.createElement("span");
    meta.className = "log-meta";
    meta.textContent = ` for "${e.original}" \u00b7 seen ${e.count}\u00d7 \u00b7 ${ago(e.lastSeen)}`;
    const def = document.createElement("div");
    def.className = "log-def";
    def.textContent = e.def;
    if (canSpeak) li.append(sayButton(e.head));
    li.append(head, meta, def);
    logList.append(li);
  }
  logCount.textContent = entries.length ? `(${entries.length})` : "";
  logEmpty.hidden = entries.length > 0;
  logClear.hidden = entries.length === 0;
}

chrome.storage.local.get({ [LOG_KEY]: {} }, (v) => renderLog(v[LOG_KEY]));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[LOG_KEY]) renderLog(changes[LOG_KEY].newValue);
});
logClear.addEventListener("click", () => chrome.storage.local.remove(LOG_KEY, () => renderLog({})));

// ---------- AI mode (chrome.storage.local only: the key is never synced) ----------
const AI_DEFAULTS = { aiProvider: "dictionary", aiKey: "", aiModel: "", aiEndpoint: "", aiStatus: null };
const MODEL_HINT = { anthropic: "claude-opus-5-5", openai: "your provider's model name" };
const OPENAI_BASE = "https://api.openai.com/v1";
const ai = {
  provider: document.getElementById("ai-provider"),
  fields: document.getElementById("ai-fields"),
  endpointField: document.getElementById("ai-endpoint-field"),
  endpoint: document.getElementById("ai-endpoint"),
  model: document.getElementById("ai-model"),
  key: document.getElementById("ai-key"),
  save: document.getElementById("ai-save"),
  status: document.getElementById("ai-status"),
};

function showStatus(text, cls) {
  ai.status.textContent = text;
  ai.status.className = "hint " + (cls || "");
}

function showFields() {
  const p = ai.provider.value;
  ai.fields.hidden = p === "dictionary";
  ai.endpointField.hidden = p !== "openai";
  ai.model.placeholder = MODEL_HINT[p] || "";
}

chrome.storage.local.get(AI_DEFAULTS, (v) => {
  ai.provider.value = v.aiProvider;
  ai.model.value = v.aiModel;
  ai.endpoint.value = v.aiEndpoint;
  // The saved key is never put back into the page; an empty field keeps it.
  ai.key.placeholder = v.aiKey ? "saved (type to replace)" : "paste your key";
  showFields();
  if (v.aiProvider !== "dictionary" && v.aiStatus) {
    showStatus(v.aiStatus.ok ? "Working" : "Error: " + v.aiStatus.message + " (using dictionary)", v.aiStatus.ok ? "ok" : "bad");
  } else if (v.aiProvider === "dictionary") {
    showStatus("Offline: no network requests");
  }
});
ai.provider.addEventListener("change", showFields);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.aiStatus && changes.aiStatus.newValue && ai.provider.value !== "dictionary") {
    const st = changes.aiStatus.newValue;
    showStatus(st.ok ? "Working" : "Error: " + st.message + " (using dictionary)", st.ok ? "ok" : "bad");
  }
});

// Which provider and host a key belongs to, e.g. "anthropic" or "openai|https://api.openai.com/v1".
function keyTarget(provider, endpoint) {
  return provider === "openai" ? "openai|" + (endpoint || OPENAI_BASE) : provider;
}

ai.save.addEventListener("click", async () => {
  const provider = ai.provider.value;
  const update = { aiProvider: provider, aiConfigAt: Date.now(), aiStatus: null };

  const typed = ai.key.value.trim();
  const saved = await chrome.storage.local.get({ aiKey: "", aiKeyFor: "" });
  if (provider === "dictionary" && typed) {
    return showStatus("Pick an AI provider to use a key; dictionary mode needs none.", "bad");
  }

  if (provider !== "dictionary") {
    update.aiModel = ai.model.value.trim();
    if (provider === "openai") {
      if (!update.aiModel) return showStatus("Enter a model name.", "bad");
      let url;
      try {
        url = new URL(ai.endpoint.value.trim() || OPENAI_BASE);
      } catch (e) {
        return showStatus("That base URL isn't valid.", "bad");
      }
      const local = ["localhost", "127.0.0.1"].includes(url.hostname);
      if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
        return showStatus("Use an https:// URL.", "bad");
      }
      update.aiEndpoint = url.href.replace(/\/+$/, "");
      // A custom endpoint needs its own host permission, asked for here and only here.
      // Match patterns have no port: "http://localhost/*" covers localhost:1234 too.
      if (url.origin !== new URL(OPENAI_BASE).origin) {
        try {
          const granted = await chrome.permissions.request({ origins: [url.protocol + "//" + url.hostname + "/*"] });
          if (!granted) return showStatus("Permission for that host was declined.", "bad");
        } catch (e) {
          return showStatus("Chrome refused access to that host.", "bad");
        }
      }
    }

    // A saved key is only reused for the provider and host it was entered for: never send
    // one provider's key to another, or to a new URL. background.js checks this too.
    const target = keyTarget(provider, update.aiEndpoint);
    if (typed) {
      update.aiKey = typed;
      update.aiKeyFor = target;
    } else if (!saved.aiKey) {
      return showStatus("Paste your API key first.", "bad");
    } else if (saved.aiKeyFor !== target) {
      return showStatus("Paste the API key for this provider.", "bad");
    }
  }

  await chrome.storage.local.set(update);
  ai.key.value = "";
  ai.key.placeholder = update.aiKey || saved.aiKey ? "saved (type to replace)" : "paste your key";
  showStatus(provider === "dictionary" ? "Offline: no network requests" : "Saved. Scroll X to try it.", "ok");
});
