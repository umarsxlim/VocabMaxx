(() => {
  const MAP = window.VOCAB_MAP;
  const SWAP_CHANCE = 0.6;   // share of eligible words that get swapped
  const MIN_GAP = 45;       // min characters between swaps, so they spread through long tweets
  const COOLDOWN_MS = 15 * 60 * 1000; // each recent swap of a word halves its chance, for 15 minutes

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

  // X's 2026 redesign: tweet body is <span id="..-text"> inside <article>. Old markup kept as fallback.
  const TWEET_SEL = 'article [id$="-text"], [data-testid="tweetText"]';

  let enabled = true;

  // The text each tweet had right after we processed it. X re-renders the spans inside
  // the same element (e.g. on "Show more"), so a changed text means "process again".
  let seen = new WeakMap();

  // Swap keys ("word:position") each tweet got last time, so a re-render brings back
  // exactly those swaps without spending the words' cooldown again.
  let kept = new WeakMap();

  // headword -> timestamps of recent swaps. Common words ("understand") would otherwise
  // vanish from the feed entirely; this makes them show up swapped only now and then.
  const recent = new Map();
  function recentCount(head) {
    const now = Date.now();
    const times = (recent.get(head) || []).filter((t) => now - t < COOLDOWN_MS);
    recent.set(head, times);
    return times.length;
  }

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
    if (!enabled) return;
    const current = el.textContent;
    if (!current.trim()) return;             // X may fill the text in a moment later
    if (seen.get(el) === current) return;    // nothing new since our last pass
    unswap(el);                              // start clean if X kept some of our spans
    // per-tweet salt from the tweet's opening, which "Show more" doesn't change
    const salt = el.textContent.slice(0, 40);
    // original tweet text, lowercased, curly apostrophes straightened (same length)
    const full = el.textContent.replace(/[\u2018\u2019]/g, "'").toLowerCase();

    let lastSwapEnd = -Infinity; // tweet position where the previous swap ended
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
          if (capped && !/(?:^|[.!?\u2026:"\u201c\n])\s*$/.test(full.slice(0, pos))) continue;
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
      }

      if (changed) {
        frag.append(text.slice(last));
        node.replaceWith(frag);
      }
    }
    kept.set(el, nowKept);
    seen.set(el, el.textContent);
    updateBadge();
  }

  let badge;
  function updateBadge() {
    if (!badge) {
      badge = document.createElement("div");
      badge.id = "vocabmaxx-badge";
      document.body.append(badge);
    }
    const n = document.querySelectorAll(".vocab-swap").length;
    const tweets = document.querySelectorAll(TWEET_SEL).length;
    badge.textContent = enabled
      ? `VocabMaxx: ${n} swaps in ${tweets} tweets`
      : "VocabMaxx: off";
  }

  function scan(root) {
    root.querySelectorAll(TWEET_SEL).forEach(processTweet);
  }

  function restoreAll() {
    unswap(document);
    seen = new WeakMap();
    kept = new WeakMap();
    updateBadge();
  }

  function setHighlight(on) {
    document.documentElement.classList.toggle("vocab-highlight", on);
  }

  chrome.storage.sync.get({ enabled: true, highlight: true }, (v) => {
    enabled = v.enabled;
    setHighlight(v.highlight);
    updateBadge();
    if (enabled) scan(document);
  });

  chrome.storage.onChanged.addListener((changes) => {
    if (changes.highlight) setHighlight(changes.highlight.newValue);
    if (!changes.enabled) return;
    enabled = changes.enabled.newValue;
    if (enabled) scan(document);
    else restoreAll();
  });

  // hover card: headword, definition, and the word it replaced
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

  new MutationObserver((muts) => {
    for (const m of muts) {
      for (const n of m.addedNodes) {
        const parent = n.nodeType === 1 ? n : n.parentElement;
        if (!parent) continue;
        // covers tweets filled in late and text re-rendered by "Show more"
        const tweet = parent.closest(TWEET_SEL);
        if (tweet) processTweet(tweet);
        else if (n.nodeType === 1) scan(n);
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
})();
