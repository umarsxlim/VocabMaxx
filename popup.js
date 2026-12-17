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
