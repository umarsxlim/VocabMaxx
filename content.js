(() => {
  const MAP = window.VOCAB_MAP;
  // Swap intensity from the popup: share of eligible words swapped, and the minimum number of
  // characters between swaps (so they spread through long tweets).
  const INTENSITY = {
    low: { chance: 0.3, gap: 90 },
    medium: { chance: 0.6, gap: 45 },
    high: { chance: 0.9, gap: 20 },
  };
  let SWAP_CHANCE = INTENSITY.medium.chance;
  let MIN_GAP = INTENSITY.medium.gap;
  function setIntensity(level) {
    const v = INTENSITY[level] || INTENSITY.medium;
    SWAP_CHANCE = v.chance;
    MIN_GAP = v.gap;
    intensityLevel = INTENSITY[level] ? level : "medium";
    aiMaxSwaps = AI_MAX_SWAPS[intensityLevel];
  }
  const COOLDOWN_MS = 15 * 60 * 1000; // each recent swap of a word halves its chance, for 15 minutes

  // X's 2026 redesign: in feeds and replies the tweet body is <span id="..-text"> inside
  // <article>. The main tweet on a post's own page has no such span, only the
  // <div lang dir="auto"> that wraps every tweet body. Old markup kept as fallback.
  const TWEET_SEL = [
    'article [id$="-text"]',
    'article div[lang]:not(:has([id$="-text"]))',
    '[data-testid="tweetText"]',
  ].join(", ");
  // Elements we add to the page. Mutations inside them are ours and are ignored.
  const OWN_SEL = ".vocab-swap, #vocabmaxx-badge, #vocabmaxx-card";

  // The fixture page sets this to swap every word that passes the context guards.
  // Content scripts can't see page variables on x.com, so it has no effect there.
  const TEST = window.VOCABMAXX_TEST === true;

  // Context guards from words.js. Each is a RegExp or a list of them: notBefore/notAfter
  // veto a swap; onlyBefore/onlyAfter, if present, must match (either one is enough).
  // "before"/"after" are ~40 lowercase characters on each side of the word.
  const anyMatch = (r, s) => !!r && [].concat(r).some((x) => x.test(s));
  function contextOk(c, before, after) {
    if (!c) return true;
    if (anyMatch(c.notBefore, before) || anyMatch(c.notAfter, after)) return false;
    if (c.onlyBefore || c.onlyAfter) return anyMatch(c.onlyBefore, before) || anyMatch(c.onlyAfter, after);
    return true;
  }

  let enabled = true;
  let muted = new Set(); // hard words turned off from the hover card (see setMuted)

  // The text each tweet had right after we processed it. X re-renders the spans inside
  // the same element (e.g. on "Show more"), so a changed text means "process again".
  let seen = new WeakMap();

  // Swap keys ("word:position") each tweet got last time, so a re-render brings back
  // exactly those swaps without spending the words' cooldown again. Keyed by the tweet's
  // opening text, not its element: X builds new elements for the same tweet when you
  // open it or come back with the Back button, and those must show the same swaps.
  const KEPT_CAP = 3000;
  let kept = new Map();
  function keptFor(salt) {
    const keys = kept.get(salt);
    if (keys) {                      // move to the end: least recently seen go first
      kept.delete(salt);
      kept.set(salt, keys);
    }
    return keys;
  }
  function keep(salt, keys) {
    kept.set(salt, keys);
    if (kept.size > KEPT_CAP) kept.delete(kept.keys().next().value);
  }

  // Running totals for the badge, so it never has to query the whole document.
  // Counted per tweet (by its opening text), not per element, so a tweet X rebuilds when
  // you open it or go Back isn't counted again.
  let swapsIn = new Map(); // tweet opening text -> swaps it shows
  let totalSwaps = 0;
  let tweetsSeen = 0;

  // headword -> timestamps of recent swaps. Common words ("understand") would otherwise
  // vanish from the feed entirely; this makes them show up swapped only now and then.
  const recent = new Map();
  function recentCount(head) {
    const now = Date.now();
    const times = (recent.get(head) || []).filter((t) => now - t < COOLDOWN_MS);
    recent.set(head, times);
    return times.length;
  }

  // ---------- word log ----------
  // Every word the user has seen swapped, in chrome.storage.local (never synced):
  // { [headword]: { head, def, original, count, lastSeen } }, capped at LOG_CAP entries.
  // Writes are buffered and flushed at most every 2 seconds.
  const LOG_KEY = "wordLog";
  const LOG_CAP = 500;
  const logBuffer = new Map();
  let logTimer = null;

  function logWord(head, def, original) {
    const b = logBuffer.get(head) || { def, n: 0 };
    b.n++;
    b.original = original.toLowerCase();
    b.last = Date.now();
    logBuffer.set(head, b);
    if (!logTimer) logTimer = setTimeout(flushLog, 2000);
  }

  function flushLog() {
    clearTimeout(logTimer);
    logTimer = null;
    if (!logBuffer.size) return;
    const batch = new Map(logBuffer);
    logBuffer.clear();
    try {
      chrome.storage.local.get({ [LOG_KEY]: {} }, (v) => {
        const log = v[LOG_KEY] || {};
        for (const [head, b] of batch) {
          const e = log[head] || { head, count: 0 };
          e.def = b.def;
          e.original = b.original;
          e.count += b.n;
          e.lastSeen = b.last;
          log[head] = e;
        }
        const heads = Object.keys(log);
        if (heads.length > LOG_CAP) {
          heads.sort((a, b) => log[b].lastSeen - log[a].lastSeen).slice(LOG_CAP).forEach((h) => delete log[h]);
        }
        chrome.storage.local.set({ [LOG_KEY]: log });
      });
    } catch (e) {
      // the extension was reloaded while this tab stayed open; nothing to write to
    }
  }
  addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushLog(); });

  const keys = Object.keys(MAP).filter((k) => /^[a-z]+$/.test(k));
  // Word boundaries that know about accented letters: "calmé" or "fixé" is not "calm"/"fix".
  const RE = new RegExp("(?<![\\p{L}\\p{M}\\p{N}_])(" + keys.join("|") + ")(?![\\p{L}\\p{M}\\p{N}_])", "giu");

  function matchCase(original, replacement) {
    if (original.length > 1 && original === original.toUpperCase()) return replacement.toUpperCase();
    if (original[0] === original[0].toUpperCase()) return replacement[0].toUpperCase() + replacement.slice(1);
    return replacement;
  }

  // Stable pseudo-random number in [0, 1) for a string (FNV-1a). Picking swaps with this
  // instead of Math.random() means a re-render swaps the very same words again.
  function hash01(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return (h >>> 0) / 4294967296;
  }

  // Put the original words back: all of them, or only swaps to one hard word (muting it).
  function unswap(root, head) {
    root.querySelectorAll(".vocab-swap").forEach((s) => {
      if (head && s.dataset.head !== head) return;
      const parent = s.parentNode;
      const tweet = head && s.closest(TWEET_SEL);
      s.replaceWith(document.createTextNode(s.dataset.original));
      if (!head) return;
      if (parent) parent.normalize();
      if (tweet) seen.set(tweet, tweet.textContent); // its other swaps stay; no need to redo it
    });
  }

  // Text nodes of a tweet with their offsets in the whole text. Nodes inside links
  // (@mentions, #hashtags, URLs) are marked so nothing in them is ever swapped.
  function textNodes(el) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const out = [];
    let offset = 0;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      out.push({ node: n, start: offset, end: offset + n.nodeValue.length, link: !!n.parentElement.closest("a") });
      offset += n.nodeValue.length;
    }
    return out;
  }

  // A swap: { start, end, word (as written), hard, head, def, key? } with positions in the tweet text.

  // ---------- dictionary mode ----------
  function dictionarySwaps(el, text, nodes) {
    // per-tweet salt from the tweet's opening, which "Show more" doesn't change
    const salt = text.slice(0, 40);
    // tweet text lowercased, curly apostrophes straightened (same length)
    const full = text.replace(/[\u2018\u2019]/g, "'").toLowerCase();
    const prevKeys = keptFor(salt) || new Set();
    const nowKept = new Set();
    const swaps = [];
    let lastSwapEnd = -Infinity; // tweet position where the previous swap ended

    for (const { node, start: nodeOffset, link } of nodes) {
      if (link) continue;
      const nodeText = node.nodeValue;
      RE.lastIndex = 0;
      for (let m; (m = RE.exec(nodeText)); ) {
        const word = m[1].toLowerCase();
        const entry = MAP[word];
        if (!entry || muted.has(entry.head)) continue;
        const pos = nodeOffset + m.index;
        const end = pos + m[1].length;
        const key = word + ":" + pos;
        if (!prevKeys.has(key)) {
          // part of a compound or tag: self-important, world-famous, #happy, crowd_funded
          if (/[-#@/_]/.test(full[pos - 1] || "") || /[-/_]/.test(full[end] || "")) continue;
          // part of a plain-text domain or file name: fake.com, real.fake.io, notes.txt
          if ((full[end] === "." && /[a-z0-9]/.test(full[end + 1] || "")) ||
              (full[pos - 1] === "." && /[a-z0-9]/.test(full[pos - 2] || ""))) continue;
          // capitalized mid-sentence is usually a name: Joy, Rich, Great Britain
          const capped = m[1][0] !== m[1][0].toLowerCase() && m[1] !== m[1].toUpperCase();
          if (capped && entry.ctx && entry.ctx.lowercase) continue; // a title or name: Patience, Curiosity
          if (capped && !/(?:^|[.!?\u2026:"\u201c\n])\s*$/.test(full.slice(0, pos))) continue;
          // ...and so is a capitalized word that starts a capitalized run (Shy Girl, Sneaky Pete,
          // Forever 21) or follows a title (Dr. Wise, Mr. Clean)
          if (capped) {
            const next = text.slice(end, end + 30); // original case (full is lowercased)
            if (/^ +(?:\p{Lu}[\p{L}'\u2019]*|\d+)(?![\p{L}])/u.test(next) && !/^ +(?:I|A)\b(?!\.)/.test(next)) continue;
            if (/\b(?:dr|mr|mrs|ms|mx|st|prof|sr|jr|capt|gen|lt|sgt|rev)\.\s*$/.test(full.slice(Math.max(0, pos - 8), pos))) continue;
          }
          const before = full.slice(Math.max(0, pos - 40), pos);
          const after = full.slice(end, end + 40);
          // doubled words: "very very happy" shouldn't become "exceedingly very happy"
          if ((/(\w+)\s+$/.exec(before) || [])[1] === word || (/^\s+(\w+)/.exec(after) || [])[1] === word) continue;
          if (!contextOk(entry.ctx, before, after)) continue;
          if (!TEST) {
            if (pos - lastSwapEnd < MIN_GAP) continue;
            const chance = SWAP_CHANCE * 0.5 ** recentCount(entry.head);
            if (hash01(salt + key) > chance) continue;
            recent.get(entry.head).push(Date.now());
          }
          logWord(entry.head, entry.def, m[1]); // new swap, not a re-render of an old one
        }
        nowKept.add(key);
        swaps.push({ start: pos, end, word: m[1], hard: entry.hard, head: entry.head, def: entry.def, src: "dictionary" });
        lastSwapEnd = end;
      }
    }
    keep(salt, nowKept);
    return swaps;
  }

  // ---------- AI mode (bring your own key; requests go through background.js) ----------
  // Per-tweet results are cached by text, so a tweet is sent at most once per page load
  // (background.js also caches across pages). Anything invalid falls back to the dictionary.
  let aiMode = false;
  const AI_MAX_SWAPS = { low: 1, medium: 2, high: 3 };
  let aiMaxSwaps = AI_MAX_SWAPS.medium;
  let intensityLevel = "medium";
  const aiResults = new Map(); // tweet text -> raw swaps from the model ([] = none)
  const aiFailed = new Set();  // tweet texts the AI couldn't handle: use the dictionary
  const aiWaiting = new Map(); // tweet text -> Set of elements showing it
  let aiTimer = null;

  const aiInFlight = new Map(); // tweet text -> Set of elements waiting on a request already sent
  const AI_TIMEOUT_MS = 60000;   // no answer by then: dictionary for that batch

  function queueAi(el, text) {
    const flying = aiInFlight.get(text);
    if (flying) return void flying.add(el); // already asked: just wait for that answer
    let set = aiWaiting.get(text);
    if (!set) aiWaiting.set(text, (set = new Set()));
    set.add(el);
    // send after a short pause in scrolling, or right away once 10 are waiting
    clearTimeout(aiTimer);
    if (aiWaiting.size >= 10) sendAi();
    else aiTimer = setTimeout(sendAi, 600);
  }

  function sendAi() {
    clearTimeout(aiTimer);
    aiTimer = null;
    // texts answered meanwhile (another copy of the same tweet) need no request
    for (const [t, els] of aiWaiting) {
      if (aiResults.has(t) || aiFailed.has(t)) {
        els.forEach((e) => pendingTweets.add(e));
        aiWaiting.delete(t);
      }
    }
    const texts = [...aiWaiting.keys()].slice(0, 10);
    if (!texts.length) return schedule();
    for (const t of texts) {
      aiInFlight.set(t, aiWaiting.get(t));
      aiWaiting.delete(t);
    }
    if (aiWaiting.size) aiTimer = setTimeout(sendAi, 600);

    let finished = false;
    const done = (results) => {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      for (const t of texts) {
        const r = results && results[t];
        if (Array.isArray(r)) aiResults.set(t, r);
        else aiFailed.add(t);
        (aiInFlight.get(t) || []).forEach((e) => pendingTweets.add(e));
        aiInFlight.delete(t);
      }
      schedule();
    };
    const timeout = setTimeout(() => done(null), AI_TIMEOUT_MS);
    try {
      chrome.runtime.sendMessage({ type: "vocabmaxx-ai", texts, maxSwaps: aiMaxSwaps }, (res) => {
        // any problem (no key, network, bad JSON, extension reloaded): dictionary for this batch
        done(!chrome.runtime.lastError && res && res.results);
      });
    } catch (e) {
      done(null);
    }
  }

  const SAFE_WORD = /^[A-Za-z][A-Za-z' -]{0,40}$/;

  // Check every swap the model proposed against the real tweet text. Positions from a model
  // are only a hint: each swap is moved to the nearest whole-word occurrence of its original
  // word, or dropped. Nothing goes inside links, overlaps another swap, or exceeds the cap.
  function aiSwaps(text, nodes, raw) {
    const out = [];
    for (const s of raw) {
      if (out.length >= aiMaxSwaps) break;
      const original = String(s.original || "").trim();
      const replacement = String(s.replacement || "").trim();
      const def = String(s.definition || "").trim();
      if (!SAFE_WORD.test(original) || !SAFE_WORD.test(replacement)) continue;
      if (!def || def.length > 200) continue;
      if (original.toLowerCase() === replacement.toLowerCase()) continue;
      if (muted.has(replacement.toLowerCase())) continue; // turned off from the hover card

      const esc = original.replace(/ /g, "\\s+"); // only letters, ' and - remain: nothing to escape
      const re = new RegExp("(?<![\\p{L}\\p{M}\\p{N}_'#@/.-])" + esc + "(?![\\p{L}\\p{M}\\p{N}_'/-]|\\.[\\p{L}\\p{N}])", "giu");
      const hint = Number.isInteger(s.start) ? s.start : 0;
      let best = null;
      for (let m; (m = re.exec(text)); ) {
        const start = m.index, end = start + m[0].length;
        const node = nodes.find((n) => n.start <= start && end <= n.end);
        if (!node || node.link) continue; // inside a link or across two elements
        if (out.some((o) => start < o.end && o.start < end)) continue;
        if (!best || Math.abs(start - hint) < Math.abs(best.start - hint)) best = { start, end, word: m[0] };
      }
      if (!best) continue;
      out.push({ ...best, hard: replacement.toLowerCase(), head: replacement.toLowerCase(), def, src: "ai" });
    }
    return out.sort((a, b) => a.start - b.start);
  }

  // ---------- applying swaps ----------
  function applySwaps(nodes, swaps) {
    for (const { node, start, end } of nodes) {
      const mine = swaps.filter((s) => s.start >= start && s.end <= end);
      if (!mine.length) continue;
      const text = node.nodeValue;
      const frag = document.createDocumentFragment();
      let last = 0;
      for (const s of mine) {
        const a = s.start - start, b = s.end - start;
        let before = text.slice(last, a);
        let original = s.word;
        let shown = matchCase(s.word, s.hard);

        // keep "a"/"an" correct: "an honest take" -> "a candid take"
        const art = before.match(/\b(an?)(\s+)$/i);
        if (art) {
          const want = /^[aeiou]/i.test(s.hard) ? "an" : "a";
          if (art[1].toLowerCase() !== want) {
            const fixed = art[1][0] === "A" ? want[0].toUpperCase() + want.slice(1) : want;
            before = before.slice(0, art.index);
            original = art[0] + original;           // restore puts the old article back
            shown = fixed + art[2] + shown;
          }
        }

        frag.append(before);
        const span = document.createElement("span");
        span.className = "vocab-swap";
        span.dataset.original = original;
        span.dataset.word = s.word;
        span.dataset.head = s.head;
        span.dataset.def = s.def;
        span.dataset.src = s.src;
        span.textContent = shown;
        frag.append(span);
        last = b;
      }
      frag.append(text.slice(last));
      node.replaceWith(frag);
    }
  }

  function processTweet(el) {
    if (!enabled || !el.isConnected) return;
    if (!el.matches(TWEET_SEL)) return; // e.g. a div[lang] that has since got its own -text span
    if (el.isContentEditable || el.closest('[contenteditable="true"]')) return; // never edit what the user types
    const current = el.textContent;
    if (!current.trim()) return;             // X may fill the text in a moment later
    if (seen.get(el) === current) return;    // nothing new since our last pass
    unswap(el);                              // start clean if X kept some of our spans
    const text = el.textContent;
    const nodes = textNodes(el);

    let swaps;
    if (aiMode && !TEST && !aiFailed.has(text)) {
      const raw = aiResults.get(text);
      if (!raw) {
        seen.delete(el);
        queueAi(el, text);                   // shown unchanged until the answer arrives
        return;
      }
      swaps = aiSwaps(text, nodes, raw);
      if (!aiShown.has(text)) {              // log each AI swap once per page, like new dictionary swaps
        aiShown.add(text);
        swaps.forEach((s) => logWord(s.head, s.def, s.word));
      }
    } else {
      swaps = dictionarySwaps(el, text, nodes);
    }

    applySwaps(nodes, swaps);
    seen.set(el, el.textContent);
    const id = text.slice(0, 40);
    if (!swapsIn.has(id)) tweetsSeen++;
    totalSwaps += swaps.length - (swapsIn.get(id) || 0);
    swapsIn.set(id, swaps.length);
  }
  const aiShown = new Set();

  // ---------- badge (running totals, text only touched when it changes) ----------
  let badge;
  function updateBadge() {
    if (!badge) {
      badge = document.createElement("div");
      badge.id = "vocabmaxx-badge";
      document.body.append(badge);
    }
    const text = enabled ? `VocabMaxx: ${totalSwaps} swaps in ${tweetsSeen} tweets` : "VocabMaxx: off";
    if (badge.textContent !== text) badge.textContent = text;
  }

  function restoreAll() {
    unswap(document);
    seen = new WeakMap();
    kept = new Map();
    swapsIn = new Map();
    totalSwaps = 0;
    tweetsSeen = 0;
    recent.clear();
    aiShown.clear();
  }

  // ---------- batching ----------
  // The observer only collects work. It runs once per animation frame, with a timer as a
  // fallback because background tabs pause requestAnimationFrame.
  const pendingTweets = new Set();
  const pendingRoots = new Set();
  let scheduled = false;

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    const timer = setTimeout(flush, 100);
    requestAnimationFrame(() => { clearTimeout(timer); flush(); });
  }

  function flush() {
    if (!scheduled) return;
    scheduled = false;
    collect(observer.takeRecords()); // X may have changed more since the observer last ran
    if (enabled) {
      for (const root of pendingRoots) {
        if (root.isConnected) root.querySelectorAll(TWEET_SEL).forEach((t) => pendingTweets.add(t));
      }
      for (const el of pendingTweets) processTweet(el);
    }
    pendingRoots.clear();
    pendingTweets.clear();
    updateBadge();
    // Everything above ran synchronously, so any records left are from our own swaps.
    observer.takeRecords();
  }

  function collect(muts) {
    for (const m of muts) {
      for (const n of m.addedNodes) {
        const parent = n.nodeType === 1 ? n : n.parentElement;
        if (!parent || parent.closest(OWN_SEL)) continue; // our swap spans, badge, card
        // covers tweets filled in late and text re-rendered by "Show more"
        const tweet = parent.closest(TWEET_SEL);
        if (tweet) pendingTweets.add(tweet);
        else if (n.nodeType === 1 && n.firstElementChild) pendingRoots.add(n);
      }
    }
  }

  const observer = new MutationObserver((muts) => {
    collect(muts);
    if (pendingTweets.size || pendingRoots.size) schedule();
  });

  function rescan() {
    pendingRoots.add(document.body);
    schedule();
  }

  // ---------- selector health check ----------
  // If X changes its markup again, swaps silently stop. Warn once in the console when a
  // timeline has shown no matching tweets for ~8 seconds.
  let pathSince = location.pathname;
  let since = Date.now();
  const healthCheck = setInterval(() => {
    if (tweetsSeen > 0 || TEST) return clearInterval(healthCheck);
    if (location.pathname !== pathSince) {
      pathSince = location.pathname;
      since = Date.now();
      return;
    }
    if (Date.now() - since < 8000) return;
    const timeline = location.pathname === "/home" || document.querySelector("article");
    if (timeline && !document.querySelector(TWEET_SEL)) {
      console.warn(`[VocabMaxx] No tweets matched "${TWEET_SEL}" after 8 seconds. ` +
        "X may have changed its markup and the selector in content.js may be outdated.");
      clearInterval(healthCheck);
    }
  }, 2000);

  // ---------- settings (popup) ----------
  const DEFAULTS = { enabled: true, highlight: true, badge: false, intensity: "medium", muted: [] };
  const root = document.documentElement;

  chrome.storage.sync.get(DEFAULTS, (v) => {
    enabled = v.enabled;
    root.classList.toggle("vocab-highlight", v.highlight);
    root.classList.toggle("vocabmaxx-show-badge", v.badge);
    setIntensity(v.intensity);
    setMuted(v.muted);
    // AI mode is read from storage.local (with the key, which this script never reads)
    const start = (l) => {
      aiMode = !!l && l.aiProvider !== "dictionary";
      observer.observe(document.body, { childList: true, subtree: true });
      rescan();
    };
    if (chrome.storage.local) chrome.storage.local.get({ aiProvider: "dictionary" }, start);
    else start(null); // test pages that only stub storage.sync
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && (changes.aiProvider || changes.aiConfigAt)) {
      if (changes.aiProvider) aiMode = changes.aiProvider.newValue !== "dictionary";
      aiResults.clear();
      aiFailed.clear();
      if (enabled) {
        restoreAll();
        rescan();
      }
    }
    if (area !== "sync") return;
    if (changes.highlight) root.classList.toggle("vocab-highlight", changes.highlight.newValue);
    if (changes.badge) root.classList.toggle("vocabmaxx-show-badge", changes.badge.newValue);
    if (changes.muted) {
      // only take the newly muted words off the page; the other swaps stay as they are
      const before = muted;
      setMuted(changes.muted.newValue);
      for (const w of muted) if (!before.has(w)) unswap(document, w);
      observer.takeRecords();
      // an unmuted word: redo the tweets on screen so it can come back (their other swaps
      // are kept, since swaps are remembered per tweet)
      if (enabled && [...before].some((w) => !muted.has(w))) {
        seen = new WeakMap();
        rescan();
      }
    }
    if (changes.intensity) {
      setIntensity(changes.intensity.newValue);
      if (enabled) {
        restoreAll(); // re-swap open tweets at the new intensity, no reload needed
        rescan();
      }
    }
    if (changes.enabled) {
      enabled = changes.enabled.newValue;
      if (enabled) rescan();
      else {
        restoreAll();
        updateBadge();
        observer.takeRecords();
      }
    }
  });

  // ---------- muted words: swaps the user turned off from the hover card ----------
  // Stored in storage.sync as a list of hard words ("rectify"); muting one stops every form
  // of it (rectified, rectifying) and the same word from AI mode.
  const MUTED_CAP = 300; // storage.sync allows 8 KB per item

  function setMuted(list) {
    muted = new Set((Array.isArray(list) ? list : []).map((w) => String(w).toLowerCase()));
  }

  function muteWord(head) {
    const w = String(head || "").toLowerCase();
    if (!w || muted.has(w)) return;
    muted.add(w);
    if (muted.size > MUTED_CAP) muted.delete(muted.values().next().value); // oldest goes first
    unswap(document, w); // off this page now; other tabs do the same from storage.onChanged
    observer.takeRecords();
    try {
      // if saving fails (quota), the word stays off in this tab until it reloads
      const p = chrome.storage.sync.set({ muted: [...muted] });
      if (p && p.catch) p.catch(() => {});
    } catch (e) { /* extension reloaded: nothing to save to */ }
  }

  // ---------- pronunciation: the browser's own text-to-speech, no network ----------
  const canSpeak = typeof speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined";
  function speak(word) {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(word);
    u.lang = "en-US";
    u.rate = 0.9;
    speechSynthesis.speak(u);
  }

  // ---------- hover card: headword, definition, the word it replaced, and a report link ----------
  const REPO = "https://github.com/umarsxlim/VocabMaxx";
  const VERSION = (() => { try { return chrome.runtime.getManifest().version; } catch (e) { return "?"; } })();
  let card;
  let hideTimer = null;

  function hideCard() {
    clearTimeout(hideTimer);
    hideTimer = null;
    if (card) card.style.display = "none";
  }
  // a short delay so the mouse can travel from the word into the card
  function hideCardSoon() {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(hideCard, 300);
  }

  // The tweet's original text around one swap, with that swap marked: "...they [ignored] me..."
  function excerptFor(span) {
    const tweet = span.closest(TWEET_SEL);
    if (!tweet) return "";
    const MARK = "\u0000";
    const copy = tweet.cloneNode(true);
    const idx = [...tweet.querySelectorAll(".vocab-swap")].indexOf(span);
    copy.querySelectorAll(".vocab-swap").forEach((x, i) => x.replaceWith(i === idx ? MARK : x.dataset.original));
    const text = copy.textContent.replace(/\s+/g, " ");
    const at = text.indexOf(MARK);
    if (at < 0) return "";
    const R = 140; // characters of context on each side
    let before = text.slice(Math.max(0, at - R), at);
    let after = text.slice(at + 1, at + 1 + R);
    if (at > R) before = "\u2026" + before.replace(/^\S*\s/, "");
    if (at + 1 + R < text.length) after = after.replace(/\s\S*$/, "") + "\u2026";
    return before + "[" + span.dataset.original + "]" + after;
  }

  // Opens a pre-filled GitHub issue (template .github/ISSUE_TEMPLATE/bad-swap.yml).
  // Nothing is sent until the user reviews it and clicks "Create" on GitHub.
  function reportUrl(span) {
    const swap = span.dataset.word + " \u2192 " + span.dataset.head;
    const q = new URLSearchParams({
      template: "bad-swap.yml",
      title: "Bad swap: " + swap,
      swap,
      tweet: excerptFor(span),
      source: span.dataset.src === "ai" ? "AI mode" : "Dictionary",
      version: VERSION,
    });
    return REPO + "/issues/new?" + q;
  }

  document.addEventListener("mouseover", (e) => {
    if (card && card.contains(e.target)) return clearTimeout(hideTimer); // inside the card: keep it
    const s = e.target.closest?.(".vocab-swap");
    if (!s) return;
    clearTimeout(hideTimer);
    if (!card) {
      card = document.createElement("div");
      card.id = "vocabmaxx-card";
      card.addEventListener("mouseleave", hideCardSoon);
      document.body.append(card);
    }
    card.replaceChildren();
    const head = document.createElement("div");
    head.className = "vsc-head";
    head.textContent = s.dataset.head;
    const def = document.createElement("div");
    def.className = "vsc-def";
    def.textContent = s.dataset.def;
    const foot = document.createElement("div");
    foot.className = "vsc-foot";
    const orig = document.createElement("span");
    orig.className = "vsc-orig";
    orig.textContent = "replaced: " + s.dataset.word;
    const report = document.createElement("a");
    report.className = "vsc-report";
    report.textContent = "Bad swap?";
    report.title = "Report this swap on GitHub (you can review it before posting)";
    report.href = reportUrl(s);
    report.target = "_blank";
    report.rel = "noopener noreferrer";
    report.addEventListener("click", () => setTimeout(hideCard, 0));
    const actions = document.createElement("span");
    actions.className = "vsc-actions";
    const mute = document.createElement("button");
    mute.type = "button";
    mute.className = "vsc-mute";
    mute.textContent = "Don't swap";
    mute.title = `Stop swapping "${s.dataset.head}" (undo in the VocabMaxx popup)`;
    mute.addEventListener("click", () => {
      muteWord(s.dataset.head);
      hideCard();
    });
    actions.append(mute, report);
    foot.append(orig, actions);

    if (canSpeak) {
      const say = document.createElement("button");
      say.type = "button";
      say.className = "vsc-say";
      say.textContent = "\u{1F50A}";
      say.title = "Pronounce";
      say.setAttribute("aria-label", `Pronounce ${s.dataset.head}`);
      say.addEventListener("click", () => speak(s.dataset.head));
      head.append(" ", say);
    }
    card.append(head, def, foot);

    const r = s.getBoundingClientRect();
    card.style.display = "block";
    const w = card.offsetWidth, h = card.offsetHeight;
    let top = r.bottom + 6;
    if (top + h > innerHeight - 8) top = r.top - h - 6; // flip above near bottom
    card.style.top = top + "px";
    card.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + "px";
  });
  document.addEventListener("mouseout", (e) => {
    if (card && e.target.closest?.(".vocab-swap") && !card.contains(e.relatedTarget)) hideCardSoon();
  });
  addEventListener("scroll", hideCard, { passive: true });
})();
