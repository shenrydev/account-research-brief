// Saves a brief as the text of a small JSON file, reads one back, and says
// what changed between an earlier brief and the one shown now. Pure data in,
// pure data out: no DOM and no network. This file is never given an API
// secret, the pasted sources or the offer.
//
// A brief file holds only what the brief already shows: the account name,
// the day it was saved, whether it was a rules-only or an AI brief, and the
// items of each section with their quotes and source names. The text is:
//   { "format": "account-research-brief-saved-brief", "version": 1, "brief": {
//       "saved", "mode", "account",
//       "sections": [{ "id", "items": [{ "label", "text", "quote", "source" }],
//                      "facts": [{ "label", "values": [{ "text", "source" }] }] }],
//       "unverified": [{ "label", "text", "quote", "source" }] } }
// A file is read whole or not at all. Anything that is not exactly that
// shape, with every value already clean and inside its cap, is refused with
// a fixed message that repeats nothing from the file.
(function (root) {
  "use strict";

  var FORMAT = "account-research-brief-saved-brief";
  var VERSION = 1;
  var FILE_NAME = "account-research-brief-saved.json";
  // Text longer than this is not even parsed. The largest brief the page
  // can build is well under it.
  var MAX_BYTES = 128 * 1024;

  // The six sections of a brief, in order. A file must hold exactly these.
  var SECTION_IDS = ["company", "signals", "priorities", "people", "questions", "gaps"];
  // The name the comparison gives to what an AI brief showed apart.
  var UNVERIFIED_ID = "unverified";

  // The most of each thing a file may hold, and the longest each text may be.
  var LIMITS = { items: 40, facts: 4, values: 40, account: 120, label: 60, text: 700, quote: 400, source: 80, value: 120 };

  var TOO_BIG = "That file is over 128 KB, which is more than any brief file this tool saves. It was not loaded.";
  var NOT_BRIEF = "That file is not a brief file saved by this tool. It was not loaded. A brief file is the .json file from \"Download brief file\", not the .md download or a profile file.";
  var NEWER = "That brief file was saved in a newer format than this page reads. It was not loaded.";
  var BAD_VALUE = "That brief file holds a value this tool does not accept, so none of it was loaded.";

  var TOP_NAMES = ["brief", "format", "version"];
  var BRIEF_NAMES = ["account", "mode", "saved", "sections", "unverified"];
  var SECTION_NAMES = ["facts", "id", "items"];
  var ITEM_NAMES = ["label", "quote", "source", "text"];
  var FACT_NAMES = ["label", "values"];
  var VALUE_NAMES = ["source", "text"];

  function isPlain(value) {
    return value !== null && typeof value === "object" && !Array.isArray(value);
  }

  // True when the object has exactly these names of its own, and no others.
  function hasExactly(value, names) {
    if (!isPlain(value)) return false;
    var found = Object.keys(value).sort();
    if (found.length !== names.length) return false;
    for (var i = 0; i < names.length; i++) if (found[i] !== names[i]) return false;
    return true;
  }

  // One line of plain text inside its cap: control characters and invisible
  // marks become spaces, runs of space become one, and the ends are trimmed.
  // Cleaning text that is already clean changes nothing.
  function clean(value, limit) {
    var text = String(value === null || value === undefined ? "" : value)
      .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (text.length > limit) {
      text = text.slice(0, limit);
      var last = text.charCodeAt(text.length - 1);
      if (last >= 0xd800 && last <= 0xdbff) text = text.slice(0, -1);
      text = text.trim();
    }
    return text;
  }

  // True when the value is text that is already clean and inside its cap.
  function isClean(value, limit) {
    return typeof value === "string" && clean(value, limit) === value;
  }

  // A day written as 2026-03-03, or nothing.
  function isDay(value) {
    return value === "" || (typeof value === "string" && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value));
  }

  function packItem(item) {
    return {
      label: clean(item && item.label, LIMITS.label),
      text: clean(item && item.text, LIMITS.text),
      quote: clean(item && item.quote, LIMITS.quote),
      source: clean(item && item.source, LIMITS.source),
    };
  }

  function packItems(items) {
    return (Array.isArray(items) ? items : []).slice(0, LIMITS.items).map(packItem);
  }

  // The part of a brief that goes in a file. `brief` comes from brief.js and
  // `saved` is the day, as 2026-03-03. Only the named parts are copied, so
  // nothing else a brief may carry can reach the file: not the offer, not
  // the notes, not the list of sources and their lengths.
  function pack(brief, saved) {
    var sections = brief && Array.isArray(brief.sections) ? brief.sections : [];
    return {
      saved: isDay(saved) ? saved : "",
      mode: brief && brief.mode === "ai" ? "ai" : "rules",
      account: clean(brief && brief.account, LIMITS.account),
      sections: SECTION_IDS.map(function (id) {
        var part = null;
        for (var i = 0; i < sections.length; i++) if (sections[i] && sections[i].id === id) part = sections[i];
        return {
          id: id,
          items: packItems(part && part.items),
          facts: (part && Array.isArray(part.facts) ? part.facts : []).slice(0, LIMITS.facts).map(function (fact) {
            return {
              label: clean(fact && fact.label, LIMITS.label),
              values: (fact && Array.isArray(fact.values) ? fact.values : []).slice(0, LIMITS.values).map(function (value) {
                return { text: clean(value && value.text, LIMITS.value), source: clean(value && value.source, LIMITS.source) };
              }),
            };
          }),
        };
      }),
      unverified: packItems(brief && brief.unverified && brief.unverified.items),
    };
  }

  function toText(brief, saved) {
    return JSON.stringify({ format: FORMAT, version: VERSION, brief: pack(brief, saved) }, null, 2) + "\n";
  }

  function refuse(message) {
    return { ok: false, message: message };
  }

  // A checked copy of a list of items, or null when one value is off.
  function readItems(list) {
    if (!Array.isArray(list) || list.length > LIMITS.items) return null;
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!hasExactly(item, ITEM_NAMES)) return null;
      if (!isClean(item.label, LIMITS.label) || !isClean(item.text, LIMITS.text) || !isClean(item.quote, LIMITS.quote) || !isClean(item.source, LIMITS.source)) return null;
      out.push({ label: item.label, text: item.text, quote: item.quote, source: item.source });
    }
    return out;
  }

  function readFacts(list) {
    if (!Array.isArray(list) || list.length > LIMITS.facts) return null;
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var fact = list[i];
      if (!hasExactly(fact, FACT_NAMES) || !isClean(fact.label, LIMITS.label)) return null;
      if (!Array.isArray(fact.values) || fact.values.length > LIMITS.values) return null;
      var values = [];
      for (var v = 0; v < fact.values.length; v++) {
        var value = fact.values[v];
        if (!hasExactly(value, VALUE_NAMES) || !isClean(value.text, LIMITS.value) || !isClean(value.source, LIMITS.source)) return null;
        values.push({ text: value.text, source: value.source });
      }
      out.push({ label: fact.label, values: values });
    }
    return out;
  }

  // Returns { ok: true, brief } with a checked copy of the brief in the
  // file, or { ok: false, message }. One value off refuses the whole file.
  function fromText(text) {
    if (typeof text !== "string") return refuse(NOT_BRIEF);
    if (text.length > MAX_BYTES) return refuse(TOO_BIG);
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    var packed;
    try {
      packed = JSON.parse(text);
    } catch (error) {
      return refuse(NOT_BRIEF);
    }
    if (!isPlain(packed) || packed.format !== FORMAT) return refuse(NOT_BRIEF);
    if (typeof packed.version === "number" && packed.version > VERSION) return refuse(NEWER);
    if (packed.version !== VERSION || !hasExactly(packed, TOP_NAMES)) return refuse(NOT_BRIEF);
    var brief = packed.brief;
    if (!hasExactly(brief, BRIEF_NAMES)) return refuse(BAD_VALUE);
    if (!isDay(brief.saved) || (brief.mode !== "rules" && brief.mode !== "ai") || !isClean(brief.account, LIMITS.account)) return refuse(BAD_VALUE);
    if (!Array.isArray(brief.sections) || brief.sections.length !== SECTION_IDS.length) return refuse(BAD_VALUE);
    var sections = [];
    for (var i = 0; i < SECTION_IDS.length; i++) {
      var part = brief.sections[i];
      if (!hasExactly(part, SECTION_NAMES) || part.id !== SECTION_IDS[i]) return refuse(BAD_VALUE);
      var items = readItems(part.items);
      var facts = readFacts(part.facts);
      if (items === null || facts === null) return refuse(BAD_VALUE);
      sections.push({ id: SECTION_IDS[i], items: items, facts: facts });
    }
    var unverified = readItems(brief.unverified);
    if (unverified === null) return refuse(BAD_VALUE);
    return { ok: true, brief: { saved: brief.saved, mode: brief.mode, account: brief.account, sections: sections, unverified: unverified } };
  }

  // Everything one section shows, as one list: its items, then each number
  // or date as an item of its own under the name of its line.
  function entries(part) {
    var out = part.items.slice();
    part.facts.forEach(function (fact) {
      fact.values.forEach(function (value) {
        out.push({ label: fact.label, text: value.text, quote: "", source: value.source });
      });
    });
    return out;
  }

  // What makes two items the same item: the group, the words and the quote,
  // whatever their capitals. The source name is left out, so renaming a
  // source box does not make every line look new.
  function identity(item) {
    return [item.label, item.text, item.quote].join("\u0000").toLowerCase();
  }

  // The entries of a list, each identity once, in order.
  function distinct(list) {
    var seen = Object.create(null);
    var out = [];
    list.forEach(function (item) {
      var mark = identity(item);
      if (seen[mark] === true) return;
      seen[mark] = true;
      out.push({ mark: mark, item: item });
    });
    return out;
  }

  function split(before, now) {
    var old = distinct(before);
    var current = distinct(now);
    var inOld = Object.create(null);
    var inCurrent = Object.create(null);
    old.forEach(function (entry) {
      inOld[entry.mark] = true;
    });
    current.forEach(function (entry) {
      inCurrent[entry.mark] = true;
    });
    var result = { added: [], gone: [], same: [] };
    current.forEach(function (entry) {
      (inOld[entry.mark] === true ? result.same : result.added).push(entry.item);
    });
    old.forEach(function (entry) {
      if (inCurrent[entry.mark] !== true) result.gone.push(entry.item);
    });
    return result;
  }

  // What changed. `earlier` comes from fromText() and `now` from pack().
  // Returns the six sections in order, then what was shown apart, each with
  //   added  items in the brief shown now that the earlier one did not have
  //   gone   items the earlier brief had that are not in this one
  //   same   items in both
  // and the three counts added up in `totals`.
  function diff(earlier, now) {
    var sections = SECTION_IDS.map(function (id, index) {
      var part = split(entries(earlier.sections[index]), entries(now.sections[index]));
      part.id = id;
      return part;
    });
    var apart = split(earlier.unverified, now.unverified);
    apart.id = UNVERIFIED_ID;
    sections.push(apart);
    var totals = { added: 0, gone: 0, same: 0 };
    sections.forEach(function (part) {
      totals.added += part.added.length;
      totals.gone += part.gone.length;
      totals.same += part.same.length;
    });
    return {
      saved: earlier.saved,
      account: earlier.account,
      otherAccount: earlier.account !== now.account,
      earlierMode: earlier.mode,
      mode: now.mode,
      sections: sections,
      totals: totals,
    };
  }

  var api = {
    FORMAT: FORMAT,
    VERSION: VERSION,
    FILE_NAME: FILE_NAME,
    MAX_BYTES: MAX_BYTES,
    SECTION_IDS: SECTION_IDS,
    UNVERIFIED_ID: UNVERIFIED_ID,
    LIMITS: LIMITS,
    TOO_BIG: TOO_BIG,
    NOT_BRIEF: NOT_BRIEF,
    NEWER: NEWER,
    BAD_VALUE: BAD_VALUE,
    clean: clean,
    pack: pack,
    toText: toText,
    fromText: fromText,
    diff: diff,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AccountBriefCompare = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
