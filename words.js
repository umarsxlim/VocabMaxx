// VocabMaxx dictionary.
//
// THE RULE: the hard word must drop into the sentence with the same meaning and grammar.
//
// Leave a word out if it's commonly used with another meaning or as slang on X:
// "big fan", "that's insane" (= amazing), "crazy good", "happy birthday", "gross revenue",
// "funny smell". tests/words.test.js keeps a list of banned words.
//
// Entry formats:
//   [definition, { easy: "hard", ... }, guards?]      explicit forms
//   V(definition, "easy", "hard", guards?, extra?)    verb: adds -s/-ed/-ing forms when BOTH
//                                                     words are regular (see verbForms)
//   N(definition, "easy", "hard", guards?)            noun: adds the plural when both are regular
//
// Guards look at ~40 lowercase characters on each side of the word:
//   notBefore / notAfter    skip the swap if this matches
//   onlyBefore / onlyAfter  swap only if this matches (either one is enough)
//   head                    headword shown in the hover card (default: first hard form)
//   lowercase: true         never swap it capitalized, even starting a sentence (titles, names:
//                           "Patience" the song, "Curiosity" the Mars rover)
// B(...) = "previous word is one of", A(...) = "next word is one of"; items may be regex
// fragments, so A("fans?") matches "fan" and "fans".
// content.js also skips hyphenated compounds, names capitalized mid-sentence, and doubled words.
(() => {
  const B = (...w) => new RegExp("\\b(?:" + w.join("|") + ")\\s+$");
  const A = (...w) => new RegExp("^\\s+(?:" + w.join("|") + ")\\b");
  const END = /^\s*(?:[.,!?;:)"']|$)/; // nothing after the word but punctuation
  const PEOPLE = ["man", "men", "woman", "women", "person", "people", "guy", "guys", "kids?", "child", "children",
    "friends?", "family", "families", "parents?", "mom", "dad", "boss", "figures?", "folks"];

  // ---------- conservative inflection ----------
  // Irregular verbs: never generate forms for these (or anything ending in them).
  const IRREGULAR = new Set(("be have do go come see take give get make tell sell think seek buy bring catch " +
    "teach fight hold keep sleep feel leave mean meet read lead feed speak break steal choose freeze drive ride " +
    "rise write bite hide shake wake wear tear swear sing ring drink sink swim begin run win spin dig stick " +
    "strike hang lay pay say find bind grind wind fly know grow throw blow draw show lie lose shoot forget " +
    "beget set cut put hit hurt let shut split spread quit cast cost burst bet wed rid shed slit thrust weave " +
    "cling fling sling sting swing wring spring shrink stink slay tread forsake beseech forgive forbid undertake " +
    "overcome undergo foresee withstand understand mistake bear bid eat fall").split(" "));
  // Words ending consonant-vowel-consonant whose final consonant doubles (preferred, occurred).
  const DOUBLES = new Set("prefer refer defer confer infer deter transfer aver inter occur recur incur concur".split(" "));

  function verbForms(w) {
    if (IRREGULAR.has(w)) return null;
    if (/c$/.test(w)) return null;                                   // panic -> panicked
    if (/[^aeiou][aeiou][^aeiouwxy]$/.test(w)) {                      // CVC ending: doubling unclear
      if (DOUBLES.has(w) || !/(?:en|on|er)$/.test(w) || w.length < 5) return null; // allow wander, strengthen
    }
    if (/e$/.test(w)) {
      if (/(?:ee|ye|oe|ie)$/.test(w)) return null;
      return { s: w + "s", ed: w + "d", ing: w.slice(0, -1) + "ing" };
    }
    if (/[^aeiou]y$/.test(w)) return { s: w.slice(0, -1) + "ies", ed: w.slice(0, -1) + "ied", ing: w + "ing" };
    if (/(?:s|x|z|ch|sh)$/.test(w)) return { s: w + "es", ed: w + "ed", ing: w + "ing" };
    return { s: w + "s", ed: w + "ed", ing: w + "ing" };
  }

  function pluralOf(w) {
    if (/(?:f|fe|o|us|is|um|on|man|child|person|ics|ness)$/.test(w)) return null;
    if (/(?:s|x|z|ch|sh)$/.test(w)) return w + "es";
    if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + "ies";
    return w + "s";
  }

  // V: verb entry. extra = explicit extra/override forms; opts.no = forms to leave out, e.g. ["s"]
  // when "boosts" is mostly a noun.
  function V(def, easy, hard, ctx, extra, opts) {
    const forms = { [easy]: hard };
    const e = verbForms(easy), h = verbForms(hard);
    if (e && h) for (const k of ["s", "ed", "ing"]) if (!(opts && opts.no && opts.no.includes(k))) forms[e[k]] = h[k];
    return [def, Object.assign(forms, extra || {}), ctx];
  }

  function N(def, easy, hard, ctx) {
    const forms = { [easy]: hard };
    const e = pluralOf(easy), h = pluralOf(hard);
    if (e && h) forms[e] = h;
    return [def, forms, ctx];
  }

  const ENTRIES = [
    // =================== adjectives ===================
    ["extremely angry", { angry: "irate" }, { notAfter: A("birds?") }],
    ["furiously angry", { furious: "livid" }],
    ["extremely small", { tiny: "minuscule" }],
    ["extremely large; enormous", { gigantic: "gargantuan" }],
    ["remarkably great in size or amount", { enormous: "prodigious" }, {
      notAfter: A("houses?", "buildings?", "rooms?", "dogs?", "cats?", "trees?"),
    }],
    ["shrewd; quick to understand", { smart: "astute" }, {
      notBefore: B("street", "book"),
      notAfter: A("phones?", "homes?", "watch(?:es)?", "tvs?", "contracts?", "cards?", "glasses", "rings?",
        "city", "cities", "speakers?", "devices?", "grid", "money", "ass", "pointers?", "tags?", "plugs?", "lights?"),
    }],
    ["clever and inventive", { clever: "ingenious" }, { notAfter: A("girl", "boy") }],
    ["wise; showing good judgment", { wise: "sagacious" }, { notAfter: A("up", "guy", "guys", "cracks?") }],
    ["foolish; lacking sense", { foolish: "asinine" }],
    ["childish; immature", { childish: "puerile", immature: "puerile" }],
    ["unwilling to work; lazy", { lazy: "indolent" }, {
      notAfter: A("load(?:ing|ed)?", "evaluation", "eye", "sunday", "saturday", "weekend", "morning",
        "afternoon", "evening", "day", "susan", "river", "boy", "initialization"),
    }],
    ["hardworking; diligent", { hardworking: "industrious" }],
    ["tired, especially after long effort", { tired: "weary" }],
    ["drained of energy", { exhausted: "enervated" }, {
      notAfter: A("all", "every", "the", "my", "our", "their", "his", "her", "options", "resources", "supplies"),
    }],
    ["sleepy; drowsy", { sleepy: "somnolent" }, { notAfter: A("hollow", "town", "village") }],
    ["extremely hungry", { hungry: "ravenous" }, {
      notBefore: B("little", "bit", "kinda", "kind of", "slightly", "sort of", "not", "not that", "not really"),
      notAfter: A("for"),
    }],
    ["wealthy", { wealthy: "affluent" }],
    ["very poor; penniless", { broke: "impecunious" }, {
      // only "I'm broke", never the verb "it broke"
      onlyBefore: B("i'?m", "im", "i am", "so", "we'?re", "you'?re", "they'?re", "he'?s", "she'?s", "was", "were",
        "been", "be", "being", "flat", "stay", "staying", "go", "going", "dead", "always"),
    }],
    ["not genuine; false", { fake: "spurious" }, {
      notBefore: B("to", "gonna", "can", "can'?t", "cannot", "will", "won'?t", "don'?t", "didn'?t", "did",
        "they", "you", "we", "i", "just", "why", "never"),
      notAfter: A("it", "that", "this", "them", "him", "her", "a", "an", "the", "their", "his", "your",
        "my", "our", "being", "smiles?", "tan", "nails", "lashes"),
    }],
    ["odd; unusual", { weird: "peculiar", strange: "peculiar" }, { notAfter: A("flex", "al") }],
    ["out of the ordinary; irregular", { unusual: "anomalous" }],
    ["dull and tiresome", { boring: "tedious", tiresome: "tedious" }, { notAfter: A("company", "machine", "bar") }],
    ["lacking flavor or interest", { bland: "insipid", dull: "insipid" }, {
      notAfter: A("pain", "ache", "knife", "knives", "blades?", "thud", "roar", "moment", "edge", "pencil", "colou?rs?"),
      notBefore: /\b(?:blades?|knife|knives|razors?|edges?|pencils?|scissors|axe|saw|pain|ache|light|sound|colou?rs?|paint|finish)\s+(?:is|are|was|were|got|gets|went|feels?)\s+(?:(?:so|too|very|really|kinda|pretty)\s+)?$/,
    }],
    ["irritating", { annoying: "vexing" }],
    ["baffling; hard to follow", { confusing: "perplexing" }, { notAfter: /^\s+\S+\s+(?:with|for)\b/ }],
    ["puzzled; confused", { puzzled: "perplexed" }],
    ["shockingly bad; outrageous", { outrageous: "egregious" }],
    ["shameless; bold in a rude way", { shameless: "brazen" }, { notAfter: A("plug") }],
    ["having a bad smell", { smelly: "malodorous", stinky: "malodorous" }],
    ["very dirty and unpleasant", { filthy: "squalid" }, {
      notAfter: A("rich", "jokes?", "minds?", "casuals?", "animals?", "frank"),
    }],
    ["rude and disrespectful", { rude: "impertinent" }, { notAfter: A("awakening", "boy", "boys", "girl") }],
    ["loud and harsh", { loud: "raucous" }, {
      notBefore: B("out", "it", "that", "this", "them", "aloud", "say", "said", "read", "think", "thinking"),
      notAfter: A("and clear", "and proud"),
    }],
    ["noisy and full of energy", { noisy: "boisterous", rowdy: "boisterous" }, {
      notAfter: A("data", "signals?", "labels?", "gradients?", "channels?", "images?", "inputs?"),
    }],
    ["requiring great effort", { difficult: "arduous" }, {
      notAfter: A("to", "customers?", "questions?", "conversations?", "decisions?", "choices?", "patients?",
        "pregnancy", "situations?", "concept", "problems?", "topics?", ...PEOPLE),
    }],
    ["extremely tiring", { exhausting: "grueling", tiring: "grueling" }],
    ["intensely painful", { painful: "excruciating" }],
    ["extremely bad", { terrible: "abysmal" }, {
      notBefore: B("feel", "feels", "felt", "feeling", "look", "looks", "looked", "looking", "sound", "sounds"),
      notAfter: A("lot", "lots", "lotta", "of", "things?", "news", "loss", "tragedy", "accident", "pain",
        "headache", "dream", "nightmare", "twos", "fate", "mistake", ...PEOPLE),
    }],
    ["shockingly bad", { horrible: "atrocious" }, {
      notBefore: B("feel", "feels", "felt", "feeling", "look", "looks", "looked", "looking", "sound", "sounds"),
      notAfter: A("news", "loss", "tragedy", "accident", "pain", "headache", "dream", "nightmare", ...PEOPLE),
    }],
    ["of crucial importance", { important: "pivotal" }, {
      notAfter: A("to", "that", "for", "thing", "things", "part", "info", "information", "message", "notice",
        "announcement", "update", "reminder", "questions?", "note", "people", "person", "news", "work"),
    }],
    ["pointless; producing no result", { pointless: "futile" }],
    ["without hope of success", { hopeless: "futile" }, { notAfter: A("romantics?", "case", "cases") }],
    ["unreasonably high (of a price)", { expensive: "exorbitant", overpriced: "exorbitant" }, {
      onlyAfter: A("prices?", "rents?", "fees?", "costs?", "rates?", "bills?", "tuition", "taxes", "tickets?",
        "subscriptions?", "premiums?", "fares?", "salaries", "salary", "markups?", "interest"),
    }],
    ["famous and respected", { famous: "renowned" }, { notAfter: A("last words") }],
    ["little known", { unknown: "obscure" }, {
      notBefore: B("the"),
      notAfter: A("errors?", "reasons?", "causes?", "variables?", "origin", "number", "caller", "location",
        "source", "type", "value", "territory", "quantity", "at"),
    }],
    ["full of danger", { dangerous: "perilous" }, {
      notAfter: A("dogs?", "criminals?", "weapons?", "drugs?", "game", "precedent", "levels?", "goods", "drivers?",
        "ideas?", "minds?", "combos?", "duo", "pair", "trio", "levels? of", ...PEOPLE),
    }],
    ["involving danger or risk", { risky: "hazardous" }],
    ["unsteady; likely to fail", { shaky: "precarious" }, {
      notAfter: A("hands?", "voice", "cam", "camera", "footage", "legs?", "knees?", "video"),
    }],
    ["liable to change suddenly", { unstable: "volatile" }, {
      notAfter: A("builds?", "versions?", "release", "branch", "api", "connection", "internet", "wifi", "channel"),
    }],
    ["calm and peaceful", { calm: "serene" }, { notBefore: B("the", "a", "keep"), notAfter: A("down", "before") }],
    ["quiet and peaceful", { peaceful: "tranquil" }, {
      // "peaceful" also means non-violent: "peaceful protest", "peaceful exploration of space"
      notAfter: A("protests?", "protesters?", "transition", "transfer", "resolution", "solution", "assembly", "means",
        "exploration", "uses?", "purposes", "coexistence", "relations", "demonstrations?", "nations?", "countries",
        "world", "settlement", "end", "transfer of power"),
    }],
    ["cautious; unwilling to take risks", { careful: "circumspect" }, {
      notAfter: A("what", "not", "to", "how", "where", "who"),
    }],
    ["careless; failing to take proper care", { careless: "negligent" }],
    ["reckless; boldly rash", { reckless: "foolhardy" }, { notAfter: A("driving", "endangerment", "abandon") }],
    ["refusing to change one's mind", { stubborn: "obstinate" }, {
      notAfter: A("stains?", "fat", "belly", "cough", "acne", "weeds?", "pounds", "pain"),
    }],
    ["excessively greedy", { greedy: "avaricious" }, {
      notAfter: A("algorithms?", "approach", "search", "decoding", "method", "sampling"),
    }],
    ["unwilling to spend money", { stingy: "parsimonious" }],
    ["spending money wastefully", { wasteful: "profligate" }],
    ["careful with money", { thrifty: "frugal" }],
    ["very generous with gifts or money", { generous: "munificent" }, {
      notAfter: A("portions?", "amounts?", "servings?", "helping", "sizes?", "estimate", "interpretation",
        "reading", "margins?", "spacing", "pour", "limits?", "free tier", "with time"),
    }],
    ["frank and open in speech", { honest: "candid" }, {
      onlyBefore: B("be", "being", "been", "just", "brutally", "totally", "completely"),
      onlyAfter: A("opinions?", "reviews?", "answers?", "feedback", "takes?", "questions?", "conversations?",
        "assessments?", "thoughts", "critique", "advice", "discussions?", "interview"),
    }],
    ["frank to the point of rudeness", { blunt: "brusque" }, {
      notAfter: A("force", "objects?", "knife", "knives", "trauma", "instruments?", "tip", "rotations?", "wraps?", "end"),
    }],
    ["speaking out loudly and forcefully", { outspoken: "vociferous" }],
    ["using too many words", { wordy: "verbose" }],
    ["very talkative", { talkative: "loquacious" }],
    ["anxious that something bad will happen", { nervous: "apprehensive", anxious: "apprehensive", worried: "apprehensive" }, {
      notAfter: A("to", "breakdown", "system", "wreck", "energy", "laugh", "pee", "attachment", "tick", "sick"),
    }],
    ["filled with fear", { scared: "petrified", frightened: "petrified", terrified: "petrified" }],
    ["timid; easily frightened", { fearful: "timorous" }],
    ["fearless; adventurous", { brave: "intrepid", fearless: "intrepid" }, {
      notBefore: B("the", "home of the"),
      notAfter: A("new world", "face"),
    }],
    ["daring and bold", { bold: "audacious" }, {
      notAfter: A("text", "font", "fonts", "typeface", "print", "letters", "formatting", "and beautiful", "type",
        "colou?rs?", "flavou?rs?", "lips?", "lipstick", "lines?", "patterns?", "prints?", "red", "blue", "black"),
    }],
    ["overconfident and brash", { cocky: "brash" }],
    ["shy; lacking self-confidence", { shy: "diffident" }, { notAfter: A("of", "away") }],
    ["deeply embarrassed", { embarrassed: "mortified" }],
    ["shocked and horrified", { shocked: "aghast" }, {
      // adjective use only: "I was shocked", "so shocked", "shocked by"; not "it shocked me"
      onlyBefore: B("i'?m", "im", "i am", "am", "is", "are", "was", "were", "be", "been", "being", "so", "very",
        "really", "truly", "absolutely", "honestly", "genuinely", "totally", "left", "feel", "felt", "looked", "looks",
        "still", "just", "not", "everyone", "we'?re", "they'?re", "you'?re", "he'?s", "she'?s"),
      notAfter: A("by", "me", "us", "him", "her", "them", "you", "the", "everyone", "people", "fans"),
    }],
    ["greatly surprised", { surprised: "astonished" }],
    ["greatly amazed", { amazed: "astounded" }],
    ["surprisingly unexpected", { surprising: "astonishing" }],
    ["confused and puzzled", { confused: "bewildered" }],
    ["sad and lonely", { lonely: "forlorn" }],
    ["very unhappy", { miserable: "wretched" }],
    ["dark and depressing", { gloomy: "dismal" }],
    ["dissatisfied and resentful", { unhappy: "disgruntled" }],
    ["unlucky", { unlucky: "hapless" }],
    ["cheerful and friendly", { cheerful: "jovial" }],
    ["full of life and energy", { lively: "vivacious", energetic: "vivacious" }, {
      notAfter: A("debates?", "discussions?", "conversations?", "markets?", "areas?", "neighbou?rhoods?", "city",
        "town", "streets?", "places?", "music", "scenes?", "songs?"),
    }],
    ["having unpredictable moods", { moody: "mercurial" }, { notAfter: A("lighting", "photos?", "vibes?") }],
    ["hot-tempered; easily angered", { grumpy: "irascible", cranky: "irascible" }, {
      notAfter: A("cat", "old man", "bear"),
    }],
    ["behaving as if superior to others", { arrogant: "supercilious", smug: "supercilious", snobby: "supercilious" }],
    ["excessively proud of oneself", { vain: "conceited" }, { notBefore: B("in", "all in") }],
    ["showy; meant to impress", { flashy: "ostentatious", showy: "ostentatious" }],
    ["domineering; bossy", { bossy: "overbearing" }],
    ["very fussy about details", { picky: "fastidious", fussy: "fastidious" }],
    ["clumsy; awkward", { clumsy: "maladroit" }],
    ["skillful; clever with hands or mind", { skilled: "adroit" }, {
      notAfter: A("trades?", "labou?r", "nursing", "immigration", "visas?", "workers?"),
    }],
    ["polite and respectful", { polite: "courteous" }],
    ["friendly and peaceful", { friendly: "amicable" }, {
      notBefore: B("user", "eco", "family", "budget", "kid", "pet", "dog", "beginner", "printer", "seo", "mobile",
        "wallet", "developer", "very", "super"),
      notAfter: A("fire", "reminder", "neighbou?rhood", "staff", "service", "interface", "ui"),
    }],
    ["full of resentment (of a dispute)", { bitter: "acrimonious" }, {
      onlyAfter: A("divorce", "feud", "dispute", "debate", "fight", "rivalry", "argument", "split", "breakup",
        "battle", "relationship", "exchange", "custody"),
    }],
    ["insensitive and cruel", { cruel: "callous", heartless: "callous" }],
    ["full of hatred; wishing harm", { hateful: "malevolent" }],
    ["mocking in a cynical way", { sarcastic: "sardonic" }],
    ["extremely funny", { hilarious: "uproarious" }],
    ["causing an unpleasant sense of unease", { creepy: "sinister" }],
    ["secretive; done sneakily", { sneaky: "surreptitious" }, {
      notAfter: A("good", "fast", "smart", "great", "underrated", "hard", "strong", ...PEOPLE),
    }],
    ["of questionable honesty", { suspicious: "dubious", sketchy: "dubious", shady: "dubious" }, {
      notBefore: B("i'?m", "im", "i am", "be", "got", "get", "getting", "became", "become"), // "I'm suspicious of"
      notAfter: A("trees?", "spots?", "of"),
    }],
    ["doubtful; hesitant", { doubtful: "dubious" }, { notAfter: A("that", "whether", "if", "it") }],
    ["hopeful; optimistic", { hopeful: "sanguine", optimistic: "sanguine" }, {
      notAfter: A("candidates?", "signs?", "news"),
    }],
    ["envious (of something someone has)", { jealous: "covetous" }, { onlyAfter: A("of") }],
    ["deeply in love with; infatuated", { obsessed: "enamored" }, { onlyAfter: A("with") }],
    ["easily deceived", { gullible: "credulous" }],
    ["innocent and trusting", { naive: "ingenuous" }, {
      notAfter: A("approach", "implementation", "solution", "bayes", "algorithm", "method", "way", "baseline", "version"),
    }],
    ["unaware; not noticing", { unaware: "oblivious" }],
    ["not harmful or offensive", { harmless: "innocuous" }],
    ["causing harm", { harmful: "deleterious" }],
    ["more than is needed", { unnecessary: "superfluous" }],
    ["uncalled for; unjustified", { needless: "gratuitous" }, { notAfter: A("to say") }],
    ["not fair or equal", { unfair: "inequitable" }],
    ["against the law", { illegal: "illicit" }, {
      notAfter: A("immigrants?", "immigration", "aliens?", "migrants?", "moves?", "formation", "instruction",
        "argument", "characters?", "state", "operation"),
    }],
    ["vague; not clearly defined", { vague: "nebulous", unclear: "nebulous" }, {
      notAfter: A("whether", "if", "what", "why", "how", "when", "who", "where", "to"),
    }],
    ["complex and hard to follow", { complicated: "convoluted" }],
    ["tricky; full of difficulty", { tricky: "thorny" }],
    ["powerful; strong in effect", { powerful: "potent" }, { notAfter: A(...PEOPLE) }],
    ["unstoppable; impossible to prevent", { unstoppable: "inexorable" }],
    ["never tiring", { tireless: "indefatigable" }],
    ["faithful and loyal", { loyal: "steadfast" }],
    ["thinking only of oneself", { selfish: "egocentric" }],
    ["very strict and exact", { strict: "stringent" }, { notAfter: A("parents?", "mom", "dad", "teachers?", "boss", "mode") }],
    ["sudden and unexpected", { sudden: "abrupt" }, { notBefore: B("of a", "all of a") }],
    ["delicious", { tasty: "delectable", delicious: "delectable" }],
    ["shiny; glossy", { shiny: "lustrous" }, { notAfter: A("objects?", "new", "pokemon") }],
    ["careless and sloppy", { sloppy: "slipshod" }, { notAfter: A("joes?", "seconds") }],
    ["perfectly clean", { spotless: "immaculate" }],
    ["perfect; without flaws", { flawless: "impeccable" }],
    ["extremely beautiful and delicate", { beautiful: "exquisite" }, { notAfter: A(...PEOPLE) }],
    ["mysterious; hard to interpret", { mysterious: "enigmatic" }],
    ["eager to know or learn", { curious: "inquisitive" }, {
      // "curious feature" means strange, so only "I'm curious" / "curious about"
      onlyBefore: B("i'?m", "im", "i am", "we'?re", "so", "just", "really", "always", "very", "stay", "be", "was",
        "were", "got", "get", "getting", "naturally"),
      onlyAfter: A("about", "to", "if", "whether", "what", "how", "why"),
    }],
    ["arousing curiosity", { interesting: "intriguing" }],
    ["thrilling", { exciting: "exhilarating" }, {
      notAfter: A("news", "announcements?", "updates?", "opportunit(?:y|ies)", "stuff", "things?"),
    }],
    ["ordinary; dull", { ordinary: "mundane" }, {
      notAfter: A("people", "citizens", "folks", "americans", "men", "women", "person", "guy", "shares",
        "least", "differential", "course"),
    }],
    ["very old", { ancient: "antediluvian" }, {
      notAfter: A("history", "greece", "rome", "egypt", "times", "civilizations?", "aliens", "ruins", "world",
        "texts?", "china", "india", "ones", "greeks", "romans", "egyptians"),
    }],
    ["outdated; old-fashioned", { outdated: "antiquated" }],
    ["unending; seemingly endless", { endless: "interminable" }, {
      notAfter: A("possibilities", "opportunities", "options", "love", "summer", "fun", "supply", "potential"),
    }],
    ["continuing without pause", { constant: "incessant" }, {
      // the noun "a constant" / "the constant is..." is guarded by what follows it
      notBefore: B("cosmological", "planck'?s", "gravitational", "is", "remains", "stays"),
      notAfter: [END, A("time", "factor", "velocity", "speed", "term", "values?", "rate", "variables?", "is",
        "of", "in", "for", "was", "and", "that")],
    }],
    ["very cold", { freezing: "frigid" }, { notAfter: A("cold", "point", "rain", "temperatures?", "fog") }],
    ["drunk", { drunk: "inebriated" }, { notBefore: B("have", "has", "had", "i'?ve", "we'?ve", "you'?ve", "they'?ve", "being") }],
    ["hostile and aggressive", { aggressive: "belligerent" }, {
      notAfter: A("marketing", "pricing", "timelines?", "schedule", "cancer", "growth", "targets?", "goals?",
        "optimization", "caching", "strategy", "investing", "treatment", "approach", "expansion", "tax", "play"),
    }],

    // =================== verbs ===================
    ["to hate intensely", { hates: "abhors", hated: "abhorred" }],
    ["to put right; to repair", { fix: "rectify", fixes: "rectifies", fixed: "rectified", fixing: "rectifying" }, {
      notBefore: [B("a", "the", "quick", "bug", "this", "that", "easy", "simple", "temporary", "hot", "my", "your",
        "our", "their", "his", "her", "its", "no", "any", "some", "these", "those", "minor", "small",
        "security", "daily", "in", "get", "need", "needs", "permanent"),
        // "the game is fixed" = rigged, not repaired
        /\b(?:games?|match(?:es)?|fights?|race|elections?|votes?|draw|lottery|system|refs?|league|it'?s all)\s+(?:is|was|were|are|got)\s+(?:(?:so|totally|clearly|100%|obviously)\s+)?$/],
      notAfter: A("for", "is", "was", "will", "income", "prices?", "rates?", "point", "term", "costs?", "menu",
        "gear", "schedule", "assets?", "to", "on", "up", "it is", "here", "ideas?", "views?", "opinions?",
        "beliefs?", "mindset", "gaze", "stare", "smile", "address", "abode", "amount", "number", "size"),
    }],
    ["to keep out of sight; to keep secret",
      { hide: "conceal", hides: "conceals", hid: "concealed", hidden: "concealed", hiding: "concealing" }, {
      notBefore: B("in", "into", "out of", "go into", "went into"),
      notAfter: A("gems?", "talents?", "figures", "layers?", "agenda", "and seek", "in plain sight", "behind", "from", "out", "away", "under",
        "in", "inside", "there", "here", "spot", "camera", "layer"),
    }],
    V("to pay no attention to", "ignore", "disregard"),
    ["to agree; to share an opinion", { agree: "concur", agrees: "concurs" }, { notAfter: A("to", "upon") }],
    ["to agree; to share an opinion", { agreed: "concurred" }, {
      head: "concur",
      onlyBefore: B("i", "we", "they", "he", "she", "you", "everyone", "both", "all", "have", "has", "had",
        "never", "finally", "also", "already", "who", "experts", "and"),
      notAfter: A("to", "upon"),
    }],
    V("to make clear; to explain", "explain", "elucidate", {
      notAfter: A("yourself", "himself", "herself", "themselves", "myself", "itself", "away", "that away", "it away"),
    }),
    V("to make clear", "clarify", "elucidate"),
    ["to grasp the meaning of", { understand: "comprehend", understands: "comprehends" }, {
      notBefore: B("i", "we", "totally", "completely", "fully", "can", "do", "i do"),
      notAfter: A("that", "you", "you'?re", "youre", "your", "ur", "the assignment"),
    }],
    V("to criticize harshly", "criticize", "castigate"),
    V("to criticize harshly", "criticise", "castigate"),
    ["to steal", { steal: "purloin", steals: "purloins", stole: "purloined", stolen: "purloined" }, {
      notBefore: B("a", "what a", "such a", "the", "total", "absolute"),
      notAfter: A("the show", "my heart", "your heart", "hearts?", "the spotlight", "a base", "bases?",
        "the scene", "a glance", "a kiss", "away", "from", "the ball", "my look", "the look", "this look",
        "moments?", "glances?", "kiss(?:es)?", "valor", "valour", "generation", "goods"),
    }],
    ["to beg earnestly", { beg: "implore", begged: "implored", begging: "imploring" }, {
      notAfter: A("to differ", "the question", "for", "off", "of"),
    }],
    V("to ridicule; to make fun of", "mock", "deride", {
      notAfter: A("drafts?", "exams?", "tests?", "interviews?", "ups?", "data", "objects?", "trials?",
        "elections?", "turtle", "tones?", "birds?", "servers?", "functions?", "neck"),
    }),
    ["to laugh gleefully", { laughed: "chortled", laughing: "chortling" }, {
      notBefore: B("no", "a", "the", "crying", "dying", "cry", "die", "im dying", "i'?m dying", "screaming"),
      notAfter: A("it off", "off", "stock", "matter", "my ass", "emoji", "gas"),
    }],
    ["to drink (especially alcohol)", { drinking: "imbibing" }, {
      notBefore: B("clean", "safe", "of", "the", "legal", "underage", "binge"),
      notAfter: A("water", "fountains?", "games?", "problem", "age", "buddy", "buddies", "habits?", "straws?", "glass"),
    }],
    ["to try hard to do something", { tried: "endeavored", trying: "endeavoring" }, { onlyAfter: A("to") }],
    ["to begin", { begin: "commence", began: "commenced" }],
    ["to come to an end; to stop", { stopped: "ceased" }, { onlyAfter: [/^\s+[a-z]+ing\b/, END] }],
    ["to obtain; to acquire", { buy: "procure", bought: "procured" }, {
      notBefore: B("a", "good", "great", "the", "strong", "impulse", "best"),
      notAfter: A("it", "that", "this", "into", "in", "time", "the story", "the dip", "the hype", "now", "button",
        "your story", "his story", "her story", "their story"),
    }],
    V("to destroy completely", "destroy", "obliterate", {
      notAfter: A("me", "us", "my", "him", "her", "them", "you", "it in", "the game", "the competition"),
    }),
    V("to irritate", "annoy", "vex", null, null, { no: ["ing"] }), // "annoying" is its own adjective entry
    V("to annoy; to irritate", "bother", "irk", {
      notBefore: B("don'?t", "didn'?t", "not", "won'?t", "never", "why", "even", "can'?t", "wouldn'?t", "no"),
      notAfter: A("to", "with", "trying"),
    }),
    V("to annoy greatly", "irritate", "exasperate", { notAfter: A("skin", "eyes", "throat", "the skin") }),
    V("to annoy greatly", "frustrate", "exasperate"),
    V("to confuse completely", "confuse", "bewilder", { notAfter: /^\s+\S+\s+(?:with|for)\b/ }, null, { no: ["ing", "ed"] }),
    ["to waste recklessly", { wasted: "squandered", wasting: "squandering" }, {
      notBefore: B("i'?m", "im", "i am", "so", "was", "got", "get", "getting", "is", "are", "were", "be",
        "been", "completely", "totally"),
      notAfter: A("away", "youth"),
    }],
    ["to praise highly", { praised: "extolled", praising: "extolling" }],
    V("to make something seem less important", "downplay", "trivialize"),
    ["to admit (often reluctantly)", { admit: "concede", admits: "concedes", admitted: "conceded", admitting: "conceding" }, {
      notAfter: A("to", "into", "me", "him", "her", "them", "you", "us", "students?", "patients?", "defeat"),
    }],
    V("to imagine; to picture", "imagine", "envisage", { notAfter: A("dragons") }),
    V("to predict the future", "predict", "prognosticate"),
    V("to reject bluntly", "reject", "rebuff", { notBefore: B("a", "the") }),
    V("to say again", "repeat", "reiterate", {
      notBefore: B("on", "a", "the"),
      notAfter: A("after", "attempts?", "offenders?", "offenses?", "failures?", "calls?", "use", "exposure",
        "customers?", "visits?", "mode", "itself", "the year", "the grade"),
    }, null, { no: ["s"] }),
    V("to support or strengthen", "boost", "bolster", {
      // the noun: "a boost", "a quick boost", "the speed boost"
      notBefore: [/\b(?:a|an|the|this|that|my|your|our|their|his|her|its|some)\s+(?:(?!(?:should|will|would|can|could|must|might|may|to|did|does|do|helps?|helped|really|also|just|will)\b)\w+\s+)?$/,
        B("big", "huge", "nice", "massive", "small", "speed", "xp", "energy")],
      notAfter: A("mode", "pads?", "button", "shots?", "jabs?"),
    }, null, { no: ["s"] }),
    V("to examine closely", "examine", "scrutinize"),
    V("to examine closely", "inspect", "scrutinize", { notAfter: A("element", "elements") }),
    V("to describe precisely", "describe", "delineate", {
      notAfter: A("yourself", "myself", "himself", "herself", "themselves", "as", "it as", "this as", "that as"),
    }),
    V("to reduce; to cut back", "reduce", "curtail", {
      notAfter: A("to", "prices?", "rates?", "fat", "sugar", "sodium", "motion", "fractions?"),
    }),
    ["to put off until later",
      { postpone: "defer", postpones: "defers", postponed: "deferred", postponing: "deferring" }],
    V("to scold angrily", "scold", "berate"),
    ["to pester persistently", { nag: "badger", nags: "badgers", nagged: "badgered", nagging: "badgering" }, {
      notAfter: A("feelings?", "pain", "doubts?", "questions?", "injury", "injuries", "suspicion", "cough", "issue"),
    }],
    ["to feel regret about", { regret: "rue", regrets: "rues", regretted: "rued", regretting: "ruing" }, {
      notBefore: B("no", "any", "my", "a", "with", "without", "deep", "biggest", "only", "one", "zero", "many", "of"),
    }],
    ["to compel; to force", { forced: "compelled", forcing: "compelling" }, {
      notAfter: A("smiles?", "laughs?", "labou?r", "perspective", "marriage", "entry", "air", "errors?", "march",
        "updates?", "push", "reboot", "restart", "induction", "ranking"),
      notBefore: B("air"),
    }],
    V("to devise; to invent", "invent", "devise"),
    ["to defeat completely", { defeated: "vanquished" }, {
      notBefore: B("feel", "feels", "felt", "feeling", "look", "looks", "looked", "self", "a", "his", "her", "their", "my"),
      notAfter: A("look", "looks", "expression", "face", "sigh", "tone", "posture", "attitude", "mindset"),
    }],
    V("to surrender; to give in", "surrender", "capitulate", {
      notBefore: B("unconditional", "the", "a", "total", "complete"),
    }),
    V("to exaggerate; to embellish", "exaggerate", "embellish"),
    V("to make stronger", "strengthen", "fortify"),
    V("to soothe; to relieve", "soothe", "assuage", {
      notAfter: A("music", "voice", "sounds?", "colou?rs?", "tea", "bath", "playlist"),
    }),
    ["to make less severe", { eased: "alleviated", easing: "alleviating" }, {
      notAfter: A("up", "off", "into", "back", "in", "out", "the way"),
      notBefore: B("quantitative", "monetary"),
    }],
    V("to take pleasure in", "enjoy", "relish", {
      notAfter: [END, A("yourself", "myself", "ourselves", "themselves", "himself", "herself", "yourselves")],
    }),
    V("to wander; to walk aimlessly", "wander", "meander"),
    V("to copy; to imitate", "imitate", "emulate"),
    V("to erase completely", "erase", "expunge"),
    V("to prevent in advance", "prevent", "forestall", { notAfter: /^\s+\S+(?:\s+\S+)?\s+from\b/ }),
    V("to suppose; to take for granted", "assume", "presume", {
      notAfter: A("the", "a", "an", "role", "responsibility", "control", "office", "position", "command", "power",
        "leadership", "duties", "names?", "identity", "form"),
    }),
    ["to forbid; to ban", { forbid: "proscribe", forbids: "proscribes", forbidden: "proscribed", banned: "proscribed" }, {
      notAfter: A("fruit", "city", "love", "words?", "zone", "west", "planet"),
      notBefore: B("got", "get", "getting", "was", "were", "been", "be", "i'?m", "im", "is", "are", "shadow"),
    }],
    ["to pardon; to free from blame",
      { forgive: "absolve", forgives: "absolves", forgave: "absolved", forgiven: "absolved" }, {
      notAfter: A("loans?", "debts?", "student"),
    }],
    ["to comfort", { comforted: "consoled", comforting: "consoling" }, {
      notAfter: A("food", "foods", "meal", "meals", "show", "shows", "movie", "movies", "drink"),
    }],
    ["to notice; to perceive", { noticed: "discerned" }],
    ["to attack violently", { attacked: "assailed", attacking: "assailing" }, {
      notAfter: A("team", "midfielder", "player", "players", "third", "half", "line", "position"),
    }],
    ["to cheat; to defraud", { scammed: "swindled", scamming: "swindling" }],
    ["to trick; to deceive", { fooled: "hoodwinked", fooling: "hoodwinking" }, { notAfter: A("around", "about") }],

    // =================== nouns ===================
    ["a stupid or careless mistake", { mistake: "blunder", mistakes: "blunders" }, {
      notBefore: B("no", "honest", "innocent", "common", "small", "little", "tiny", "minor", "typing",
        "spelling", "easy", "understandable", "simple", "my"),
    }],
    ["an idea or belief", { idea: "notion", ideas: "notions" }, { onlyAfter: A("that", "of") }],
    ["a complete failure", { fiasco: "debacle" }],
    ["wild chaos and uproar", { chaos: "pandemonium" }, { notAfter: A("engineering", "theory", "monkey") }],
    ["a public outcry; uproar", { uproar: "furor" }],
    ["anger", { anger: "ire" }, { notAfter: A("management", "issues") }],
    ["anger at something unfair", { outrage: "indignation" }, {
      notBefore: B("an", "is an", "what an", "absolute", "total", "complete"),
      notAfter: A("farming", "bait", "machine", "culture"),
    }],
    ["angry at something unfair", { outraged: "indignant" }],
    ["great happiness", { joy: "elation" }, { notBefore: B("pride and", "bundle of", "kill") }],
    ["an opponent", { enemy: "adversary", enemies: "adversaries", opponent: "adversary", opponents: "adversaries" }],
    ["a harsh mix of sounds", { noise: "cacophony" }, {
      notBefore: B("white", "pink", "brown", "signal", "signal to", "make some"),
      notAfter: A("cancell?ing", "reduction", "complaints?", "floor", "gate", "machine", "music", "rock",
        "levels?", "ordinance", "filter", "suppression"),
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
    ["listless boredom", { boredom: "ennui" }],
    ["deep, lasting sadness", { sadness: "melancholy" }],
    ["laziness", { laziness: "sloth" }],
    ["natural ability", { talent: "aptitude" }, {
      onlyBefore: B("natural", "real", "raw", "a", "his", "her", "their", "your", "my", "our", "no", "any",
        "pure", "incredible", "rare", "innate"),
      onlyAfter: A("for"),
      notAfter: A("shows?", "agency", "acquisition", "pool", "scouts?", "management", "manager"),
    }],
    N("a sudden disaster", "disaster", "calamity", {
      notAfter: A("recovery", "relief", "movie", "artist", "class", "girl", "management", "zone", "response"),
    }),
    ["an obsessive interest", { obsession: "fixation" }],
    ["a person who is new to something", { beginner: "neophyte", beginners: "neophytes", newbie: "neophyte", newbies: "neophytes" }, {
      notAfter: A("friendly", "luck", "level", "mode", "course", "class", "tier"),
    }],
    ["an expert", { expert: "maven", experts: "mavens" }, {
      notAfter: A("advice", "opinions?", "level", "witness(?:es)?", "tips", "knowledge", "systems?", "guidance",
        "analysis", "reviews?", "panel", "mode", "tier", "help", "insights?", "team", "say", "agree", "warn",
        "estimate", "take", "takes", "call", "eye", "hands", "players?", "difficulty", "commentary", "breakdown",
        "reaction", "testimony", "consensus", "status"),
    }],
    ["something hard to understand or explain", { mystery: "enigma" }, {
      notBefore: B("murder", "a murder", "the murder"),
      notAfter: A("box(?:es)?", "novels?", "books?", "meat", "man", "guest", "solved", "series", "shopper",
        "machine", "science", "gift", "flavou?r"),
    }],
    N("a person who tells lies", "liar", "prevaricator"),
    N("a dishonest person; a criminal", "crook", "miscreant"),
    N("a stupid person", "idiot", "imbecile", { notAfter: A("proof", "box", "check", "lights?") }),
    N("a difficult choice", "dilemma", "quandary"),
    ["serious danger", { danger: "peril" }, { notAfter: A("zone", "noodle", "signs?", "close", "money", "pay", "mouse") }],
    ["strong hostility", { hatred: "animosity", hostility: "animosity" }],
    ["kindness and goodwill", { kindness: "benevolence" }],
    ["great generosity", { generosity: "munificence" }],
    ["frankness; honesty", { honesty: "candor" }],
    ["courage in the face of adversity", { courage: "fortitude" }],
    ["great courage, especially in battle", { bravery: "valor" }],
    ["excessive pride", { arrogance: "hubris" }],
    ["stubbornness", { stubbornness: "obstinacy" }],
    ["physical or mental weariness", { tiredness: "lassitude" }],
    ["lack of strength", { weakness: "frailty" }, { notAfter: A("for") }],
    ["wealth; prosperity", { wealth: "affluence" }, {
      notAfter: A("inequality", "gap", "tax", "taxes", "management", "funds?", "managers?", "transfer", "of"),
    }],
    ["extreme poverty", { poverty: "penury" }, { notAfter: A("line", "rate", "rates", "level", "levels", "porn") }],
    ["severe criticism", { criticism: "censure" }, {
      notBefore: B("constructive", "literary", "valid", "fair", "some", "any", "art", "film"),
    }],
    N("a complaint about unfair treatment", "complaint", "grievance"),
    N("a false reason given as an excuse", "excuse", "pretext", {
      onlyBefore: B("an?", "no", "lame", "bad", "good", "poor", "perfect", "weak", "the", "his", "her", "their",
        "your", "my", "any", "sad", "convenient", "same"),
    }),
    N("severe difficulty or suffering", "hardship", "adversity"),
    ["an illness", { sickness: "malady", illness: "malady" }, {
      notBefore: B("morning", "motion", "car", "sea", "altitude", "mental", "chronic", "terminal"),
    }],
    ["a scarcity; a lack", { shortage: "dearth" }],
    ["a scarcity; a lack", { lack: "dearth" }, { onlyAfter: A("of") }],
    ["the very beginning; the start", { beginning: "inception" }, {
      notBefore: B("is", "are", "was", "were", "i'?m", "im", "we'?re", "they'?re", "it'?s", "its", "am", "be",
        "been", "just", "now", "slowly", "already", "finally"),
      notAfter: A("to", "with", "at", "of the end"),
    }],
    ["fame and acclaim", { fame: "renown" }, { notBefore: B("hall of", "walk of") }],
    ["public shame", { disgrace: "ignominy" }, {
      notBefore: B("a", "absolute", "total", "complete", "such a", "is a", "what a", "national", "an absolute", "utter"),
    }],
    ["loyalty; faithfulness", { loyalty: "fidelity" }, {
      notBefore: B("brand", "customer", "customers", "consumer"),
      notAfter: A("programs?", "points", "cards?", "rewards?"),
    }],
    ["betrayal; treachery", { betrayal: "perfidy" }],
    ["intense enthusiasm", { passion: "fervor" }, { notAfter: A("projects?", "fruit", "economy") }],
    ["great enthusiasm", { enthusiasm: "zeal" }],
    ["great suffering", { misery: "anguish" }, { notAfter: A("loves company") }],
    ["fear about what might happen", { anxiety: "trepidation" }, {
      notBefore: B("social", "my", "severe", "generalized", "separation", "performance", "health", "his", "her",
        "their", "chronic", "an", "clinical"),
      notAfter: A("disorders?", "attacks?", "meds", "medication"),
    }],
    N("a long, angry speech", "rant", "tirade", {
      notBefore: B("i", "you", "we", "they", "to", "gonna", "will", "can", "don'?t", "didn'?t", "just", "please"),
    }),
    N("a dishonest scheme", "scam", "swindle", { notAfter: A("calls?", "texts?", "emails?", "links?", "artists?", "sites?") }),
    ["deep wisdom", { wisdom: "sagacity" }, { notAfter: A("teeth", "tooth") }],
    ["foolishness", { stupidity: "folly", foolishness: "folly" }],
    ["great skill", { skill: "prowess" }, {
      notBefore: B("a", "one", "new", "this", "that", "every", "each", "soft", "hard", "key", "useful", "valuable",
        "important", "viable", "marketable", "life", "people", "underrated", "the", "any", "another", "core"),
      notAfter: A("issue", "tree", "trees", "points?", "sets?", "gaps?", "levels?", "based"),
    }],
    ["friendship and trust within a group", { friendship: "camaraderie" }, { notAfter: A("bracelets?") }],
    ["an agreement", { agreement: "accord" }, {
      notBefore: B("user", "license", "licence", "terms", "service", "purchase", "rental", "lease", "loan", "trade",
        "non-disclosure", "nda", "subscriber", "subscription", "end user", "partnership"),
    }],

    // =================== adverbs ===================
    ["to a very great degree", { very: "exceedingly", extremely: "exceedingly" }, {
      notBefore: B("the", "this", "that", "its", "his", "her", "their", "your", "my", "our", "at the"),
      notAfter: A("much", "own", "many", "few", "little", "well", "first", "last", "same", "end", "best",
        "least", "next", "thing", "moment", "idea", "beginning", "top", "bottom"),
    }],
    ["frankly; openly", { honestly: "candidly" }, {
      notBefore: B("earned", "earn", "won", "win", "live", "living", "speak", "answer", "answered", "act", "acted"),
    }],
    ["clearly; without doubt", { obviously: "patently", clearly: "patently" }, {
      onlyAfter: A("false", "untrue", "absurd", "ridiculous", "wrong", "unfair", "offensive", "obvious",
        "fake", "dishonest", "illegal", "unconstitutional", "racist", "unjust", "incorrect", "misleading", "true",
        "clear", "biased"),
    }],
    ["completely; totally", { completely: "utterly", totally: "utterly" }, {
      notAfter: [END, A("agree", "agreed", "forgot", "forget", "understand", "understandable", "fine", "normal",
        "free", "okay", "ok", "safe", "get", "got", "love", "worth", "recommend", "valid", "fair", "possible",
        "doable", "new", "right", "true", "correct", "different", "random", "legit", "real", "honest")],
    }],
    ["without stopping", { constantly: "incessantly" }],
    ["without end", { endlessly: "interminably" }],
    ["with great care", { carefully: "meticulously" }, { notAfter: A("selected", "chosen") }],
    ["for the most part", { mostly: "predominantly", mainly: "predominantly" }],
    ["usually; as is customary", { usually: "customarily" }],
    ["rarely", { rarely: "seldom" }],
    ["barely; hardly", { barely: "scarcely", hardly: "scarcely" }, { notAfter: A("working", "legal") }],
    ["exactly", { exactly: "precisely" }],
    ["basically; in essence", { basically: "essentially" }],
    ["immediately", { immediately: "forthwith" }, {
      notAfter: A("after", "before", "following", "adjacent", "next", "preceding", "available", "obvious", "clear", "apparent"),
    }],
    ["to a profound degree", { deeply: "profoundly" }],
    ["unfortunately", { unfortunately: "regrettably" }],
    ["in a strange way", { strangely: "peculiarly", weirdly: "peculiarly" }],
    ["in a surprising way", { surprisingly: "astonishingly" }],
    ["almost; nearly", { nearly: "virtually" }, {
      // "nearly died" (but didn't) is not "virtually died"
      notAfter: [/^\s+\w+ed\b/, A("died", "dies", "dying", "fell", "lost", "got", "had", "cried", "threw up", "passed out",
        "broke", "hit", "ran", "drowned", "choked", "fainted", "killed", "missed", "won", "made it")],
    }],
    ["at present; now", { currently: "presently" }],
    ["forever; endlessly", { forever: "perpetually" }, {
      notBefore: B("takes", "took", "taking", "take", "wait", "waited", "waiting", "for", "lasts?", "last", "lasted", "like",
        "a", "an", "the", "my", "your", "our", "his", "her", "their", "its", // "a forever classic" is an adjective
        "is", "are", "was", "were", "be", "been", "being", "it'?s", "that'?s"), // "the debt is forever"
      notAfter: A("home", "homes", "21", "young", "chemicals?", "stamps?", "family", "war", "wars", "and always", "and ever"),
    }],
    ["perfectly; without fault", { perfectly: "impeccably" }, {
      notAfter: A("fine", "normal", "ok", "okay", "good", "reasonable", "happy", "clear", "capable", "valid", "legal",
        "possible", "safe", "healthy", "sane", "well", "content", "acceptable", "aware", "willing", "able"),
    }],
    ["mistakenly", { wrongly: "erroneously" }],
    ["by a small amount", { slightly: "marginally" }],
    ["apparently, but perhaps not really", { supposedly: "ostensibly" }],
    ["by accident", { accidentally: "inadvertently" }],
    ["calmly", { calmly: "serenely" }],
    ["carelessly", { carelessly: "negligently" }],
    ["without regard for danger", { recklessly: "heedlessly" }],
    ["generously", { generously: "munificently" }],
    ["without shame", { shamelessly: "brazenly" }],
    ["anxiously", { nervously: "apprehensively", anxiously: "apprehensively" }],
    ["with great enthusiasm", { eagerly: "avidly" }],
    ["secretly", { secretly: "surreptitiously" }],
    ["angrily", { angrily: "irately" }],
    ["rudely", { rudely: "impertinently" }],
    ["politely", { politely: "courteously" }],
    ["stubbornly", { stubbornly: "obstinately" }],
    ["greedily", { greedily: "avariciously" }],
    ["lazily", { lazily: "indolently" }, { notAfter: A("loaded", "evaluated", "initialized", "computed", "load") }],
    ["boldly", { boldly: "audaciously" }, { notAfter: A("go") }],
    ["wisely", { wisely: "sagaciously" }],
    ["cleverly", { cleverly: "ingeniously" }],
    ["clumsily", { clumsily: "maladroitly" }],
    ["foolishly", { foolishly: "imprudently" }],

    // =================== added Dec 2026 ===================
    // adjectives
    ["expensive and luxurious", { fancy: "opulent" }, {
      onlyAfter: A("restaurants?", "hotels?", "dinners?", "cars?", "houses?", "apartments?", "parties", "party",
        "clothes", "outfits?", "watches", "watch", "suits?", "neighbou?rhoods?", "places?", "brunch", "weddings?"),
    }],
    ["lasting a very short time", { temporary: "ephemeral" }, {
      onlyAfter: A("happiness", "joy", "pain", "trends?", "feelings?", "relief", "fame", "beauty",
        "moments?", "high", "setback", "glory", "phase"),
    }],
    ["done in secret, often because it's illicit", { secret: "clandestine" }, {
      onlyAfter: A("meetings?", "deals?", "talks", "operations?", "missions?", "affairs?", "negotiations?",
        "recordings?", "payments?", "programs?", "programmes?", "relationship", "plans?"),
    }],
    ["causing great embarrassment", { embarrassing: "mortifying" }, {
      notAfter: A("amounts?", "number", "quantity", "sum", "lack", "riches", "levels?"), // = excessive
    }],
    ["too unpleasant to put up with", { unbearable: "insufferable" }, { notAfter: A("lightness") }],

    // verbs
    V("to claim in an argument", "argue", "contend", { onlyAfter: A("that") }),
    ["to worry restlessly", { worry: "fret" }, {
      // the verb only: "don't worry", "stop worry"... not the noun ("my worry", "worry dolls")
      onlyBefore: B("don'?t", "dont", "do not", "never", "not", "stop", "i", "we", "you", "they", "to", "i'?ll", "i'?d",
        "you'?ll", "we'?ll", "why", "shouldn'?t", "won'?t", "should", "will", "would", "gonna", "i'?m going to"),
      notAfter: A("dolls?", "stones?", "beads?", "lines?"),
      lowercase: true,
    }],
    ["to shout loudly", { yell: "bellow", yells: "bellows", yelled: "bellowed", yelling: "bellowing" }, {
      notAfter: A("out"),
    }],
    V("to deliberately avoid", "avoid", "eschew", {
      onlyAfter: A("sugar", "alcohol", "meat", "social media", "politics", "violence", "conflict", "drama",
        "labels", "jargon", "conventions?", "tradition", "luxury", "luxuries", "fame", "debt", "processed food"),
    }),
    V("to deny that something is true", "deny", "repudiate", {
      onlyAfter: A("the claims?", "the allegations?", "the rumou?rs?", "the reports?", "the accusations?", "claims",
        "allegations", "rumou?rs", "reports", "accusations", "any wrongdoing", "wrongdoing", "the charges?",
        "charges", "guilt", "any involvement", "involvement", "responsibility"),
    }),
    V("to pretend to feel or have", "pretend", "feign", {
      onlyAfter: A("interest", "ignorance", "surprise", "illness", "sleep", "innocence", "concern", "shock",
        "confusion", "indifference", "enthusiasm", "outrage", "sympathy", "injury", "injuries"),
    }),

    // nouns
    ["a state of total disorder", { mess: "shambles" }, {
      onlyBefore: B("a", "an absolute", "a total", "a complete", "an utter", "such a", "what a", "absolute", "total",
        "complete", "utter"),
      notBefore: B("hot"),
      notAfter: A("with", "up", "around", "about", "of", "hall", "halls", "kit"),
    }],
    ["a noisy, angry argument", { argument: "altercation", arguments: "altercations" }, {
      onlyBefore: B("heated", "huge", "massive", "big", "into an", "had an", "in an", "having an", "started an",
        "physical"),
    }],
    ["a hobby", { hobby: "avocation", hobbies: "avocations" }, {
      notAfter: A("shops?", "stores?", "lobby", "horses?", "farm", "kits?", "grade", "project", "projects"),
    }],
    ["a nickname", { nickname: "sobriquet", nicknames: "sobriquets" }],
    ["rudeness; lack of respect", { rudeness: "impertinence" }],
    ["patience; self-control when provoked", { patience: "forbearance" }, {
      notBefore: B("my", "your", "his", "her", "their", "our"), // "test my patience" -> keep the idiom
      notAfter: A("is a virtue"),
      lowercase: true,
    }],
    ["curiosity; eagerness to know", { curiosity: "inquisitiveness" }, {
      notBefore: B("out of", "of", "pique", "piqued", "piques", "piquing"), // "out of curiosity" is a set phrase
      notAfter: A("killed", "rover", "stream"),
      lowercase: true,
    }],
    ["confusion; being completely puzzled", { confusion: "bewilderment" }, {
      notAfter: A("matrix", "matrices"),
      notBefore: B("avoid", "avoids", "avoided", "avoiding", "cause", "causes", "caused", "causing", "create",
        "creates", "created", "add", "adds", "added", "sow", "sowed", "sowing", "any", "some", "no", "much", "of"),
    }],

    // adverbs
    ["in a loud, forceful way", { loudly: "vociferously" }, {
      onlyBefore: B("complain(?:ed|ing|s)?", "protest(?:ed|ing|s)?", "argu(?:e|ed|es|ing)", "object(?:ed|ing|s)?",
        "oppose[sd]?", "opposing", "demand(?:ed|ing|s)?", "criticiz(?:e|ed|es|ing)", "criticis(?:e|ed|es|ing)"),
    }],
    ["unfortunately; sadly", { sadly: "lamentably" }, {
      // only as "sadly, ..." / "sadly the ...", not "she smiled sadly"
      onlyAfter: [/^\s*,/, A("the", "this", "that", "it", "we", "they", "i", "you", "he", "she", "there", "not", "no",
        "our", "my", "most", "many", "nobody", "none", "nothing")],
      notBefore: B("smiled", "looked", "said", "sighed", "shook", "stared", "nodded", "sang", "laughed", "spoke",
        "whispered", "replied", "answered", "mistaken"),
    }],
    ["openly; not hidden", { openly: "overtly" }, {
      notAfter: A("gay", "lesbian", "bisexual", "trans", "queer", "about", "with"),
    }],
    ["bravely", { bravely: "valiantly" }, { lowercase: true }], // "Bravely Default" (game)
  ];

  const map = {};
  for (const [def, forms, ctx] of ENTRIES) {
    const head = (ctx && ctx.head) || Object.values(forms)[0];
    for (const [easy, hard] of Object.entries(forms)) map[easy] = { hard, head, def, ctx };
  }
  window.VOCAB_ENTRIES = ENTRIES; // for tests/words.test.js
  window.VOCAB_MAP = map;
})();
