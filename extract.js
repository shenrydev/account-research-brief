// The no-key mode. Pulls out of pasted text only what fixed rules can find:
// sentences that hold a signal word, people next to a job title, numbers
// with a unit, and dates. Pure text in, pure data out: no DOM and no network.
//
// It never writes a sentence of its own. Everything it returns is a piece of
// the pasted text, copied as it stands, with the source it came from. It
// does not understand what it reads, so it misses anything worded in a way
// the rules below do not expect, and it can match a word used in another sense.
(function (root) {
  "use strict";

  var LIMITS = {
    // The most accounts in one batch.
    accounts: 5,
    // The most source boxes, and the longest text one box may hold.
    sources: 6,
    sourceChars: 20000,
    sourceName: 60,
    account: 80,
    // The signal word list: groups, words in a group, letters in a word.
    categories: 12,
    terms: 24,
    term: 40,
    label: 30,
    // The most of each thing that is kept, and the longest quote.
    signals: 30,
    perCategory: 6,
    about: 4,
    people: 20,
    numbers: 24,
    dates: 24,
    quote: 240,
    title: 80,
    sentences: 3000,
  };

  // The signal words the page starts with. They are examples to edit, not a
  // standard. A word matches at the start of a word, so "launch" also finds
  // "launched" and "launches".
  var DEFAULT_CATEGORIES = [
    { label: "Hiring", terms: ["hiring", "hire", "recruit", "job opening", "open role", "headcount", "new role"] },
    { label: "Funding", terms: ["funding", "raised", "series a", "series b", "series c", "seed round", "investment", "investor", "acquired", "acquisition"] },
    { label: "Launch", terms: ["launch", "released", "rollout", "rolled out", "introduc", "announc", "new product"] },
    { label: "Expansion", terms: ["expand", "expansion", "new office", "new market", "new region", "new warehouse", "opened", "opening"] },
    { label: "Migration", terms: ["migrat", "replac", "switch", "moving off", "moving to", "consolidat", "legacy", "upgrad"] },
    { label: "Tools", terms: ["crm", "erp", "spreadsheet", "software", "platform", "integration", "tech stack", "data warehouse"] },
    { label: "Leadership", terms: ["appointed", "promoted", "joined as", "stepped down", "new ceo", "new cfo", "new coo"] },
    { label: "Pain", terms: ["manual", "delay", "struggl", "problem", "complain", "churn", "backlog", "error"] },
    { label: "Contract", terms: ["renewal", "contract", "rfp", "tender", "procurement", "vendor review"] },
  ];

  // Phrases that often sit in a sentence saying what a company is or does.
  // Fixed, not editable. A sentence that holds one is quoted, not summarized.
  var ABOUT_PHRASES = [
    " is a ", " is an ", " is the ", " makes ", " provides ", " builds ", " sells ", " offers ", " operates ", " delivers ", " helps ",
    "we are ", "we make ", "we help ", "we provide ", "we build ", "we deliver ", "we sell ", "founded in ", "headquartered ", "based in ",
  ];
  var ABOUT_LINE = /^\s*(industry|description|about|segment|sector|what they do)\s*[:=]\s*\S/i;

  var ABBREVIATIONS = ["mr", "mrs", "ms", "dr", "inc", "ltd", "co", "corp", "vs", "etc", "st", "no", "jr", "sr", "e.g", "i.e", "approx", "est"];

  // How far back from a full stop the abbreviation test reads.
  var LOOK_BACK = 48;

  function own(object, name) {
    return Object.prototype.hasOwnProperty.call(object, name);
  }

  function isPlain(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  // One line of text: control characters and invisible direction marks
  // become spaces, runs of space collapse, and the ends are trimmed.
  function tidy(value) {
    return String(value === null || value === undefined ? "" : value)
      .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  // Pasted text with its line breaks kept: other control characters and
  // invisible marks become spaces, and the text is cut at the cap.
  function cleanSourceText(value) {
    var text = String(value === null || value === undefined ? "" : value)
      .replace(/\r\n?/g, "\n")
      .replace(/[\u2028\u2029\u0085]/g, "\n")
      .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ");
    if (text.length > LIMITS.sourceChars) {
      text = text.slice(0, LIMITS.sourceChars);
      var last = text.charCodeAt(text.length - 1);
      if (last >= 0xd800 && last <= 0xdbff) text = text.slice(0, -1);
    }
    return text;
  }

  // The days in a month of a year, with leap years.
  function daysInMonth(year, month) {
    if (month === 2) return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 29 : 28;
    return [4, 6, 9, 11].indexOf(month) !== -1 ? 30 : 31;
  }

  // True when the three numbers are a day that exists, from 1900 to 2100.
  function validDay(year, month, day) {
    return year >= 1900 && year <= 2100 && month >= 1 && month <= 12 && day >= 1 && day <= daysInMonth(year, month);
  }

  // The date of a source: a day that exists, written as 2026-03-03, or
  // nothing. Anything else typed or loaded into the date field is dropped.
  function cleanDay(value) {
    if (typeof value !== "string") return "";
    var parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (parts === null) return "";
    return validDay(Number(parts[1]), Number(parts[2]), Number(parts[3])) ? value : "";
  }

  // The sources as the rest of the code uses them: a list of
  // { name, text, date }, at most six, each name one tidy line, each text
  // under the cap and each date a real day or nothing.
  // A source with no text keeps its place, so positions match the page.
  function cleanSources(list) {
    var out = [];
    if (!Array.isArray(list)) return out;
    for (var i = 0; i < list.length && out.length < LIMITS.sources; i++) {
      var item = isPlain(list[i]) ? list[i] : {};
      var name = tidy(own(item, "name") ? item.name : "").slice(0, LIMITS.sourceName);
      out.push({
        name: name === "" ? "Source " + (out.length + 1) : name,
        text: cleanSourceText(own(item, "text") ? item.text : ""),
        date: cleanDay(own(item, "date") ? item.date : ""),
      });
    }
    return out;
  }

  // ---- The signal word list ---------------------------------------------

  function cleanTerm(value) {
    if (typeof value !== "string") return null;
    var text = value.replace(/\s+/g, " ").trim().toLowerCase();
    if (text.length < 2 || text.length > LIMITS.term) return null;
    // Letters, digits and a few marks. Nothing that could be a pattern.
    return /^[\p{L}\p{N}][\p{L}\p{N} &+.'\/-]*$/u.test(text) ? text : null;
  }

  function cleanLabel(value) {
    if (typeof value !== "string") return null;
    var text = value.replace(/\s+/g, " ").trim();
    if (text.length < 1 || text.length > LIMITS.label) return null;
    return /^[\p{L}\p{N}][\p{L}\p{N} &+.'\/-]*$/u.test(text) ? text : null;
  }

  // Checks a list of { label, terms }. Returns a clean copy, or null if any
  // part of it is off. Used for a typed list and for a profile file alike.
  function normalizeCategories(list) {
    if (!Array.isArray(list) || list.length === 0 || list.length > LIMITS.categories) return null;
    var out = [];
    var seen = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!isPlain(item) || !own(item, "label") || !own(item, "terms")) return null;
      var label = cleanLabel(item.label);
      if (label === null || seen.indexOf(label.toLowerCase()) !== -1) return null;
      if (!Array.isArray(item.terms) || item.terms.length === 0 || item.terms.length > LIMITS.terms) return null;
      var terms = [];
      for (var j = 0; j < item.terms.length; j++) {
        var term = cleanTerm(item.terms[j]);
        if (term === null) return null;
        if (terms.indexOf(term) === -1) terms.push(term);
      }
      seen.push(label.toLowerCase());
      out.push({ label: label, terms: terms });
    }
    return out;
  }

  function defaultCategories() {
    return normalizeCategories(DEFAULT_CATEGORIES);
  }

  // The list as text to edit: one group on a line, "Label: word, word".
  function categoriesText(categories) {
    return categories
      .map(function (category) {
        return category.label + ": " + category.terms.join(", ");
      })
      .join("\n");
  }

  // Reads the text back. Returns { ok, categories } or { ok: false, message }.
  function parseCategories(text) {
    if (typeof text !== "string") return { ok: false, message: "The signal word list could not be read." };
    var lines = text.split(/\r?\n/).filter(function (line) {
      return line.trim() !== "";
    });
    if (lines.length === 0) return { ok: false, message: "The signal word list is empty. Add a line such as \"Hiring: hiring, recruit\", or reset it." };
    if (lines.length > LIMITS.categories) return { ok: false, message: "The signal word list holds at most " + LIMITS.categories + " groups." };
    var list = [];
    for (var i = 0; i < lines.length; i++) {
      var at = lines[i].indexOf(":");
      if (at === -1) return { ok: false, message: "Line " + (i + 1) + " of the signal word list needs a group name, a colon, then words with commas between them." };
      var terms = lines[i]
        .slice(at + 1)
        .split(",")
        .map(function (term) {
          return term.trim();
        })
        .filter(function (term) {
          return term !== "";
        });
      list.push({ label: lines[i].slice(0, at), terms: terms });
    }
    var categories = normalizeCategories(list);
    if (categories === null)
      return {
        ok: false,
        message:
          "The signal word list has a part that is not accepted. Each group needs its own name and 1 to " +
          LIMITS.terms +
          " words, each word 2 to " +
          LIMITS.term +
          " characters of letters, digits and spaces.",
      };
    return { ok: true, categories: categories };
  }

  // ---- Sentences --------------------------------------------------------

  // Splits text into sentences. Each one is a piece of the text as it
  // stands, trimmed, so it can be shown as a quote.
  function splitSentences(text) {
    var out = [];
    var lines = String(text).split("\n");
    for (var l = 0; l < lines.length && out.length < LIMITS.sentences; l++) {
      var line = lines[l];
      var start = 0;
      var finder = /[.!?]+["')\]]*\s+(?=["'(\[]?[\p{Lu}\p{N}])/gu;
      var match;
      while ((match = finder.exec(line)) !== null) {
        // Only the last word matters, so only the end of the text is looked
        // at. The slice is far longer than any abbreviation, so a longer run
        // of letters can never be mistaken for one. Without the cap, a line
        // of 20,000 characters where no sentence ends is read again from its
        // start at every full stop.
        var before = line.slice(Math.max(start, match.index - LOOK_BACK), match.index);
        var word = /([\p{L}.]+)$/u.exec(before);
        var last = word ? word[1].toLowerCase() : "";
        // "Inc. Acme" and "J. Smith" are not the end of a sentence.
        if (line.charAt(match.index) === "." && (ABBREVIATIONS.indexOf(last) !== -1 || /^\p{L}$/u.test(last))) continue;
        var piece = line.slice(start, match.index + match[0].length).trim();
        if (piece.length > 2) out.push(piece);
        start = match.index + match[0].length;
      }
      var rest = line.slice(start).trim();
      if (rest.length > 2) out.push(rest);
    }
    return out.slice(0, LIMITS.sentences);
  }

  // A quote no longer than the cap. A long sentence is cut to a span
  // around the place of interest, on word breaks, and stays a verbatim
  // piece of the sentence.
  function quoteAround(sentence, at) {
    if (sentence.length <= LIMITS.quote) return sentence;
    var from = Math.max(0, Math.min(at - 80, sentence.length - LIMITS.quote));
    if (from > 0) {
      var space = sentence.indexOf(" ", from);
      if (space !== -1 && space < from + 40) from = space + 1;
    }
    var piece = sentence.slice(from, from + LIMITS.quote);
    if (from + LIMITS.quote < sentence.length) {
      var lastSpace = piece.lastIndexOf(" ");
      if (lastSpace > LIMITS.quote - 40) piece = piece.slice(0, lastSpace);
    }
    return piece.trim();
  }

  function escapeForPattern(text) {
    return text.replace(/[.*+?^${}()|[\]\\\/-]/g, "\\$&");
  }

  // One pattern for a group of words. Each word must begin at the start of
  // a word in the text. The words are escaped, so none can act as a pattern.
  function termPattern(terms) {
    var parts = terms
      .slice()
      .sort(function (a, b) {
        return b.length - a.length;
      })
      .map(function (term) {
        return escapeForPattern(term).replace(/ /g, "\\s+");
      });
    return new RegExp("(?:^|[^\\p{L}\\p{N}])(" + parts.join("|") + ")", "iu");
  }

  // ---- Signals ----------------------------------------------------------

  function findSignals(prepared, categories) {
    var signals = [];
    var counts = categories.map(function () {
      return 0;
    });
    var patterns = categories.map(function (category) {
      return termPattern(category.terms);
    });
    categories.forEach(function (category, c) {
      prepared.forEach(function (source) {
        source.sentences.forEach(function (sentence) {
          var match = patterns[c].exec(sentence);
          if (match === null) return;
          counts[c]++;
          if (counts[c] > LIMITS.perCategory || signals.length >= LIMITS.signals) return;
          signals.push({
            category: category.label,
            term: match[1].toLowerCase().replace(/\s+/g, " "),
            quote: quoteAround(sentence, match.index),
            source: source.index,
            sourceName: source.name,
          });
        });
      });
    });
    return { signals: signals, counts: counts };
  }

  // ---- What the company does --------------------------------------------

  function findAbout(prepared) {
    var found = [];
    prepared.forEach(function (source) {
      source.sentences.forEach(function (sentence) {
        if (found.length >= LIMITS.about) return;
        var lower = " " + sentence.toLowerCase() + " ";
        var at = -1;
        if (ABOUT_LINE.test(sentence)) at = 0;
        else
          for (var i = 0; i < ABOUT_PHRASES.length && at === -1; i++) {
            var index = lower.indexOf(ABOUT_PHRASES[i]);
            if (index !== -1) at = Math.max(0, index - 1);
          }
        if (at === -1) return;
        found.push({ quote: quoteAround(sentence, at), source: source.index, sourceName: source.name });
      });
    });
    return found;
  }

  // ---- People with titles -----------------------------------------------

  var NAME_WORD = "\\p{Lu}(?:['\\u2019]\\p{Lu})?\\p{Ll}+(?:[-'\\u2019]\\p{Lu}?\\p{Ll}+)*";
  var FULL_NAME = NAME_WORD + "(?: \\p{Lu}\\.)?(?: " + NAME_WORD + "){1,2}";
  var SHORT_TITLES = "CEO|CFO|COO|CTO|CRO|CMO|CIO|CISO|Founder|Co-founder|Cofounder|President|Chairman|Chairwoman|Chair";
  var TITLE_WORD =
    /(^|[^\p{L}])(chief|ceo|cfo|coo|cto|cro|cmo|cio|ciso|vp|svp|evp|vice president|head of|director|manager|founder|co-founder|cofounder|president|owner|partner|lead|officer|controller|analyst|engineer|architect|administrator|coordinator|specialist|buyer|supervisor|planner|chair|chairman|chairwoman)(?![\p{L}])/iu;
  // Words that start a sentence or a title, and so are not a first name.
  var NOT_A_NAME = [
    "the", "our", "their", "this", "that", "these", "those", "new", "in", "on", "at", "by", "for", "with", "from", "since", "after", "before", "last", "next", "per",
    "chief", "vice", "senior", "head", "director", "series", "thanks", "hello", "dear", "contact", "primary", "champion", "when", "while", "also", "and", "but",
    "january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december",
    "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "said", "says", "meet", "met", "call", "spoke", "email", "emailed", "note", "notes",
  ];

  // Drops a leading word that is not a name. Returns the name or null.
  function cleanName(text) {
    var words = text.split(" ");
    while (words.length > 0 && NOT_A_NAME.indexOf(words[0].toLowerCase()) !== -1) words.shift();
    if (words.length < 2) return null;
    for (var i = 0; i < words.length; i++) if (NOT_A_NAME.indexOf(words[i].toLowerCase()) !== -1) return null;
    return words.join(" ");
  }

  // The words after a name, cut where a title would end. Returns the title
  // or null when the words do not hold a job title.
  function cleanTitle(text) {
    var title = text.replace(/^(?:(?:the|our|its|their|a|an|new)\s+)+/i, "");
    var stop = /[.;|)\n,]|\s(?:said|says|told|wrote|who|has|had|will|is|was|joined|leads|led|runs|at|from|since|in|on|to|and (?:the|a|she|he|they))\s/i.exec(title + " ");
    if (stop) title = title.slice(0, stop.index);
    title = title.trim();
    if (title.length < 2 || title.length > LIMITS.title) return null;
    return TITLE_WORD.test(title) ? title : null;
  }

  function findPeople(prepared) {
    var people = [];
    var seen = [];
    function add(name, title, sentence, at, source) {
      var clean = cleanName(name);
      if (clean === null || title === null || people.length >= LIMITS.people) return;
      var id = clean.toLowerCase();
      if (seen.indexOf(id) !== -1) return;
      seen.push(id);
      people.push({ name: clean, title: title, quote: quoteAround(sentence, at), source: source.index, sourceName: source.name });
    }
    prepared.forEach(function (source) {
      source.sentences.forEach(function (sentence) {
        // "Dana Whitlock, VP of Sales", "Dana Whitlock (CFO)", "Dana Whitlock joined as Head of Data".
        var after = new RegExp(
          "(" + FULL_NAME + ")(?:,\\s+|\\s+[-|]\\s+|\\s*\\(|:\\s+|\\s+(?:is|was named|was appointed|was promoted to|has joined as|joined as|joins as|as)\\s+)([^\\n]{2,120})",
          "gu"
        );
        var match;
        while ((match = after.exec(sentence)) !== null) {
          add(match[1], cleanTitle(match[2]), sentence, match.index, source);
          after.lastIndex = match.index + match[1].length;
        }
        // "CEO Dana Whitlock".
        var before = new RegExp("(?:^|[^\\p{L}])(" + SHORT_TITLES + ")\\s+(" + FULL_NAME + ")", "gu");
        while ((match = before.exec(sentence)) !== null) add(match[2], match[1], sentence, match.index, source);
      });
    });
    return people;
  }

  // ---- Numbers with units, and dates ------------------------------------

  var UNITS =
    "employees|people|staff|hires|roles|reps|sellers|seats|users|customers|clients|accounts|locations|sites|offices|stores|warehouses|depots|trucks|vehicles|drivers|" +
    "countries|states|cities|markets|regions|months|weeks|days|years|hours|orders|shipments|deliveries|routes|partners|suppliers|vendors";
  var NUMBER = "\\d[\\d,]*(?:\\.\\d+)?";
  var SCALE = "(?:k|m|mm|bn|b|million|billion|thousand)";
  var NUMBER_KINDS = [
    {
      kind: "money",
      pattern: new RegExp(
        "(?:[$\\u20ac\\u00a3]\\s?" + NUMBER + "(?:\\s?" + SCALE + "(?![\\p{L}]))?|(?<![\\p{L}])(?:USD|EUR|GBP)\\s?" + NUMBER + "(?:\\s?" + SCALE + "(?![\\p{L}]))?|(?<![\\p{L}\\p{N}.,])" +
          NUMBER + "(?:\\s" + SCALE + ")?\\s(?:dollars|euros|pounds)(?![\\p{L}]))",
        "giu"
      ),
    },
    { kind: "percent", pattern: new RegExp("(?<![\\p{L}\\p{N}.,])" + NUMBER + "\\s?(?:%|percent(?![\\p{L}])|percentage points?(?![\\p{L}]))", "giu") },
    { kind: "count", pattern: new RegExp("(?<![\\p{L}\\p{N}.,$\\u20ac\\u00a3])" + NUMBER + "\\+?(?:\\s[\\p{Ll}-]+){0,2}\\s(?:" + UNITS + ")(?![\\p{L}])", "giu") },
  ];

  var MONTH = "(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?";
  var YEAR = "(?:19|20)\\d{2}";
  var DATE = new RegExp(
    "(?<![\\p{L}\\p{N}])(?:" +
      MONTH + "\\s\\d{1,2}(?:st|nd|rd|th)?,?\\s" + YEAR +
      "|\\d{1,2}(?:st|nd|rd|th)?\\s" + MONTH + ",?\\s" + YEAR +
      "|" + MONTH + ",?\\s" + YEAR +
      "|" + YEAR + "-\\d{2}-\\d{2}" +
      "|Q[1-4]\\s(?:of\\s)?(?:FY\\s?)?" + YEAR +
      "|FY\\s?(?:" + YEAR + "|\\d{2})" +
      "|(?:in|by|since|during|until|before|after|early|mid|late|end of)\\s" + YEAR +
      // Two numbers and a year with the same mark between them, as 03/04/2026.
      // One that starts right after one of those marks is only read when
      // what stands before the mark is such a date itself. findDates checks
      // that in code, so a chain of any length costs one step for each date.
      "|\\d{1,2}([\\/.-])\\d{1,2}\\1" + YEAR +
      ")(?![\\p{L}\\p{N}])",
    "giu"
  );

  function findNumbers(prepared) {
    var found = [];
    prepared.forEach(function (source) {
      var seen = [];
      NUMBER_KINDS.forEach(function (entry) {
        entry.pattern.lastIndex = 0;
        var match;
        while ((match = entry.pattern.exec(source.text)) !== null) {
          var text = match[0].replace(/\s+/g, " ").trim();
          var id = text.toLowerCase();
          if (seen.indexOf(id) !== -1) continue;
          seen.push(id);
          found.push({ text: text, kind: entry.kind, at: match.index, source: source.index, sourceName: source.name });
        }
      });
    });
    // In the order they appear: by source, then by place in the text.
    found.sort(function (a, b) {
      return a.source - b.source || a.at - b.at;
    });
    return found.slice(0, LIMITS.numbers).map(function (item) {
      return { text: item.text, kind: item.kind, source: item.source, sourceName: item.sourceName };
    });
  }

  var MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  // The two ways to read a date such as 03/04/2026.
  var DATE_ORDERS = ["dmy", "mdy"];

  function cleanDateOrder(value) {
    return DATE_ORDERS.indexOf(value) !== -1 ? value : "";
  }

  function dayWords(year, month, day) {
    return day + " " + MONTH_NAMES[month - 1] + " " + year;
  }

  // Reads a date written as two numbers and a year, such as 03/04/2026.
  // `order` is "dmy" for day first, "mdy" for month first, or nothing when
  // the user has not chosen. Returns null when the text is not such a date
  // or is no day that exists, or:
  //   { state: "only", words }             one reading is a real day
  //   { state: "chosen", order, words }    both are, and the user chose
  //   { state: "ambiguous", words, other } both are, and nobody chose
  // It never picks between two real days by itself.
  function readNumericDate(text, order) {
    var parts = /^(\d{1,2})([\/.-])(\d{1,2})\2(\d{4})$/.exec(String(text));
    if (parts === null) return null;
    var first = Number(parts[1]);
    var second = Number(parts[3]);
    var year = Number(parts[4]);
    var dayFirst = validDay(year, second, first) ? dayWords(year, second, first) : null;
    var monthFirst = validDay(year, first, second) ? dayWords(year, first, second) : null;
    if (dayFirst === null && monthFirst === null) return null;
    if (dayFirst === null || monthFirst === null || dayFirst === monthFirst) return { state: "only", words: dayFirst === null ? monthFirst : dayFirst };
    var chosen = cleanDateOrder(order);
    if (chosen === "dmy") return { state: "chosen", order: chosen, words: dayFirst };
    if (chosen === "mdy") return { state: "chosen", order: chosen, words: monthFirst };
    return { state: "ambiguous", words: dayFirst, other: monthFirst };
  }

  // The date as the brief shows it: the text as found, then how it was read.
  function numericDateText(text, reading) {
    if (reading.state === "only") return text + ", which can only be " + reading.words;
    if (reading.state === "chosen") return text + ", read " + (reading.order === "dmy" ? "day" : "month") + " first as " + reading.words;
    return text + ", ambiguous: " + reading.words + " or " + reading.other;
  }

  function findDates(prepared, order) {
    var found = [];
    var ambiguous = 0;
    prepared.forEach(function (source) {
      var seen = [];
      // Where the last date written as two numbers and a year ended, when
      // it was one that may be read. -1 when there is none.
      var chain = -1;
      DATE.lastIndex = 0;
      var match;
      while ((match = DATE.exec(source.text)) !== null && found.length < LIMITS.dates) {
        var text = match[0].replace(/\s+/g, " ").trim();
        var numeric = /^\d{1,2}[\/.-]/.test(text);
        if (numeric) {
          // Right after a slash, a dot or a hyphen it is part of a longer
          // run of numbers, as in 1/2/3/2026, and is not read, unless that
          // mark joins it to a date that was read, as in the range
          // 03/04/2026-05/04/2026, however many dates are joined.
          var joined = match.index > 0 && /[\/.-]/.test(source.text[match.index - 1]);
          if (joined && chain !== match.index - 1) continue;
          chain = match.index + match[0].length;
        }
        var id = text.toLowerCase();
        if (seen.indexOf(id) !== -1) continue;
        seen.push(id);
        // A day written year first, 2026-03-03, must be a day that exists, like any other.
        if (/^\d{4}-\d{2}-\d{2}$/.test(text) && cleanDay(text) === "") continue;
        // The year-first form starts with four digits and is not read here.
        if (numeric) {
          var reading = readNumericDate(text, order);
          // Two numbers and a year that are no real day, such as 31/02/2026, are not a date.
          if (reading === null) continue;
          if (reading.state === "ambiguous") ambiguous++;
          text = numericDateText(text, reading);
        }
        found.push({ text: text, source: source.index, sourceName: source.name });
      }
    });
    return { dates: found, ambiguous: ambiguous };
  }

  // ---- Everything at once -----------------------------------------------

  // `sources` is a list of { name, text, date }. `categories` is a checked
  // signal word list, or nothing for the defaults. `options.dateOrder` says
  // how to read a date such as 03/04/2026: "dmy", "mdy" or nothing.
  // Returns what the rules found and how much text they read.
  function extract(sources, categories, options) {
    var order = cleanDateOrder(isPlain(options) && own(options, "dateOrder") ? options.dateOrder : "");
    var list = cleanSources(sources);
    var groups = normalizeCategories(categories) || defaultCategories();
    var prepared = [];
    var chars = 0;
    list.forEach(function (source, index) {
      if (source.text.trim() === "") return;
      chars += source.text.length;
      prepared.push({ index: index, name: source.name, date: source.date, text: source.text, sentences: splitSentences(source.text) });
    });
    var signalResult = findSignals(prepared, groups);
    var dateResult = findDates(prepared, order);
    return {
      sources: prepared.map(function (source) {
        return { index: source.index, name: source.name, chars: source.text.length, sentences: source.sentences.length, date: source.date };
      }),
      chars: chars,
      categories: groups.map(function (group, index) {
        return { label: group.label, matched: signalResult.counts[index] };
      }),
      about: findAbout(prepared),
      signals: signalResult.signals,
      people: findPeople(prepared),
      numbers: findNumbers(prepared),
      dates: dateResult.dates,
      ambiguousDates: dateResult.ambiguous,
      dateOrder: order,
    };
  }

  var api = {
    LIMITS: LIMITS,
    DEFAULT_CATEGORIES: DEFAULT_CATEGORIES,
    tidy: tidy,
    cleanSourceText: cleanSourceText,
    cleanSources: cleanSources,
    cleanDay: cleanDay,
    cleanDateOrder: cleanDateOrder,
    readNumericDate: readNumericDate,
    normalizeCategories: normalizeCategories,
    defaultCategories: defaultCategories,
    categoriesText: categoriesText,
    parseCategories: parseCategories,
    splitSentences: splitSentences,
    quoteAround: quoteAround,
    extract: extract,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AccountBriefExtract = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
