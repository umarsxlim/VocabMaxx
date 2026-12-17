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

Edit [`words.js`](words.js). Each entry is a definition, the word forms to swap, and optional context guards:

```js
["wealthy", { rich: "affluent" }, {
  notBefore: B("that'?s", "get"),        // skip "that's rich", "get rich"
  notAfter: A("in", "text", "flavor"),   // skip "rich in protein", "rich text"
}],
```

**The rule:** the hard word must drop into the sentence with the same meaning and grammar. Most English words have a second meaning, so check yours in a few real tweets:

- If the other meaning shows up now and then, add a guard. `notBefore` / `notAfter` skip the swap; `onlyBefore` / `onlyAfter` allow it only in that context.
- If the other meaning is common ("funny" = amusing *or* odd, "no problem", "great"), leave the word out.
- List every verb form (`fix`, `fixes`, `fixed`, `fixing`) so grammar stays intact.

The extension also skips hyphenated compounds ("self-important"), names capitalized mid-sentence ("Joy"), and doubled words ("very very").

## Tests

Open [`tests/guards.html`](tests/guards.html) in Chrome. It swaps every word the guards allow and checks the result against [`tests/cases.js`](tests/cases.js). Add a case for each word or guard you add, both where it should swap and where it shouldn't.
