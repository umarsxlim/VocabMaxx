# VocabMaxx

**Stop brainrotting. Start vocabmaxxing.**

VocabMaxx is a Chrome extension that swaps everyday words in tweets on X for harder
synonyms, so you build your vocabulary while you scroll. Hover any swapped word to see what
it means and which word it replaced.

> "the crowd was rowdy and they ignored me" → "the throng was boisterous and they disregarded me"

## Features

- **Context-aware swaps.** 340 hand-checked dictionary entries with guards that skip the
  word when it means something else ("big fan", "that's insane", "happy birthday" stay as
  they are).
- **Hover for the definition**, plus the original word. Click the speaker to hear it said.
- **"Don't swap"** on any swap you don't like turns that word off for good. Undo it from the
  popup.
- **Spread out, not overwhelming.** Swaps are spaced through long tweets, and words you've
  seen recently get swapped less often, so common words don't vanish from your feed.
- **Swap intensity** slider: Low, Medium or High, applied live.
- **Words you've seen**: the popup keeps a list of every word you've come across (up to 500),
  with definitions.
- **Optional AI mode**: bring your own Anthropic or OpenAI-compatible API key for swaps
  picked by a model that reads the whole tweet. The dictionary stays the default and works
  offline.
- **Blue highlight** and a **counter badge**, each with its own switch.
- Leaves your compose box, @mentions, #hashtags and links alone. Works with "Show more" and
  infinite scroll.

## Install

VocabMaxx isn't on the Chrome Web Store yet, so you load it from this repo:

1. Download `vocabmaxx-<version>.zip` from the
   [latest release](https://github.com/umarsxlim/VocabMaxx/releases/latest) and unzip it
   (or `git clone` this repo for the newest code).
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the unzipped folder.
4. Open [x.com](https://x.com) and scroll. Click the VocabMaxx icon in the toolbar for
   settings.

After pulling changes, click the reload icon on VocabMaxx in `chrome://extensions` and
refresh x.com.

## AI mode (optional)

In the popup, set **Swaps come from** to:

- **AI: Anthropic**: paste an Anthropic API key. The model defaults to `claude-opus-5-5`;
  type another model name to change it.
- **AI: OpenAI-compatible**: paste a key, a model name and, for anything other than OpenAI
  itself, the API base URL (for example a local server or another provider with an
  OpenAI-compatible `/chat/completions` endpoint). A custom URL asks for permission to reach
  that host when you save.

How it works:

1. As tweets appear, their text is collected and sent in batches of up to 10 (at most the
   first 2,000 characters of each) to the provider you chose.
2. The model answers with JSON: which word to swap, where it is, the harder word and a short
   definition.
3. The extension checks every swap against the real tweet before showing it. Anything that
   doesn't match exactly, sits inside a link or looks unsafe is dropped.
4. Results are cached on your device by tweet text, so scrolling back or reopening a
   tweet uses the stored answer instead of sending it again.
5. If anything goes wrong (no key, a bad key, network trouble, an invalid answer), those
   tweets fall back to the dictionary, and calls pause for a while so a bad key doesn't
   fire a request on every scroll. The popup shows the last error.

**What is sent and where:** only tweet text you scroll past, only to the provider you picked.
Your API key stays in `chrome.storage.local` on your device. It is never synced, never
logged, and only sent to that provider. Using AI mode costs whatever your provider charges
for the tokens. Dictionary mode makes no network requests at all. Details in
[PRIVACY.md](PRIVACY.md).

## Adding words

Edit [`words.js`](words.js). Most entries use one of two helpers that also generate the
regular inflected forms:

```js
// verbs: ignore/ignores/ignored/ignoring -> disregard/disregards/disregarded/disregarding
V("to pay no attention to", "ignore", "disregard"),

// nouns: liar/liars -> prevaricator/prevaricators
N("a person who tells lies", "liar", "prevaricator"),
```

The helpers only generate forms when both words follow regular spelling rules. Irregular
words ("stole", "hid") and words that double a consonant are listed by hand:

```js
["to steal", { steal: "purloin", steals: "purloins", stole: "purloined", stolen: "purloined" }],
```

Context guards skip a swap where the word means something else. `notBefore` / `notAfter`
block the swap; `onlyBefore` / `onlyAfter` allow it only in that context. Each one tests
~40 characters on either side of the word. A shortened version of a real entry:

```js
["eager to know or learn", { curious: "inquisitive" }, {
  // "a curious feature" means strange, so only swap "I'm curious" / "curious about"
  onlyBefore: B("i'?m", "so", "really" /* ... */),
  onlyAfter: A("about", "if", "why" /* ... */),
}],
V("to irritate", "annoy", "vex", null, null, { no: ["ing"] }), // skip a generated form
```

**The rule:** the hard word must drop into the sentence with the same meaning and grammar.
Most English words have a second meaning, so check yours against a few real tweets. If the
other meaning shows up now and then, add a guard. If it's common, or the word is slang on X
("insane", "funny", "ate"), leave it out.

The extension also skips hyphenated compounds ("self-important"), plain-text domains
("fake.com"), words inside accented words ("calmé"), names capitalized mid-sentence ("Joy"),
capitalized names at the start of a sentence ("Shy Girl", "Dr. Wise") and doubled words
("very very").

## Demo page and store images

[`docs/demo.html`](docs/demo.html) is a made-up feed that runs the real extension code: open
it in Chrome to try VocabMaxx without X, or to record the demo GIF. `node store/build.js`
renders the Chrome Web Store screenshots from it into `store/images/`, and
[`store/listing.md`](store/listing.md) has the listing text and the privacy answers.

## Tests

```
npm install   # once: installs jsdom, used only by the tests
npm test
```

- `tests/words.test.js` checks the dictionary: at least 300 entries, no duplicate easy
  words, lowercase letters only, no banned slang words, valid guards.
- `tests/background.test.js` checks AI mode with a mocked `fetch`: no requests in
  dictionary mode, strict JSON validation, caching, fallback on errors and timeouts, the
  key never sent to another provider or host, and never appearing in error messages or logs.
- `tests/popup.test.js` checks the popup's AI settings: where the key is stored, that a
  saved key is never reused for another provider or URL, and host permissions.
- `tests/ai-content.test.js` checks AI mode on the page: batching, no duplicate requests,
  falling back when a request never answers, and re-checking what the model proposes.
- `tests/guards.test.js` runs every context case in [`tests/cases.js`](tests/cases.js)
  and checks the hover card's "Bad swap?" link.
- `tests/navigation.test.js` checks that a tweet keeps the same swaps when X rebuilds it
  (opening a post, the Back button) and that the compose box is never touched.
- `tests/card.test.js` checks the hover card's "Don't swap" and pronounce buttons and the
  popup's list of turned-off words.

The first two need nothing installed: `node tests/words.test.js` and
`node tests/background.test.js` work on their own. GitHub
Actions runs all of them on every push and pull request.

To see the context cases in a browser, open [`tests/guards.html`](tests/guards.html). Some
browsers block local scripts on `file://` pages; if so, serve the folder
(`python -m http.server`) and open `http://localhost:8000/tests/guards.html`.

Add a case to `tests/cases.js` for every word or guard you add, both where it should swap
and where it shouldn't.

## Contributing

Issues and pull requests are welcome, especially:

- **Bad swaps.** If VocabMaxx turned a tweet into nonsense, hover the word and click
  **Bad swap?**. It opens a GitHub issue with the swap and the tweet text already filled in,
  for you to check before posting. These are the most useful reports.
- **New words.** Follow the rule above, add test cases, and run `npm test` before opening a PR.
- **X markup changes.** X changes its HTML now and then. If swaps stop entirely, check the
  console for a `[VocabMaxx]` warning; the selector lives in `TWEET_SEL` in
  [`content.js`](content.js).

Please keep the extension dependency-free and the dictionary mode fully offline.

## License

[MIT](LICENSE) © 2026 Umar Salim
