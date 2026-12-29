// Writes a profile as the text of a JSON file, and reads one back. Pure
// text in, pure data out: no DOM and no network.
//
// A profile is the part of the page that is yours and not the account's:
// what you sell, who you sell to, and your signal word list. A profile
// file never holds the account name, a pasted source, a brief or an API
// secret. This file is given none of them.
//
// The text is:
//   { "format": "account-research-brief-profile", "version": 1, "profile": {
//       "sell", "buyers", "signalWords": [{ "label", "terms": [] }] } }
// A file is read whole or not at all. Anything that is not exactly that
// shape, with every value passing the same checks typed text gets, is
// refused with a fixed message that repeats nothing from the file.
(function (root) {
  "use strict";

  var FORMAT = "account-research-brief-profile";
  var VERSION = 1;
  var FILE_NAME = "account-research-brief-profile.json";
  // The longest either offer text may be.
  var OFFER_CHARS = 600;
  // Text longer than this is not even parsed. The largest profile the page
  // can build is well under it.
  var MAX_BYTES = 64 * 1024;

  var TOO_BIG = "That file is over 64 KB, which is more than any profile this tool saves. It was not loaded.";
  var NOT_PROFILE = "That file is not a profile saved by this tool. It was not loaded.";
  var NEWER = "That profile was saved in a newer format than this page reads. It was not loaded.";
  var BAD_VALUE = "That profile file holds a value this tool does not accept, so none of it was loaded.";

  var TOP_NAMES = ["format", "profile", "version"];
  var PROFILE_NAMES = ["buyers", "sell", "signalWords"];
  var GROUP_NAMES = ["label", "terms"];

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

  // Offer text as the page keeps it: line breaks kept, other control
  // characters and invisible marks turned into spaces, cut at the cap.
  function cleanOfferText(value) {
    var text = String(value === null || value === undefined ? "" : value)
      .replace(/\r\n?/g, "\n")
      .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g, " ");
    if (text.length > OFFER_CHARS) {
      text = text.slice(0, OFFER_CHARS);
      var last = text.charCodeAt(text.length - 1);
      if (last >= 0xd800 && last <= 0xdbff) text = text.slice(0, -1);
    }
    return text;
  }

  // `profile` is { sell, buyers, signalWords }. Only the named parts are
  // copied, so nothing else it may carry can reach the file.
  function toText(profile) {
    var packed = {
      format: FORMAT,
      version: VERSION,
      profile: {
        sell: cleanOfferText(profile.sell),
        buyers: cleanOfferText(profile.buyers),
        signalWords: profile.signalWords.map(function (group) {
          return { label: group.label, terms: group.terms.slice() };
        }),
      },
    };
    return JSON.stringify(packed, null, 2) + "\n";
  }

  function refuse(message) {
    return { ok: false, message: message };
  }

  // Returns { ok: true, profile } with a clean profile, or { ok: false,
  // message }. `normalizeCategories` is the check from extract.js that a
  // typed signal word list goes through. One value off refuses the file.
  function fromText(text, normalizeCategories) {
    if (typeof text !== "string" || typeof normalizeCategories !== "function") return refuse(NOT_PROFILE);
    if (text.length > MAX_BYTES) return refuse(TOO_BIG);
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    var packed;
    try {
      packed = JSON.parse(text);
    } catch (error) {
      return refuse(NOT_PROFILE);
    }
    if (!isPlain(packed) || packed.format !== FORMAT) return refuse(NOT_PROFILE);
    if (typeof packed.version === "number" && packed.version > VERSION) return refuse(NEWER);
    if (packed.version !== VERSION || !hasExactly(packed, TOP_NAMES)) return refuse(NOT_PROFILE);
    var profile = packed.profile;
    if (!hasExactly(profile, PROFILE_NAMES)) return refuse(BAD_VALUE);
    if (typeof profile.sell !== "string" || typeof profile.buyers !== "string") return refuse(BAD_VALUE);
    if (profile.sell.length > OFFER_CHARS || profile.buyers.length > OFFER_CHARS) return refuse(BAD_VALUE);
    if (!Array.isArray(profile.signalWords)) return refuse(BAD_VALUE);
    var groups = [];
    for (var i = 0; i < profile.signalWords.length; i++) {
      var group = profile.signalWords[i];
      if (!hasExactly(group, GROUP_NAMES)) return refuse(BAD_VALUE);
      groups.push({ label: group.label, terms: group.terms });
    }
    var signalWords = normalizeCategories(groups);
    if (signalWords === null) return refuse(BAD_VALUE);
    return { ok: true, profile: { sell: cleanOfferText(profile.sell), buyers: cleanOfferText(profile.buyers), signalWords: signalWords } };
  }

  var api = {
    FORMAT: FORMAT,
    VERSION: VERSION,
    FILE_NAME: FILE_NAME,
    OFFER_CHARS: OFFER_CHARS,
    MAX_BYTES: MAX_BYTES,
    TOO_BIG: TOO_BIG,
    NOT_PROFILE: NOT_PROFILE,
    NEWER: NEWER,
    BAD_VALUE: BAD_VALUE,
    cleanOfferText: cleanOfferText,
    toText: toText,
    fromText: fromText,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AccountBriefProfile = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
