// Checks a quote a model returned against the text that was sent to it.
// Pure text in, pure data out: no DOM and no network.
//
// A model can write a "quote" that reads well and appears nowhere in the
// sources. This file is how the page tells the two apart. A quote passes
// only if, after the small clean-up below, it is a piece of one source.
(function (root) {
  "use strict";

  // A quote shorter than this, once cleaned, is too short to mean anything:
  // a few letters would be found in almost any text.
  var MIN_CHARS = 8;

  var REASONS = {
    missing: "Not found in your sources.",
    short: "The quote is too short to check, so it is treated as not found.",
    empty: "No quote was given, so there is nothing to check.",
  };

  // What is ignored when comparing: capitals, runs of space and line
  // breaks, and the difference between curly and straight quote marks and
  // between kinds of dash. Nothing else. A changed word is a changed quote.
  function normalize(value) {
    return String(value === null || value === undefined ? "" : value)
      .replace(/[\u2018\u2019\u201a\u201b\u2032]/g, "'")
      .replace(/[\u201c\u201d\u201e\u201f\u2033]/g, '"')
      .replace(/[\u2010-\u2015\u2212]/g, "-")
      .replace(/\u2026/g, "...")
      .replace(/[\u0000-\u001f\u007f-\u00a0\u1680\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\ufeff]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();
  }

  // The quote without marks a model tends to wrap around it: quote marks at
  // both ends, and dots at either end that stand for text left out.
  function core(quote) {
    var text = normalize(quote);
    text = text.replace(/^(?:\.\.\.)+\s*/, "").replace(/\s*(?:\.\.\.)+$/, "");
    if (text.length > 1 && /^["']/.test(text) && text.charAt(text.length - 1) === text.charAt(0)) text = text.slice(1, -1).trim();
    return text;
  }

  // Sources ready to search: each text cleaned once.
  function prepare(sources) {
    return (Array.isArray(sources) ? sources : []).map(function (source) {
      return { name: String(source && source.name !== undefined ? source.name : ""), text: normalize(source ? source.text : "") };
    });
  }

  // Looks for one quote. `prepared` comes from prepare(). `claimed` is the
  // position of the source the model named, or -1 for none.
  // Returns { found, source, moved, reason }:
  //   found   true when the quote is a piece of a source
  //   source  the position of the source it was found in, or -1
  //   moved   true when it was found, but not in the source the model named
  //   reason  fixed text saying why it was not found, or ""
  function check(quote, prepared, claimed) {
    var text = core(quote);
    if (text === "") return { found: false, source: -1, moved: false, reason: REASONS.empty };
    if (text.length < MIN_CHARS) return { found: false, source: -1, moved: false, reason: REASONS.short };
    var named = typeof claimed === "number" && Math.floor(claimed) === claimed && claimed >= 0 && claimed < prepared.length ? claimed : -1;
    if (named !== -1 && prepared[named].text.indexOf(text) !== -1) return { found: true, source: named, moved: false, reason: "" };
    for (var i = 0; i < prepared.length; i++) {
      if (prepared[i].text.indexOf(text) !== -1) return { found: true, source: i, moved: named !== -1, reason: "" };
    }
    return { found: false, source: -1, moved: false, reason: REASONS.missing };
  }

  // True when the words appear in any source. Used for a person's name.
  function mentions(words, prepared) {
    var text = normalize(words);
    if (text.length < 2) return false;
    for (var i = 0; i < prepared.length; i++) if (prepared[i].text.indexOf(text) !== -1) return true;
    return false;
  }

  var api = { MIN_CHARS: MIN_CHARS, REASONS: REASONS, normalize: normalize, core: core, prepare: prepare, check: check, mentions: mentions };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AccountBriefVerify = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
