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
