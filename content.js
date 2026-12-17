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
  }
  const COOLDOWN_MS = 15 * 60 * 1000; // each recent swap of a word halves its chance, for 15 minutes

  // X's 2026 redesign: tweet body is <span id="..-text"> inside <article>. Old markup kept as fallback.
  const TWEET_SEL = 'article [id$="-text"], [data-testid="tweetText"]';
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

  // The text each tweet had right after we processed it. X re-renders the spans inside
  // the same element (e.g. on "Show more"), so a changed text means "process again".
  let seen = new WeakMap();

  // Swap keys ("word:position") each tweet got last time, so a re-render brings back
  // exactly those swaps without spending the words' cooldown again.
  let kept = new WeakMap();

  // Running totals for the badge, so it never has to query the whole document.
  let swapsIn = new WeakMap(); // tweet element -> swaps currently shown in it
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
  const RE = new RegExp("\\b(" + keys.join("|") + ")\\b", "gi");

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

  function unswap(root) {
    root.querySelectorAll(".vocab-swap").forEach((s) => {
      s.replaceWith(document.createTextNode(s.dataset.original));
    });
  }

  function processTweet(el) {
    if (!enabled || !el.isConnected) return;
    const current = el.textContent;
    if (!current.trim()) return;             // X may fill the text in a moment later
    if (seen.get(el) === current) return;    // nothing new since our last pass
    if (!swapsIn.has(el)) tweetsSeen++;
    unswap(el);                              // start clean if X kept some of our spans
    // per-tweet salt from the tweet's opening, which "Show more" doesn't change
    const salt = el.textContent.slice(0, 40);
    // original tweet text, lowercased, curly apostrophes straightened (same length)
    const full = el.textContent.replace(/[‘’]/g, "'").toLowerCase();

    let lastSwapEnd = -Infinity; // tweet position where the previous swap ended
    let count = 0;
    const prevKeys = kept.get(el) || new Set();
    const nowKept = new Set();

    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const nodes = [];
    for (let n = walker.nextNode(); n; n = walker.nextNode()) nodes.push(n);

    let offset = 0; // position of each text node within the whole tweet
    for (const node of nodes) {
      const text = node.nodeValue;
      const nodeOffset = offset;
      offset += text.length;
      if (node.parentElement.closest("a")) continue; // skip @mentions, #hashtags, URLs

      const frag = document.createDocumentFragment();
      let last = 0;
      let changed = false;
      RE.lastIndex = 0;

      for (let m; (m = RE.exec(text)); ) {
        const word = m[1].toLowerCase();
        const entry = MAP[word];
        if (!entry) continue;
        const pos = nodeOffset + m.index;
        const end = pos + m[1].length;
        const key = word + ":" + pos;
        if (!prevKeys.has(key)) {
          // part of a compound or tag: self-important, world-famous, #happy, crowd_funded
          if (/[-#@/_]/.test(full[pos - 1] || "") || /[-/_]/.test(full[end] || "")) continue;
          // capitalized mid-sentence is usually a name: Joy, Rich, Great Britain
          const capped = m[1][0] !== m[1][0].toLowerCase() && m[1] !== m[1].toUpperCase();
          if (capped && !/(?:^|[.!?…:"“\n])\s*$/.test(full.slice(0, pos))) continue;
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
        let before = text.slice(last, m.index);
        let original = m[1];
        let shown = matchCase(m[1], entry.hard);

        // keep "a"/"an" correct: "an honest take" -> "a candid take"
        const art = before.match(/\b(an?)(\s+)$/i);
        if (art) {
          const want = /^[aeiou]/i.test(entry.hard) ? "an" : "a";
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
        span.dataset.word = m[1];
        span.dataset.head = entry.head;
        span.dataset.def = entry.def;
        span.textContent = shown;
        frag.append(span);
        last = m.index + m[1].length;
        lastSwapEnd = nodeOffset + last;
        changed = true;
        count++;
      }

      if (changed) {
        frag.append(text.slice(last));
        node.replaceWith(frag);
      }
    }
    kept.set(el, nowKept);
    seen.set(el, el.textContent);
    totalSwaps += count - (swapsIn.get(el) || 0);
    swapsIn.set(el, count);
  }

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
    kept = new WeakMap();
    swapsIn = new WeakMap();
    totalSwaps = 0;
    tweetsSeen = 0;
    recent.clear();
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
  const DEFAULTS = { enabled: true, highlight: true, badge: false, intensity: "medium" };
  const root = document.documentElement;

  chrome.storage.sync.get(DEFAULTS, (v) => {
    enabled = v.enabled;
    root.classList.toggle("vocab-highlight", v.highlight);
    root.classList.toggle("vocabmaxx-show-badge", v.badge);
    setIntensity(v.intensity);
    observer.observe(document.body, { childList: true, subtree: true });
    rescan();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "sync") return;
    if (changes.highlight) root.classList.toggle("vocab-highlight", changes.highlight.newValue);
    if (changes.badge) root.classList.toggle("vocabmaxx-show-badge", changes.badge.newValue);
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

  // ---------- hover card: headword, definition, and the word it replaced ----------
  let card;
  document.addEventListener("mouseover", (e) => {
    const s = e.target.closest?.(".vocab-swap");
    if (!s) return;
    if (!card) {
      card = document.createElement("div");
      card.id = "vocabmaxx-card";
      document.body.append(card);
    }
    card.replaceChildren();
    const head = document.createElement("div");
    head.className = "vsc-head";
    head.textContent = s.dataset.head;
    const def = document.createElement("div");
    def.className = "vsc-def";
    def.textContent = s.dataset.def;
    const orig = document.createElement("div");
    orig.className = "vsc-orig";
    orig.textContent = "replaced: " + s.dataset.word;
    card.append(head, def, orig);

    const r = s.getBoundingClientRect();
    card.style.display = "block";
    const w = card.offsetWidth, h = card.offsetHeight;
    let top = r.bottom + 6;
    if (top + h > innerHeight - 8) top = r.top - h - 6; // flip above near bottom
    card.style.top = top + "px";
    card.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + "px";
  });
  document.addEventListener("mouseout", (e) => {
    if (card && e.target.closest?.(".vocab-swap")) card.style.display = "none";
  });
  addEventListener("scroll", () => card && (card.style.display = "none"), { passive: true });
})();
