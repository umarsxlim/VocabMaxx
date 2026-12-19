# Chrome Web Store listing

Everything needed to fill in the [Developer Dashboard](https://chrome.google.com/webstore/devconsole)
form, in the order it asks. Images are in [`images/`](images); rebuild them with
`node store/build.js` after the UI changes.

To upload: commit your changes, then run `npm run package`. It writes
`vocabmaxx-<version>.zip` in the repo root with only the extension files (manifest, scripts,
styles, popup, icons) from the last commit. The same zip is attached to each
[GitHub release](https://github.com/umarsxlim/VocabMaxx/releases).

## Store listing

**Name:** VocabMaxx

**Summary** (max 132 characters):

> Build your vocabulary while you scroll X. Swaps everyday words in tweets for harder synonyms, with definitions on hover.

**Category:** Education

**Language:** English

**Description:**

```
Stop brainrotting. Start vocabmaxxing.

VocabMaxx swaps a few everyday words in the tweets you scroll past for harder synonyms, so you pick up new words without trying. "I'm so tired" becomes "I'm so weary". Hover any swapped word to see what it means and the word it replaced.

FEATURES
• Learn while you scroll: a few swaps per tweet, highlighted in blue so you can spot them
• Hover for the definition, and click the speaker to hear it said
• Words you've seen: the popup keeps a log of every word, how often you've seen it and what it means
• Choose how many swaps you want: Low, Medium or High
• Don't like a swap? Click "Don't swap" and it won't come back (undo it in the popup)
• Context-aware: 300+ hand-checked word pairs with rules that skip a swap when the word means something else, plus names, links, hashtags and slang
• Never touches what you type

PRIVATE BY DESIGN
• Works offline with a built-in dictionary. No network requests at all in the default mode.
• No accounts, no analytics, no tracking
• Free and open source: github.com/umarsxlim/VocabMaxx

OPTIONAL AI MODE
Want smarter, context-aware swaps? Bring your own Anthropic or OpenAI-compatible API key. Tweet text you scroll past is then sent only to the provider you choose. Your key stays on your device and is never synced. Switch back to the offline dictionary any time.

Found a bad swap? Click "Bad swap?" on the hover card to report it.
```

**Graphic assets:**

| Field | File |
| --- | --- |
| Store icon (128×128) | `icons/icon128.png` |
| Screenshots (1280×800) | `images/screenshot-1.png` … `screenshot-4.png` |
| Small promo tile (440×280) | `images/promo-tile-440x280.png` |

**Official URL / homepage:** https://github.com/umarsxlim/VocabMaxx

**Support URL:** https://github.com/umarsxlim/VocabMaxx/issues

## Privacy practices tab

**Single purpose:**

> Helps users build vocabulary by replacing some everyday words in tweets on x.com with harder synonyms and showing their definitions.

**Permission justifications:**

| Permission | Justification |
| --- | --- |
| `storage` | Saves the user's settings (on/off, highlight, swap intensity, muted words), the list of words they've seen, and, only if they turn on AI mode, their API key and cached results, all on their own device. |
| Host permission: `x.com`, `twitter.com` (content script) | The extension's only job is to swap words in tweet text on these sites and show a definition on hover. It doesn't run anywhere else. |
| Host permission: `api.anthropic.com`, `api.openai.com` | Used only in the optional AI mode, which the user turns on with their own API key, to ask the chosen provider for word swaps. Never used in the default dictionary mode. |
| Optional host permissions (`https://*/*`, `localhost`, `127.0.0.1`) | Requested at runtime only when a user enters their own OpenAI-compatible endpoint (e.g. a local model) in AI mode, and only for that one host. |

**Remote code:** No, I am not using remote code. (All JavaScript is in the package. AI mode receives JSON data only, which is validated and never executed.)

**Data usage** — what the extension collects:

- In the default dictionary mode: **nothing**. Leave every box unchecked.
- If you want to declare AI mode precisely: tick **Website content** (tweet text the user scrolls past, sent only to the AI provider the user chose, only when they turn AI mode on) and **Authentication information** (the user's own API key, stored on their device and sent only to that provider).

Then tick all three certifications:

- I do not sell or transfer user data to third parties, outside of the approved use cases
- I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- I do not use or transfer user data to determine creditworthiness or for lending purposes

**Privacy policy URL:** https://github.com/umarsxlim/VocabMaxx/blob/main/PRIVACY.md

## Before you submit

- [ ] Pay the one-time developer registration fee and verify your email
- [ ] Bump `version` in `manifest.json` if you've uploaded this version before
- [ ] Load the zip with "Load unpacked" once and scroll X to check it works
- [ ] Review takes from a few days to a few weeks; host permissions and API keys can make it slower
