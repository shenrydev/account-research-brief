// Puts a brief together from what the rules found, or from a model's reply
// once every quote in it has been checked. Pure data in, pure data out: no
// DOM and no network. This file is never given an API key.
//
// A brief always has the same six sections, in the same order. A section
// the rules cannot fill says so. It is never filled with a guess.
(function (root) {
  "use strict";

  var SECTIONS = [
    { id: "company", title: "What the company does" },
    { id: "signals", title: "Signals found in the pasted text" },
    { id: "priorities", title: "Likely priorities" },
    { id: "people", title: "People and roles mentioned" },
    { id: "questions", title: "Open questions to ask on a first call" },
    { id: "gaps", title: "What is not in the sources" },
  ];

  var NEEDS = "Needs a model or a person. The rules only find words. They do not judge what matters, so this section is left for you.";
  var RULES_NOTE =
    "Rules-only brief. Every line is a piece of your pasted text that matched a fixed rule. Nothing was sent anywhere, and nothing here is a judgement.";
  var AI_NOTE =
    "AI brief. A model wrote this from the sources you sent. Each quote was checked against those sources in your browser. Treat the rest as a draft to check.";
  var UNVERIFIED_TITLE = "Not found in your sources";
  // The most days that can be typed into "flag sources older than".
  var MAX_LIMIT = 36500;
  var UNVERIFIED_NOTE =
    "The model gave these with a quote or a name that does not appear in the sources you sent. They may be made up. Do not rely on them.";

  function section(id) {
    for (var i = 0; i < SECTIONS.length; i++) if (SECTIONS[i].id === id) return { id: id, title: SECTIONS[i].title, note: "", needs: false, items: [], facts: [] };
    return null;
  }

  function plural(count, one, many) {
    return count + " " + (count === 1 ? one : many);
  }

  function header(input, mode, sources) {
    var offer = input && input.offer ? input.offer : {};
    return {
      mode: mode,
      account: String((input && input.account) || ""),
      offer: { sell: String(offer.sell || ""), buyers: String(offer.buyers || "") },
      sources: sources,
      note: mode === "ai" ? AI_NOTE : RULES_NOTE,
      empty: sources.length === 0,
      sections: [],
      unverified: null,
    };
  }

  // ---- The date of each source, and which sources are old ----------------

  // A day written as 2026-03-03 as a count of days, or null when the text
  // is not a day that exists.
  function dayNumber(value) {
    var parts = typeof value === "string" ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
    if (parts === null) return null;
    var year = Number(parts[1]);
    var month = Number(parts[2]);
    var day = Number(parts[3]);
    if (year < 1900 || year > 2100) return null;
    var made = new Date(Date.UTC(year, month - 1, day));
    if (made.getUTCFullYear() !== year || made.getUTCMonth() !== month - 1 || made.getUTCDate() !== day) return null;
    return Math.round(made.getTime() / 86400000);
  }

  function cleanDay(value) {
    return dayNumber(value) === null ? "" : value;
  }

  // The number of days typed into "flag sources older than". There is no
  // built-in number: an empty box means nothing is flagged.
  // Returns { ok, days } where days is a whole number or null.
  function readLimit(value) {
    var text = String(value === null || value === undefined ? "" : value).trim();
    if (text === "") return { ok: true, days: null };
    if (!/^\d{1,5}$/.test(text) || Number(text) > MAX_LIMIT) return { ok: false, days: null };
    return { ok: true, days: Number(text) };
  }

  // Gives the sources of an AI brief their dates, by position. `dates` must
  // line up with the sources that were sent, or nothing is set.
  function setDates(brief, dates) {
    if (!Array.isArray(dates) || dates.length !== brief.sources.length) return brief;
    brief.sources.forEach(function (source, index) {
      source.date = cleanDay(dates[index]);
    });
    return brief;
  }

  // Works out how old each source is on the day `today`, and which are older
  // than `limit` days. A source is old only when it has a date, the date is
  // not after today, and its age is over the limit. A source with no date is
  // never called old or fresh: its age is not known, and the brief says so.
  function stamp(brief, today, limit) {
    var now = dayNumber(today);
    var read = readLimit(limit);
    var cap = now === null ? null : read.days;
    var counts = { dated: 0, undated: 0, future: 0, stale: 0 };
    brief.sources.forEach(function (source) {
      var at = dayNumber(source.date);
      source.date = at === null ? "" : source.date;
      source.days = at === null || now === null ? null : now - at;
      source.future = source.days !== null && source.days < 0;
      source.stale = cap !== null && source.days !== null && source.days > cap;
      if (at === null) counts.undated++;
      else counts.dated++;
      if (source.future) counts.future++;
      if (source.stale) counts.stale++;
    });
    brief.freshness = { today: now === null ? "" : today, limit: cap, dated: counts.dated, undated: counts.undated, future: counts.future, stale: counts.stale };
    return brief;
  }

  // The rules-only brief. `extraction` is what extract.js returned.
  function fromRules(input, extraction) {
    var brief = header(
      input,
      "rules",
      extraction.sources.map(function (source) {
        return { name: source.name, chars: source.chars, date: cleanDay(source.date) };
      })
    );

    var company = section("company");
    company.note = "Sentences that look like a description, quoted as found. Not a summary.";
    extraction.about.forEach(function (item) {
      company.items.push({ label: "", text: "", quote: item.quote, source: item.sourceName });
    });

    var signals = section("signals");
    signals.note = "Sentences that hold one of your signal words. A word can be used in another sense, so read each one.";
    extraction.signals.forEach(function (item) {
      signals.items.push({ label: item.category, text: "", quote: item.quote, source: item.sourceName });
    });
    var over = extraction.categories.filter(function (category) {
      return category.matched > 0;
    });
    var shown = extraction.signals.length;
    var matched = over.reduce(function (sum, category) {
      return sum + category.matched;
    }, 0);
    if (matched > shown) signals.note += " Showing " + shown + " of " + plural(matched, "match", "matches") + ".";
    if (extraction.ambiguousDates > 0)
      signals.note +=
        " " +
        plural(extraction.ambiguousDates, "date is", "dates are") +
        " written as two numbers and a year and could be read two ways. " +
        (extraction.ambiguousDates === 1 ? "It is" : "They are") +
        " marked ambiguous, not guessed. Choose day first or month first in step 1 to read " +
        (extraction.ambiguousDates === 1 ? "it." : "them.");
    if (extraction.numbers.length > 0)
      signals.facts.push({
        label: "Numbers with units",
        values: extraction.numbers.map(function (item) {
          return { text: item.text, source: item.sourceName };
        }),
      });
    if (extraction.dates.length > 0)
      signals.facts.push({
        label: "Dates",
        values: extraction.dates.map(function (item) {
          return { text: item.text, source: item.sourceName };
        }),
      });

    var priorities = section("priorities");
    priorities.needs = true;
    priorities.note = NEEDS;

    var people = section("people");
    people.note = "A name next to a job title, by pattern. A person mentioned without a title is not listed.";
    extraction.people.forEach(function (item) {
      people.items.push({ label: "", text: item.name + ", " + item.title, quote: item.quote, source: item.sourceName });
    });

    var questions = section("questions");
    questions.needs = true;
    questions.note = NEEDS;

    var gaps = section("gaps");
    gaps.note = "What the rules looked for and did not find. A rule finding nothing does not prove it is absent, only that it was not worded in a way the rule knows.";
    extraction.categories.forEach(function (category) {
      if (category.matched === 0) gaps.items.push({ label: "", text: 'No sentence with a "' + category.label + '" word.', quote: "", source: "" });
    });
    if (extraction.about.length === 0) gaps.items.push({ label: "", text: "No sentence that reads like a description of the company.", quote: "", source: "" });
    if (extraction.people.length === 0) gaps.items.push({ label: "", text: "No person named next to a job title.", quote: "", source: "" });
    if (extraction.numbers.length === 0) gaps.items.push({ label: "", text: "No number with a unit.", quote: "", source: "" });
    if (extraction.dates.length === 0) gaps.items.push({ label: "", text: "No date.", quote: "", source: "" });
    gaps.items.push({ label: "", text: "What else is missing, such as budget, timing, the buying group or the current supplier, needs a model or a person to judge.", quote: "", source: "" });

    brief.sections = [company, signals, priorities, people, questions, gaps];
    return brief;
  }

  // The AI brief. `result` is a reply that ai.js has already checked for
  // shape and cut to length. `sent` is the list of { name, text } that was
  // sent, in the order it was sent. `verify` is verify.js.
  // Every signal and person is checked here: one whose quote is not a piece
  // of a sent source is moved out of its section and into `unverified`.
  function fromAi(input, result, sent, verify) {
    var prepared = verify.prepare(sent);
    var brief = header(
      input,
      "ai",
      sent.map(function (source) {
        return { name: source.name, chars: source.text.length };
      })
    );
    var unverified = { title: UNVERIFIED_TITLE, note: UNVERIFIED_NOTE, items: [] };

    function sourceName(position) {
      return position >= 0 && position < sent.length ? sent[position].name : "";
    }

    var company = section("company");
    company.note = "The model's summary of the sources. It is not checked word for word.";
    if (result.company !== "") company.items.push({ label: "", text: result.company, quote: "", source: "" });

    var signals = section("signals");
    signals.note = "Each quote below was found in the source named beside it.";
    result.signals.forEach(function (item) {
      var checked = verify.check(item.quote, prepared, item.source - 1);
      if (checked.found) signals.items.push({ label: "", text: item.signal, quote: item.quote, source: sourceName(checked.source) });
      else unverified.items.push({ label: "Signal", text: item.signal, quote: item.quote, source: "", reason: checked.reason });
    });

    var priorities = section("priorities");
    priorities.note = "The model's judgement, not a fact from the sources.";
    result.priorities.forEach(function (text) {
      priorities.items.push({ label: "", text: text, quote: "", source: "" });
    });

    var people = section("people");
    people.note = "Each name and each quote below was found in the sources. The role is the model's wording and is not checked, and the quote is not checked for being about that person.";
    result.people.forEach(function (item) {
      var text = item.role === "" ? item.name : item.name + ", " + item.role;
      if (!verify.mentions(item.name, prepared)) {
        unverified.items.push({ label: "Person", text: text, quote: item.quote, source: "", reason: "This name does not appear in your sources." });
        return;
      }
      var checked = verify.check(item.quote, prepared, item.source - 1);
      if (checked.found) people.items.push({ label: "", text: text, quote: item.quote, source: sourceName(checked.source) });
      else unverified.items.push({ label: "Person", text: text, quote: item.quote, source: "", reason: checked.reason });
    });

    var questions = section("questions");
    questions.note = "Suggested by the model. Pick the ones that fit the call.";
    result.questions.forEach(function (text) {
      questions.items.push({ label: "", text: text, quote: "", source: "" });
    });

    var gaps = section("gaps");
    gaps.note = "What the model says the sources do not cover. It only saw what you sent.";
    result.gaps.forEach(function (text) {
      gaps.items.push({ label: "", text: text, quote: "", source: "" });
    });

    brief.sections = [company, signals, priorities, people, questions, gaps];
    brief.unverified = unverified;
    brief.checked = { passed: signals.items.length + people.items.length, failed: unverified.items.length };
    return brief;
  }

  var api = {
    SECTIONS: SECTIONS,
    NEEDS: NEEDS,
    RULES_NOTE: RULES_NOTE,
    AI_NOTE: AI_NOTE,
    UNVERIFIED_TITLE: UNVERIFIED_TITLE,
    UNVERIFIED_NOTE: UNVERIFIED_NOTE,
    MAX_LIMIT: MAX_LIMIT,
    cleanDay: cleanDay,
    readLimit: readLimit,
    setDates: setDates,
    stamp: stamp,
    fromRules: fromRules,
    fromAi: fromAi,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AccountBriefBrief = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
