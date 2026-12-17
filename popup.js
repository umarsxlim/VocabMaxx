const DEFAULTS = { enabled: true, highlight: true };

chrome.storage.sync.get(DEFAULTS, (values) => {
  for (const key of Object.keys(DEFAULTS)) {
    const box = document.getElementById(key);
    box.checked = values[key];
    box.addEventListener("change", () => {
      chrome.storage.sync.set({ [key]: box.checked });
    });
  }
});
