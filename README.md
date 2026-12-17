# VocabMaxx

A Chrome extension that swaps everyday words in tweets on X for harder synonyms, so you build your vocabulary while you scroll.

- "an honest mistake" becomes "a candid blunder"
- hover a swapped word to see its definition and the word it replaced
- swapped words can be highlighted in blue, with a counter badge in the corner
- toggle everything from the toolbar popup

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and pick this folder.
3. Open x.com.

After pulling changes, click the reload icon on VocabMaxx in `chrome://extensions` and refresh x.com.

## Adding words

Edit [`words.js`](words.js). Each entry is a definition plus the word forms to swap:

```js
["to put right; to fix", { fix: "rectify", fixed: "rectified", fixing: "rectifying" }],
```

The hard word must drop into the sentence with the same meaning and grammar. Skip words with several meanings ("like", "kind", "right") and function words ("because", "so").
