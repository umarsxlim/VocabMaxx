// VocabMaxx dictionary.
//
// Each entry: [definition, { easyForm: hardForm, ... }, guards?]
// The first hard form is the headword shown in the hover card (override with guards.head).
//
// THE RULE: the hard word must drop into the sentence with the same meaning and grammar.
// If a word has a second common meaning, either guard it or leave it out:
//   - leave out words that are wrong too often to guard: "funny" (amusing / odd),
//     "great", "crazy", "problem" ("no problem"), "truth" ("tell the veracity")
//   - guard the rest with the context around the word (~40 lowercase chars each side):
//       notBefore / notAfter    skip the swap if this matches
//       onlyBefore / onlyAfter  swap only if this matches (either one is enough)
//     B(...) builds "previous word is one of", A(...) builds "next word is one of".
//     Entries may be regexes, so A("fans?") matches "fan" and "fans".
// content.js also skips words in hyphenated compounds and capitalized words
// mid-sentence (names like "Joy", "Rich").
(() => {
  const B = (...w) => new RegExp("\\b(?:" + w.join("|") + ")\\s+$");
  const A = (...w) => new RegExp("^\\s+(?:" + w.join("|") + ")\\b");
  const END = /^\s*(?:[.,!?;:)"']|$)/; // nothing after the word but punctuation

  const ENTRIES = [
    // ---------- adjectives ----------
    ["extremely happy", { happy: "elated" }, {
      notAfter: A("birthday", "new year", "holidays", "hour", "to", "with", "thanksgiving", "anniversary",
        "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "halloween",
        "easter", "hanukkah", "diwali", "eid", "path", "medium", "place", "camper", "ending"),
    }],
    ["in low spirits; without hope", { sad: "despondent" }, {
      // only when describing how someone feels, not "that's sad" / "a sad excuse"
      onlyBefore: /\b(?:i'?m|i am|im|feel|feels|feeling|felt|he'?s|she'?s|they'?re|we'?re|you'?re|was|were|been|look|looks|looked|seem|seems|seemed|got|getting)\s+(?:so\s+|really\s+|very\s+|kinda\s+|pretty\s+|a bit\s+)?$/,
    }],
    ["extremely angry", { angry: "irate" }, { notAfter: A("birds?") }],
    ["extremely large", { huge: "colossal" }, {
      notAfter: A("fans?", "if", "thanks", "shout ?outs?", "props", "w", "l", "congrats", "respect"),
    }],
    ["extremely small", { tiny: "minuscule" }],
    ["shrewd; quick to understand", { smart: "astute" }, {
      notBefore: B("street", "book"),
      notAfter: A("phones?", "homes?", "watch(?:es)?", "tvs?", "contracts?", "cards?", "glasses", "rings?",
        "city", "cities", "speakers?", "devices?", "grid", "money", "ass", "pointers?", "tags?"),
    }],
    ["silly; lacking sense", { dumb: "inane" }, { notAfter: A("luck", "phones?", "down", "bell") }],
    ["extremely foolish", { stupid: "asinine" }, {
      notAfter: A("good", "expensive", "fast", "easy", "rich", "hard", "cheap", "long", "funny", "cute"),
    }],
    ["unwilling to work; lazy", { lazy: "indolent" }, {
      notAfter: A("load(?:ing|ed)?", "evaluation", "eye", "sunday", "saturday", "weekend", "morning",
        "afternoon", "evening", "day", "susan", "river", "boy"),
    }],
    ["tired, especially after long effort", { tired: "weary" }],
    ["extremely hungry", { hungry: "ravenous" }, {
      notBefore: B("little", "bit", "kinda", "kind of", "slightly", "sort of", "not", "not that", "not really"),
    }],
    ["wealthy", { rich: "affluent" }, {
      notBefore: B("that'?s", "thats", "that is", "get", "got", "getting", "filthy", "nutrient", "protein", "feature"),
      notAfter: A("in", "text", "flavou?r", "taste", "history", "content", "media", "with", "quick", "coming",
        "snippets?", "tea", "results?", "colou?rs?", "sauce"),
    }],
    ["not genuine; false", { fake: "spurious" }, {
      // skip the verb: "fake it", "they fake", "don't fake"
      notBefore: B("to", "gonna", "can", "can'?t", "cannot", "will", "won'?t", "don'?t", "didn'?t", "did",
        "they", "you", "we", "i", "just", "why", "never"),
      notAfter: A("it", "that", "this", "them", "him", "her", "a", "an", "the", "their", "his", "your",
        "my", "our", "being", "smiles?", "tan", "nails", "lashes"),
    }],
    ["odd; unusual", { weird: "peculiar", strange: "peculiar" }, { notAfter: A("flex", "al") }],
    ["dull and tiresome", { boring: "tedious" }, { notAfter: A("company", "machine", "bar") }],
    ["irritating", { annoying: "vexing" }],
    ["baffling; hard to follow", { confusing: "perplexing" }, {
      notAfter: /^\s+\S+\s+(?:with|for)\b/, // "confusing me with someone" is the verb
    }],
    ["absurd; contrary to reason", { ridiculous: "preposterous" }, {
      notAfter: A("good", "fast", "cheap", "easy", "cute", "funny"),
    }],
    ["making one uneasy or nervous", { scary: "unnerving" }, {
      notAfter: A("good", "accurate", "fast", "smart", "close", "real", "similar", "bad", "easy", "hours?", "spice"),
    }],
    ["unpleasant to look at", { ugly: "unsightly" }, {
      notBefore: B("got", "get", "gets", "getting", "turned", "turn", "turns", "the"),
      notAfter: A("truth", "side", "sweaters?", "duckling", "cry(?:ing)?", "betty", "head"),
    }],
    ["causing disgust", { gross: "repugnant", disgusting: "repugnant" }, {
      notAfter: A("income", "margins?", "profits?", "domestic", "revenue", "pay", "salary", "salaries", "weight",
        "negligence", "misconduct", "sales", "earnings", "receipts?", "tonnage", "product", "national",
        "rent", "amount", "value", "total", "proceeds", "violations?", "incompetence"),
    }],
    ["rude and disrespectful", { rude: "impertinent" }, { notAfter: A("awakening", "boy", "boys", "girl") }],
    ["loud and harsh", { loud: "raucous" }, {
      // skip the adverb: "out loud", "say it loud"
      notBefore: B("out", "it", "that", "this", "them", "aloud", "say", "said", "read", "think", "thinking"),
      notAfter: A("and clear", "and proud"),
    }],
    ["requiring great effort", { difficult: "arduous" }, {
      // arduous fits tasks and journeys, not people or decisions
      notAfter: A("to", "person", "people", "man", "woman", "men", "women", "child", "children", "kids?", "guy",
        "customers?", "questions?", "conversations?", "boss", "decisions?", "choices?", "patients?",
        "pregnancy", "situations?", "concept", "problems?", "topics?"),
    }],
    ["extremely bad", { terrible: "abysmal", awful: "abysmal" }, {
      notBefore: B("feel", "feels", "felt", "feeling", "look", "looks", "looked", "looking", "sound", "sounds"),
      notAfter: A("lot", "lots", "lotta", "of", "person", "people", "things?", "news", "loss", "tragedy",
        "accident", "pain", "headache", "dream", "nightmare", "twos", "fate", "mistake"),
    }],
    ["surprisingly impressive", { amazing: "astounding" }, { notAfter: A("grace", "race") }],
    ["of crucial importance", { important: "pivotal" }, {
      notAfter: A("to", "that", "for", "thing", "things", "part", "info", "information", "message", "notice",
        "announcement", "update", "reminder", "questions?", "note", "people", "person", "news", "work"),
    }],
    ["pointless; producing no result", { pointless: "futile" }],
    ["obvious without needing proof", { obvious: "self-evident" }, {
      notBefore: B("captain", "the", "so", "too", "very", "pretty", "more", "most"),
      notAfter: A("choices?", "answers?", "solutions?", "reasons?", "joke", "troll", "bait", "bot", "winner"),
    }],
    ["unreasonably high (of a price)", { expensive: "exorbitant", overpriced: "exorbitant" }, {
      // exorbitant describes a price, not the item: "exorbitant rent", never "exorbitant car"
      onlyAfter: A("prices?", "rents?", "fees?", "costs?", "rates?", "bills?", "tuition", "taxes", "tickets?",
        "subscriptions?", "premiums?", "fares?", "salaries", "salary", "markups?", "interest"),
    }],
    ["famous and respected", { famous: "renowned" }, { notAfter: A("last words") }],
    ["full of danger", { dangerous: "perilous" }, {
      notAfter: A("man", "men", "woman", "women", "person", "people", "guy", "dogs?", "criminals?", "weapons?",
        "drugs?", "game", "precedent", "levels?", "goods", "drivers?", "ideas?", "minds?"),
    }],
    ["cautious; unwilling to take risks", { careful: "circumspect" }, {
      notAfter: A("what", "not", "to", "how", "where", "who"),
    }],
    ["refusing to change one's mind", { stubborn: "obstinate" }, {
      notAfter: A("stains?", "fat", "belly", "cough", "acne", "weeds?", "pounds", "pain"),
    }],
    ["excessively greedy", { greedy: "avaricious" }, {
      notAfter: A("algorithms?", "approach", "search", "decoding", "method", "sampling"),
    }],
    ["frank and open in speech", { honest: "candid" }, {
      // "to be honest" -> "to be candid", but not "an honest mistake" or "an honest man"
      onlyBefore: B("be", "being", "been", "just", "brutally", "totally", "completely"),
      onlyAfter: A("opinions?", "reviews?", "answers?", "feedback", "takes?", "questions?", "conversations?",
        "assessments?", "thoughts", "critique", "advice", "discussions?", "interview"),
    }],
    ["anxious that something bad will happen", { nervous: "apprehensive", anxious: "apprehensive" }, {
      notAfter: A("to", "breakdown", "system", "wreck", "energy", "laugh", "pee", "attachment", "tick"),
    }],
    ["fearless; adventurous", { brave: "intrepid", fearless: "intrepid" }, {
      notBefore: B("the", "home of the"),
      notAfter: A("new world", "face"),
    }],
    ["shy; lacking self-confidence", { shy: "diffident" }, { notAfter: A("of", "away") }],
    ["outdated; old-fashioned", { outdated: "antiquated" }],
    ["behaving as if superior to others", { arrogant: "supercilious" }],
    ["showy; meant to impress", { flashy: "ostentatious" }],
    ["domineering; bossy", { bossy: "overbearing" }],
    ["hot-tempered; easily angered", { grumpy: "irascible", cranky: "irascible" }, {
      notAfter: A("cat", "old man", "bear"),
    }],
    ["very talkative", { talkative: "loquacious" }],
    ["very generous with gifts or money", { generous: "munificent" }, {
      notAfter: A("portions?", "amounts?", "servings?", "helping", "sizes?", "estimate", "interpretation",
        "reading", "margins?", "spacing", "pour", "limits?", "free tier", "with time"),
    }],

    // ---------- verbs (every form listed so grammar stays intact) ----------
    ["to hate intensely", { hates: "abhors", hated: "abhorred" }],
    ["to put right; to repair", { fix: "rectify", fixes: "rectifies", fixed: "rectified", fixing: "rectifying" }, {
      // skip the noun ("a quick fix", "bug fixes") and idioms ("fixed income", "fixing to", "fix up")
      notBefore: B("a", "the", "quick", "bug", "this", "that", "easy", "simple", "temporary", "hot", "my", "your",
        "our", "their", "his", "her", "its", "no", "any", "some", "these", "those", "minor", "small",
        "security", "daily", "in", "get", "need", "needs", "hot", "permanent"),
      notAfter: A("for", "is", "was", "will", "income", "prices?", "rates?", "point", "term", "costs?", "menu",
        "gear", "schedule", "assets?", "to", "on", "up", "it is", "here"),
    }],
    ["to keep out of sight; to keep secret",
      { hide: "conceal", hides: "conceals", hid: "concealed", hidden: "concealed", hiding: "concealing" }, {
      // conceal needs an object: "hide behind", "hide from", "in hiding" don't work
      notBefore: B("in", "into", "out of", "go into", "went into"),
      notAfter: A("gems?", "talents?", "and seek", "in plain sight", "behind", "from", "out", "away", "under",
        "in", "inside", "there", "here", "spot", "camera", "layer"),
    }],
    ["to pay no attention to",
      { ignore: "disregard", ignores: "disregards", ignored: "disregarded", ignoring: "disregarding" }],
    ["to agree; to share an opinion", { agree: "concur", agrees: "concurs" }, {
      notAfter: A("to", "upon"), // "agree to" means consent
    }],
    ["to agree; to share an opinion", { agreed: "concurred" }, {
      head: "concur",
      // skip "Agreed." on its own and "the agreed price"
      onlyBefore: B("i", "we", "they", "he", "she", "you", "everyone", "both", "all", "have", "has", "had",
        "never", "finally", "also", "already", "who", "experts", "and"),
      notAfter: A("to", "upon"),
    }],
    ["to make clear; to explain",
      { explain: "elucidate", explains: "elucidates", explained: "elucidated", explaining: "elucidating" }, {
      notAfter: A("yourself", "himself", "herself", "themselves", "myself", "itself", "away", "that away", "it away"),
    }],
    ["to grasp the meaning of", { understand: "comprehend", understands: "comprehends" }, {
      // "I understand (that you're busy)" is sympathy; "I don't understand" is the real sense
      notBefore: B("i", "we", "totally", "completely", "fully", "can", "do", "i do"),
      notAfter: A("that", "you", "you'?re", "youre", "your", "ur", "the assignment"),
    }],
    ["to criticize harshly", {
      criticize: "castigate", criticizes: "castigates", criticized: "castigated", criticizing: "castigating",
      criticise: "castigate", criticises: "castigates", criticised: "castigated", criticising: "castigating",
    }],
    ["to steal", { steal: "purloin", steals: "purloins", stole: "purloined", stolen: "purloined" }, {
      notBefore: B("a", "what a", "such a", "the", "total", "absolute"), // "what a steal"
      notAfter: A("the show", "my heart", "your heart", "hearts?", "the spotlight", "a base", "bases?",
        "the scene", "a glance", "a kiss", "away", "from", "the ball", "my look", "the look", "this look"),
    }],
    ["to beg earnestly", { beg: "implore", begged: "implored", begging: "imploring" }, {
      notAfter: A("to differ", "the question", "for", "off", "of"),
    }],
    ["to ridicule; to make fun of", { mock: "deride", mocks: "derides", mocked: "derided", mocking: "deriding" }, {
      notAfter: A("drafts?", "exams?", "tests?", "interviews?", "ups?", "data", "objects?", "trials?",
        "elections?", "turtle", "tones?", "birds?", "servers?", "functions?", "neck"),
    }],
    ["to laugh gleefully", { laughed: "chortled", laughing: "chortling" }, {
      notBefore: B("no", "a", "the"),
      notAfter: A("it off", "off", "stock", "matter", "my ass", "emoji", "gas"),
    }],
    ["to eat hungrily", { ate: "devoured", eating: "devouring" }, {
      // needs a food-like object: skip slang "she ate", "eating well", "healthy eating"
      onlyAfter: /^\s+(?!(?:up|out|into|you|me|and|that|it|this|lol|fr|today|again|well|right|healthy|less|more|clean|disorder|habits?|out)\b)[a-z]/,
      notBefore: B("what'?s", "whats", "clean", "healthy", "emotional", "stress", "binge", "mindful", "stop", "start"),
    }],
    ["to drink (especially alcohol)", { drinking: "imbibing" }, {
      notBefore: B("clean", "safe", "of", "the", "legal", "underage", "binge"),
      notAfter: A("water", "fountains?", "games?", "problem", "age", "buddy", "buddies", "habits?", "straws?", "glass"),
    }],
    ["to try hard to do something", { tried: "endeavored", trying: "endeavoring" }, {
      onlyAfter: A("to"), // "endeavor to do", never "endeavored it"
    }],
    ["to begin", { begin: "commence", began: "commenced" }],
    ["to come to an end; to stop", { stopped: "ceased" }, {
      // "stopped working" / "it stopped." — not "stopped by" or "stopped him"
      onlyAfter: [/^\s+[a-z]+ing\b/, END],
    }],
    ["to obtain; to acquire", { buy: "procure", bought: "procured" }, {
      notBefore: B("a", "good", "great", "the", "strong", "impulse", "best"),
      notAfter: A("it", "that", "this", "into", "in", "time", "the story", "the dip", "the hype", "now", "button",
        "your story", "his story", "her story", "their story"),
    }],
    ["to destroy completely",
      { destroy: "obliterate", destroys: "obliterates", destroyed: "obliterated", destroying: "obliterating" }],
    ["to irritate", { annoy: "vex", annoys: "vexes", annoyed: "vexed" }],
    ["to waste recklessly", { wasted: "squandered", wasting: "squandering" }, {
      // skip "I'm wasted" (drunk) and "was wasted"
      notBefore: B("i'?m", "im", "i am", "so", "was", "got", "get", "getting", "is", "are", "were", "be",
        "been", "completely", "totally"),
      notAfter: A("away", "youth"),
    }],
    ["to praise highly", { praised: "extolled", praising: "extolling" }],
    ["to make something seem less important",
      { downplay: "trivialize", downplays: "trivializes", downplayed: "trivialized", downplaying: "trivializing" }],

    // ---------- nouns ----------
    ["a stupid or careless mistake", { mistake: "blunder", mistakes: "blunders" }, {
      // a blunder is a stupid mistake, so not "an honest mistake" or "a small mistake"
      notBefore: B("no", "honest", "innocent", "common", "small", "little", "tiny", "minor", "typing",
        "spelling", "easy", "understandable", "simple", "my"),
    }],
    ["an idea or belief", { idea: "notion", ideas: "notions" }, {
      onlyAfter: A("that", "of"), // "the idea that..." — not "no idea" or "good idea"
    }],
    ["a complete failure", { fiasco: "debacle" }],
    ["wild chaos and uproar", { chaos: "pandemonium" }, { notAfter: A("engineering", "theory", "monkey") }],
    ["anger", { anger: "ire" }, { notAfter: A("management", "issues") }],
    ["great happiness", { joy: "elation" }, { notBefore: B("pride and", "bundle of", "kill") }],
    ["an opponent", { enemy: "adversary", enemies: "adversaries" }],
    ["a harsh mix of sounds", { noise: "cacophony" }, {
      notBefore: B("white", "pink", "brown", "signal", "signal to"),
      notAfter: A("cancell?ing", "reduction", "complaints?", "floor", "gate", "machine", "music", "rock",
        "levels?", "ordinance"),
    }],
    ["nonsense", { nonsense: "balderdash" }],
    ["extreme greed for wealth", { greed: "avarice" }],
    ["a large, packed crowd", { crowd: "throng" }, {
      notAfter: A("favou?rites?", "pleasers?", "control", "work", "source[ds]?", "sourcing", "funding",
        "funded", "surfing", "strike", "out"),
    }],
    ["enthusiastic followers", { fans: "devotees" }, {
      notBefore: B("ceiling", "cooling", "case", "pc", "box", "exhaust", "desk", "electric", "the ceiling"),
    }],
    ["a joke", { joke: "jest", jokes: "jests" }, {
      // skip "you're a joke", "this is a joke" (= absurd), "dad joke", "no joke"
      notBefore: /\b(?:is|are|was|were|you'?re|ur|such|what|total|complete|absolute|running|inside|bad|dad|no|a bad|sick)\s+(?:a\s+)?$/,
    }],
    ["listless boredom", { boredom: "ennui" }],
    ["deep, lasting sadness", { sadness: "melancholy" }],
    ["laziness", { laziness: "sloth" }],
    ["natural ability", { talent: "aptitude" }, {
      // "talent" also means talented people ("young talent", "the talent")
      onlyBefore: B("natural", "real", "raw", "a", "his", "her", "their", "your", "my", "our", "no", "any",
        "pure", "incredible", "rare", "innate"),
      onlyAfter: A("for"),
      notAfter: A("shows?", "agency", "acquisition", "pool", "scouts?", "management", "manager"),
    }],
    ["a sudden disaster", { disaster: "calamity", disasters: "calamities" }, {
      notAfter: A("recovery", "relief", "movie", "artist", "class", "girl", "management", "zone", "response"),
    }],
    ["an obsessive interest", { obsession: "fixation" }],
    ["a person who is new to something", { beginner: "neophyte", beginners: "neophytes", newbie: "neophyte" }, {
      notAfter: A("friendly", "luck", "level", "mode", "course", "class", "tier"),
    }],
    ["an expert", { expert: "maven", experts: "mavens" }, {
      notAfter: A("advice", "opinions?", "level", "witness(?:es)?", "tips", "knowledge", "systems?", "guidance",
        "analysis", "reviews?", "panel", "mode", "tier", "help", "insights?", "team", "say", "agree", "warn",
        "estimate"),
    }],
    ["something hard to understand or explain", { mystery: "enigma" }, {
      notBefore: B("murder", "a murder", "the murder"),
      notAfter: A("box(?:es)?", "novels?", "books?", "meat", "man", "guest", "solved", "series", "shopper",
        "machine", "science", "gift", "flavou?r"),
    }],

    // ---------- adverbs ----------
    ["to a very great degree", { very: "exceedingly", extremely: "exceedingly" }, {
      // skip the adjective "the very first" and "thank you very much"
      notBefore: B("the", "this", "that", "its", "his", "her", "their", "your", "my", "our", "at the"),
      notAfter: A("much", "own", "many", "few", "little", "well", "first", "last", "same", "end", "best",
        "least", "next", "thing", "moment", "idea", "beginning", "top", "bottom"),
    }],
    ["frankly; openly", { honestly: "candidly" }, {
      notBefore: B("earned", "earn", "won", "win", "live", "living", "speak", "answer", "answered", "act", "acted"),
    }],
    ["clearly; without doubt", { obviously: "patently", clearly: "patently" }, {
      // patently only works before an adjective: "patently false"
      onlyAfter: A("false", "untrue", "absurd", "ridiculous", "wrong", "unfair", "offensive", "obvious",
        "insane", "fake", "dishonest", "illegal", "unconstitutional", "silly", "stupid", "racist", "unjust",
        "incorrect", "misleading", "true", "clear", "bad", "biased"),
    }],
    ["completely; totally", { completely: "utterly", totally: "utterly" }, {
      notAfter: [END, A("agree", "agreed", "forgot", "forget", "understand", "understandable", "fine", "normal",
        "free", "okay", "ok", "safe", "get", "got", "love", "worth", "recommend", "valid", "fair", "possible",
        "doable", "new", "right", "true", "correct", "different", "random", "legit", "real", "honest")],
    }],
  ];

  const map = {};
  for (const [def, forms, ctx] of ENTRIES) {
    const head = (ctx && ctx.head) || Object.values(forms)[0];
    for (const [easy, hard] of Object.entries(forms)) map[easy] = { hard, head, def, ctx };
  }
  window.VOCAB_MAP = map;
})();
