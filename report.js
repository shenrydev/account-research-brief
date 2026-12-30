// Builds the Markdown text of a brief, for the copy button and the download.
// Pure data in, pure text out: no DOM and no network.
// Every value that came from pasted text, a profile file or a model is
// escaped before it goes into Markdown, so it cannot add Markdown or HTML,
// start a heading or become a link. This file is never given an API key.
(function (root) {
  "use strict";

  var TITLE = "Account Research Brief";
  var FILE_NAME = "account-research-brief.md";
  var FOOTER = "Built only from pasted text. Nothing was fetched or looked up.";
  var EMPTY = "Nothing was pasted, so there is no brief.";

  // Cuts text to a limit without splitting a character in two.
  function cut(text, limit) {
    if (text.length <= limit) return text;
    var kept = text.slice(0, limit);
    var last = kept.charCodeAt(kept.length - 1);
    if (last >= 0xd800 && last <= 0xdbff) kept = kept.slice(0, -1);
    return kept + "...";
  }

  // Makes one value safe to place in Markdown. Backslash goes first so the
  // escapes added after it are not escaped again.
  function escapeMarkdown(value, limit) {
    var text = String(value === undefined || value === null ? "" : value);
    text = text.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, " ").replace(/\s+/g, " ").trim();
    text = cut(text, limit > 0 ? limit : 400);
    return text
      .replace(/\\/g, "\\\\")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/[|`*_\[\]~#!]/g, "\\$&")
      .replace(/^([-+=]|\d+[.)])/, "\\$1")
      .replace(/\b(https?|ftp|mailto|javascript|data|file|vbscript):/gi, "$1\\:")
      .replace(/\bwww\./gi, function (match) {
        return match.slice(0, 3) + "\\.";
      });
  }

  var esc = escapeMarkdown;

  // Double quote marks, straight and curly.
  var QUOTE_MARKS = '"\u201c\u201d\u201e\u201f';

  // Puts a quote in quote marks for showing. A sentence that already starts
  // or ends with a quote mark of its own keeps that one and is given no
  // second one there. The words of the quote are never changed, so this is
  // for the page and the Markdown only, never for the quote check.
  function inQuotes(text) {
    var value = String(text === undefined || text === null ? "" : text);
    if (value === "") return "";
    var open = QUOTE_MARKS.indexOf(value.charAt(0)) === -1 ? '"' : "";
    var close = QUOTE_MARKS.indexOf(value.charAt(value.length - 1)) === -1 ? '"' : "";
    return open + value + close;
  }

  function itemLines(item) {
    var head = "";
    if (item.label) head += "**" + esc(item.label, 60) + ":** ";
    if (item.text) head += esc(item.text, 400);
    var lines = [];
    var quote = item.quote ? inQuotes(esc(item.quote, 400)) : "";
    var source = item.source ? " (" + esc(item.source, 80) + ")" : "";
    if (head !== "" && quote !== "") {
      lines.push("- " + head);
      lines.push("  - " + quote + source);
    } else if (quote !== "") lines.push("- " + quote + source);
    else lines.push("- " + head + source);
    if (item.reason) lines.push("  - " + esc(item.reason, 200));
    return lines;
  }

  // The whole brief as Markdown. `brief` comes from brief.js.
  function buildMarkdown(brief) {
    var lines = ["# " + TITLE + (brief.account !== "" ? ": " + esc(brief.account, 120) : ""), ""];
    if (brief.empty) {
      lines.push(EMPTY, "");
      return lines.join("\n");
    }
    lines.push("_" + esc(brief.note, 600) + "_", "");
    lines.push(
      "**Sources:** " +
        brief.sources
          .map(function (source) {
            return esc(source.name, 80) + " (" + source.chars + " characters)";
          })
          .join("; "),
      ""
    );
    if (brief.offer.sell !== "") lines.push("**What I sell:** " + esc(brief.offer.sell, 700), "");
    if (brief.offer.buyers !== "") lines.push("**Who I sell to:** " + esc(brief.offer.buyers, 700), "");
    brief.sections.forEach(function (part) {
      lines.push("## " + part.title, "");
      if (part.note !== "") lines.push("_" + esc(part.note, 600) + "_", "");
      if (!part.needs && part.items.length === 0 && part.facts.length === 0) lines.push("Nothing found.", "");
      part.items.forEach(function (item) {
        itemLines(item).forEach(function (line) {
          lines.push(line);
        });
      });
      if (part.items.length > 0) lines.push("");
      part.facts.forEach(function (fact) {
        lines.push(
          "**" + esc(fact.label, 60) + ":** " +
            fact.values
              .map(function (value) {
                return esc(value.text, 80) + " (" + esc(value.source, 80) + ")";
              })
              .join("; "),
          ""
        );
      });
      if (part.id === "signals" && brief.unverified && brief.unverified.items.length > 0) {
        lines.push("### " + brief.unverified.title, "", "_" + esc(brief.unverified.note, 600) + "_", "");
        brief.unverified.items.forEach(function (item) {
          itemLines(item).forEach(function (line) {
            lines.push(line);
          });
        });
        lines.push("");
      }
    });
    lines.push("---", "", FOOTER, "");
    return lines.join("\n");
  }

  var api = { TITLE: TITLE, FILE_NAME: FILE_NAME, FOOTER: FOOTER, EMPTY: EMPTY, escapeMarkdown: escapeMarkdown, inQuotes: inQuotes, buildMarkdown: buildMarkdown };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AccountBriefReport = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
