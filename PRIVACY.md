# Privacy

VocabMaxx has no server, no analytics and no tracking. What it does with your data depends
on the mode you pick in the popup.

## Dictionary mode (the default)

Nothing is sent anywhere. Swaps come from the word list bundled with the extension
([`words.js`](words.js)) and run entirely in your browser. In this mode the extension makes
no network requests at all.

## AI mode (optional, your own API key)

If you switch "Swaps come from" to an AI provider and enter your own API key:

- **What is sent:** the text of tweets as they appear on your screen (up to 10 per request,
  at most the first 2,000 characters of each), plus instructions asking for word swaps. No
  usernames, profile data, links, images, cookies or browsing history are sent by the
  extension.
- **Where it goes:** only to the provider you chose: `api.anthropic.com`,
  `api.openai.com`, or the OpenAI-compatible URL you entered yourself. Nothing goes to the
  VocabMaxx developer or anyone else. That provider's own privacy policy and data retention
  apply to what you send.
- **How often:** results are cached on your device by tweet text, so scrolling back or
  re-opening the same tweet uses the stored answer instead of sending it again. A tweet can
  be sent again if a request failed, if you change the provider, model or URL, or after the
  cache's oldest entries are cleared.
- **Your API key:** stored in `chrome.storage.local` on this device only. It is never synced
  to your Google account, never logged, never shown back in the popup, and only ever sent to
  the provider's endpoint as the authentication header. A saved key is tied to the provider
  and URL you entered it for: switching to another one asks for the key again.

Switch back to "Dictionary (offline)" at any time to stop all requests.

## Reporting a bad swap

The "Bad swap?" link in the hover card opens a new GitHub issue in your browser with the
swap, about 140 characters of the tweet on each side of it, and the extension version
filled in. Nothing is sent by clicking the link: you see the text on GitHub, can edit or
delete any of it, and it only becomes a public issue if you click "Create".

## Stored on your device

All in your browser's extension storage; none of it leaves your device:

- Settings (on/off, highlight, badge, intensity). These use `chrome.storage.sync`, so Chrome
  may sync them between your own signed-in browsers.
- The "Words you've seen" log: up to 500 words with their definitions, the word each one
  replaced, a count and when you last saw it. Clear it from the popup.
- In AI mode: your provider settings, API key and the cache of AI results.

Removing the extension deletes all of it.
