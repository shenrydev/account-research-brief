// Builds the text of a brief for the copy buttons and the downloads: the
// full brief as Markdown, a short note for a CRM record as plain text, a
// one-page account plan as Markdown, and one file for a batch of accounts.
// Pure data in, pure text out: no DOM and no network.
// The note and the plan are put together by fixed rules from the brief that
// is shown. They add no sentence of their own about the account, and they
// leave out anything an AI brief showed apart as not found in the sources.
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
      })
      // An "@" before a letter or a digit would call a person by name where
      // the Markdown is pasted. An empty comment after it keeps it as text.
      .replace(/@(?=[\p{L}\p{N}])/gu, "@<!-- -->");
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

  // ---- The date of each source, and which are old -------------------------

  function days(count) {
    return count + " " + (count === 1 ? "day" : "days");
  }

  // True when the brief should say how old each source is: a source has a
  // date, or a number of days was typed. With neither, the list of sources
  // reads as it always did.
  function showAges(brief) {
    var fresh = brief.freshness;
    if (!fresh) return false;
    return fresh.dated > 0 || fresh.limit !== null;
  }

  // What is said about one source's date, as plain words.
  function ageWords(source) {
    if (!source.date) return "no date given";
    if (source.days === null || source.days === undefined) return "dated " + source.date;
    if (source.days < 0) return "dated " + source.date + ", which is after today";
    if (source.days === 0) return "dated " + source.date + ", today";
    return "dated " + source.date + ", " + days(source.days) + " old";
  }

  // The lines about old sources, as plain words: a list of
  // { label, values } where each value is { name, words }. Empty when no
  // number of days was typed.
  function staleParts(brief) {
    var fresh = brief.freshness;
    if (!fresh || fresh.limit === null) return [];
    var parts = [];
    function pick(test) {
      return brief.sources.filter(test).map(function (source) {
        return { name: source.name, words: ageWords(source) };
      });
    }
    var old = pick(function (source) {
      return source.stale === true;
    });
    if (old.length > 0) parts.push({ kind: "stale", label: "Older than " + days(fresh.limit), values: old });
    else if (fresh.dated > fresh.future) parts.push({ kind: "fresh", label: "No dated source is older than " + days(fresh.limit), values: [] });
    var undated = pick(function (source) {
      return !source.date;
    });
    if (undated.length > 0) parts.push({ kind: "undated", label: "No date given, so the age is not known", values: undated });
    var ahead = pick(function (source) {
      return source.future === true;
    });
    if (ahead.length > 0) parts.push({ kind: "future", label: "Dated after today, so not counted as old", values: ahead });
    return parts;
  }

  // One of those lines as plain text, for the page and for the CRM note.
  function stalePartText(part) {
    if (part.values.length === 0) return part.label + ".";
    return (
      part.label +
      ": " +
      part.values
        .map(function (value) {
          return part.kind === "undated" ? value.name : value.name + " (" + value.words + ")";
        })
        .join("; ") +
      "."
    );
  }

  function stalePartMarkdown(part) {
    if (part.values.length === 0) return "**" + part.label + ".**";
    return (
      "**" +
      part.label +
      ":** " +
      part.values
        .map(function (value) {
          return part.kind === "undated" ? esc(value.name, 80) : esc(value.name, 80) + " (" + value.words + ")";
        })
        .join("; ")
    );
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
            return esc(source.name, 80) + " (" + source.chars + " characters" + (showAges(brief) ? ", " + ageWords(source) : "") + ")";
          })
          .join("; "),
      ""
    );
    staleParts(brief).forEach(function (part) {
      lines.push(stalePartMarkdown(part), "");
    });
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

  // ---- The CRM note and the account plan ---------------------------------

  // The most of each thing the two short shapes hold. The full brief has the rest.
  var SHAPE_LIMITS = {
    noteAbout: 2,
    noteSignals: 5,
    notePeople: 5,
    noteFacts: 8,
    noteList: 3,
    planAbout: 3,
    planSignals: 10,
    planPeople: 8,
    planFacts: 12,
    planList: 6,
  };

  // The sections of the account plan, in order. The README lists the same.
  var PLAN_SECTIONS = [
    "Account snapshot",
    "Sources and their age",
    "Why now: signals",
    "People and roles",
    "Dates in the sources",
    "Priorities",
    "Questions for the next call",
    "Gaps and risks",
    "Next steps",
  ];

  var NOTE_TITLE = "Account research note";
  var PLAN_TITLE = "Account plan";
  var NOTE_EMPTY = "Nothing was pasted, so there is no note.";
  var PLAN_EMPTY = "Nothing was pasted, so there is no plan.";
  var TO_FILL = "To fill in. This tool does not write this part.";
  var RULES_LINE = "From a rules-only brief: every quote is a piece of the pasted text that matched a fixed rule. Nothing here is a judgement.";
  var AI_LINE = "From an AI brief, a draft to check: each quote was found in the pasted sources, and the rest is a model's wording.";

  // One line of plain text for the CRM note: control characters and
  // invisible marks become spaces, and the text is cut at a limit.
  function plain(value, limit) {
    var text = String(value === undefined || value === null ? "" : value)
      .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    return cut(text, limit > 0 ? limit : 400);
  }

  function partOf(brief, id) {
    for (var i = 0; i < brief.sections.length; i++) if (brief.sections[i].id === id) return brief.sections[i];
    return { id: id, title: "", note: "", needs: false, items: [], facts: [] };
  }

  function factValues(part, label) {
    for (var i = 0; i < part.facts.length; i++) if (part.facts[i].label === label) return part.facts[i].values;
    return [];
  }

  // The signals a short shape shows: the first of each group in the order
  // of the brief, then the rest in order, up to the limit. An AI brief has
  // no groups, so its signals are taken in order.
  function pickSignals(items, limit) {
    var first = [];
    var rest = [];
    var seen = [];
    items.forEach(function (item) {
      var group = item.label ? item.label.toLowerCase() : "";
      if (group !== "" && seen.indexOf(group) === -1) {
        seen.push(group);
        first.push(item);
      } else rest.push(item);
    });
    var picked = first.concat(rest).slice(0, limit);
    // Shown in the order of the brief.
    return items.filter(function (item) {
      return picked.indexOf(item) !== -1;
    });
  }

  function showing(shown, all, one, many) {
    return shown < all ? "Showing " + shown + " of " + all + " " + (all === 1 ? one : many) + ". The full brief has the rest." : "";
  }

  function left(brief) {
    var count = brief.unverified ? brief.unverified.items.length : 0;
    if (count === 0) return "";
    return count + " " + (count === 1 ? "item the model gave was" : "items the model gave were") + " not found in the sources and " + (count === 1 ? "is" : "are") + " left out.";
  }

  // A short note for a CRM record, as plain text. It holds no Markdown, so
  // it reads the same in any text field.
  function buildCrmNote(brief) {
    var lines = [NOTE_TITLE + (brief.account !== "" ? ": " + plain(brief.account, 120) : "")];
    if (brief.empty) {
      lines.push(NOTE_EMPTY, "");
      return lines.join("\n");
    }
    var ai = brief.mode === "ai";
    var L = SHAPE_LIMITS;
    lines.push(ai ? AI_LINE : RULES_LINE);
    if (brief.freshness && brief.freshness.today !== "") lines.push("Built: " + brief.freshness.today);
    lines.push(
      "Sources: " +
        brief.sources
          .map(function (source) {
            return plain(source.name, 80) + (showAges(brief) ? " (" + ageWords(source) + ")" : "");
          })
          .join("; ")
    );
    staleParts(brief).forEach(function (part) {
      lines.push(
        part.values.length === 0
          ? part.label + "."
          : part.label +
              ": " +
              part.values
                .map(function (value) {
                  return part.kind === "undated" ? plain(value.name, 80) : plain(value.name, 80) + " (" + value.words + ")";
                })
                .join("; ")
      );
    });
    lines.push("");

    function quoted(item) {
      var head = "";
      if (item.label) head += plain(item.label, 60) + ": ";
      if (item.text) head += plain(item.text, 300);
      var quote = item.quote ? inQuotes(plain(item.quote, 300)) : "";
      var source = item.source ? " (" + plain(item.source, 80) + ")" : "";
      if (head !== "" && quote !== "") return "- " + (item.label && !item.text ? head : head + ": ") + quote + source;
      if (quote !== "") return "- " + quote + source;
      return "- " + head + source;
    }
    function block(title, items, limit, one, many) {
      if (items.length === 0) return;
      lines.push(title + ":");
      items.slice(0, limit).forEach(function (item) {
        lines.push(quoted(item));
      });
      var more = showing(Math.min(items.length, limit), items.length, one, many);
      if (more !== "") lines.push(more);
    }
    function inline(title, values, limit) {
      if (values.length === 0) return;
      lines.push(
        title +
          ": " +
          values
            .slice(0, limit)
            .map(function (value) {
              return plain(value, 120);
            })
            .join("; ") +
          (values.length > limit ? " (" + limit + " of " + values.length + ")" : "")
      );
    }

    block("What the company does", partOf(brief, "company").items, L.noteAbout, "line", "lines");
    var signals = partOf(brief, "signals");
    var picked = pickSignals(signals.items, L.noteSignals);
    if (picked.length > 0) {
      lines.push("Signals:");
      picked.forEach(function (item) {
        lines.push(quoted(item));
      });
      var more = showing(picked.length, signals.items.length, "signal", "signals");
      if (more !== "") lines.push(more);
    }
    inline(
      "People",
      partOf(brief, "people").items.map(function (item) {
        return item.text;
      }),
      L.notePeople
    );
    inline(
      "Numbers",
      factValues(signals, "Numbers with units").map(function (value) {
        return value.text;
      }),
      L.noteFacts
    );
    inline(
      "Dates",
      factValues(signals, "Dates").map(function (value) {
        return value.text;
      }),
      L.noteFacts
    );
    if (ai) {
      block("Likely priorities (the model's judgement)", partOf(brief, "priorities").items, L.noteList, "priority", "priorities");
      block("Questions to ask (suggested by the model)", partOf(brief, "questions").items, L.noteList, "question", "questions");
    } else lines.push("Priorities and questions: not written by the rules. Add your own.");
    block("Not in the sources", partOf(brief, "gaps").items, L.noteList, "gap", "gaps");
    if (left(brief) !== "") lines.push(left(brief));
    lines.push("", FOOTER, "");
    return lines.join("\n");
  }

  // A one-page account plan as Markdown, with the nine sections above.
  function buildAccountPlan(brief) {
    var lines = ["# " + PLAN_TITLE + (brief.account !== "" ? ": " + esc(brief.account, 120) : ""), ""];
    if (brief.empty) {
      lines.push(PLAN_EMPTY, "");
      return lines.join("\n");
    }
    var ai = brief.mode === "ai";
    var L = SHAPE_LIMITS;
    var number = 0;
    function heading() {
      lines.push("## " + (number + 1) + ". " + PLAN_SECTIONS[number], "");
      number++;
    }
    function list(items, limit, one, many) {
      if (items.length === 0) {
        lines.push("Nothing found.", "");
        return;
      }
      items.slice(0, limit).forEach(function (item) {
        itemLines(item).forEach(function (line) {
          lines.push(line);
        });
      });
      lines.push("");
      var more = showing(Math.min(items.length, limit), items.length, one, many);
      if (more !== "") lines.push("_" + more + "_", "");
    }
    function values(label, found, limit) {
      if (found.length === 0) return;
      lines.push(
        "**" +
          label +
          ":** " +
          found
            .slice(0, limit)
            .map(function (value) {
              return esc(value.text, 80) + " (" + esc(value.source, 80) + ")";
            })
            .join("; ") +
          (found.length > limit ? " (" + limit + " of " + found.length + ")" : ""),
        ""
      );
    }

    lines.push("_" + (ai ? AI_LINE : RULES_LINE) + " Parts marked \"to fill in\" are left for a person._", "");
    if (brief.freshness && brief.freshness.today !== "") lines.push("**Built:** " + brief.freshness.today, "");
    if (brief.offer.sell !== "") lines.push("**What I sell:** " + esc(brief.offer.sell, 700), "");
    if (brief.offer.buyers !== "") lines.push("**Who I sell to:** " + esc(brief.offer.buyers, 700), "");

    var signals = partOf(brief, "signals");
    heading();
    list(partOf(brief, "company").items, L.planAbout, "line", "lines");
    values("Numbers", factValues(signals, "Numbers with units"), L.planFacts);

    heading();
    brief.sources.forEach(function (source) {
      lines.push(
        "- " + esc(source.name, 80) + ": " + source.chars + " characters" + (showAges(brief) ? ", " + ageWords(source) : "") + (source.stale === true ? ". **Older than " + days(brief.freshness.limit) + "**" : "")
      );
    });
    lines.push("");
    if (!showAges(brief)) lines.push("_No source has a date, so the age of this research is not known._", "");

    heading();
    var picked = pickSignals(signals.items, L.planSignals);
    if (picked.length === 0) lines.push("Nothing found.", "");
    else {
      picked.forEach(function (item) {
        itemLines(item).forEach(function (line) {
          lines.push(line);
        });
      });
      lines.push("");
      var more = showing(picked.length, signals.items.length, "signal", "signals");
      if (more !== "") lines.push("_" + more + "_", "");
    }

    heading();
    if (ai) lines.push("_The role beside a name is the model's wording and is not checked._", "");
    list(partOf(brief, "people").items, L.planPeople, "person", "people");

    heading();
    var dates = factValues(signals, "Dates");
    if (dates.length === 0) lines.push(ai ? "Not listed apart in an AI brief. See the signals." : "Nothing found.", "");
    else values("Dates", dates, L.planFacts);

    heading();
    if (ai) {
      lines.push("_The model's judgement, not a fact from the sources._", "");
      list(partOf(brief, "priorities").items, L.planList, "priority", "priorities");
    } else lines.push("_" + TO_FILL + " The rules do not judge what matters._", "", "- Priority:", "");

    heading();
    if (ai) {
      lines.push("_Suggested by the model. Pick the ones that fit._", "");
      list(partOf(brief, "questions").items, L.planList, "question", "questions");
    } else lines.push("_" + TO_FILL + "_", "", "- Question:", "");

    heading();
    list(partOf(brief, "gaps").items, L.planList, "gap", "gaps");
    var risks = [];
    staleParts(brief).forEach(function (part) {
      if (part.kind !== "fresh") risks.push("- " + stalePartMarkdown(part));
    });
    if (left(brief) !== "") risks.push("- " + left(brief));
    if (risks.length > 0) {
      // They join the list of gaps when there is one.
      if (lines[lines.length - 1] === "" && lines[lines.length - 2].charAt(0) !== "_" && partOf(brief, "gaps").items.length > 0) lines.pop();
      risks.forEach(function (line) {
        lines.push(line);
      });
      lines.push("");
    }

    heading();
    lines.push("_" + TO_FILL + "_", "", "- Next step:", "- Owner:", "- By when:", "");

    lines.push("---", "", FOOTER, "");
    return lines.join("\n");
  }

  // ---- The three shapes, and one file for a batch ------------------------

  // Each shape with its fixed file names. No typed text is used in a name.
  var SHAPES = Object.freeze({
    brief: Object.freeze({ label: "brief", many: "briefs", file: FILE_NAME, batchFile: "account-research-briefs.md", type: "text/markdown;charset=utf-8", build: buildMarkdown }),
    note: Object.freeze({
      label: "CRM note",
      many: "CRM notes",
      file: "account-research-crm-note.txt",
      batchFile: "account-research-crm-notes.txt",
      type: "text/plain;charset=utf-8",
      build: buildCrmNote,
    }),
    plan: Object.freeze({
      label: "account plan",
      many: "account plans",
      file: "account-research-account-plan.md",
      batchFile: "account-research-account-plans.md",
      type: "text/markdown;charset=utf-8",
      build: buildAccountPlan,
    }),
  });

  function shapeOf(name) {
    return Object.prototype.hasOwnProperty.call(SHAPES, name) ? SHAPES[name] : SHAPES.brief;
  }

  // One brief in one shape. An unknown shape name gives the full brief.
  function build(name, brief) {
    return shapeOf(name).build(brief);
  }

  // One file for a batch: a short list of the accounts, then each account's
  // text in the chosen shape, each built on its own from its own brief.
  // `briefs` is the list of briefs, one for each account in page order. An
  // account with nothing pasted is named in the list and has no part below.
  function buildBatch(name, briefs) {
    var shape = shapeOf(name);
    var markdown = shape !== SHAPES.note;
    var clean = markdown ? esc : plain;
    var list = Array.isArray(briefs) ? briefs : [];
    var full = list.filter(function (brief) {
      return !brief.empty;
    });
    var title = (shape === SHAPES.brief ? "Account research briefs" : shape === SHAPES.note ? "CRM notes" : "Account plans") + ": " + list.length + " " + (list.length === 1 ? "account" : "accounts");
    var lines = [markdown ? "# " + title : title, ""];
    var note = "One file for the batch. Each part below was built on its own, from that account's own sources.";
    if (full.length < list.length) note += " " + (list.length - full.length) + " of " + list.length + " had nothing pasted and " + (list.length - full.length === 1 ? "has" : "have") + " no part below.";
    lines.push(markdown ? "_" + note + "_" : note, "");
    list.forEach(function (brief, index) {
      var name = brief.account === "" ? "Account " + (index + 1) : clean(brief.account, 120);
      var what = brief.empty
        ? "nothing pasted"
        : (brief.mode === "ai" ? "AI brief" : "rules-only brief") + ", " + brief.sources.length + " " + (brief.sources.length === 1 ? "source" : "sources") + (brief.freshness && brief.freshness.stale > 0 ? ", " + brief.freshness.stale + " older than " + days(brief.freshness.limit) : "");
      lines.push(index + 1 + ". " + name + ": " + what);
    });
    lines.push("");
    full.forEach(function (brief) {
      lines.push(markdown ? "---" : "==========", "", shape.build(brief));
    });
    return lines.join("\n");
  }

  var api = {
    TITLE: TITLE,
    FILE_NAME: FILE_NAME,
    FOOTER: FOOTER,
    EMPTY: EMPTY,
    NOTE_TITLE: NOTE_TITLE,
    PLAN_TITLE: PLAN_TITLE,
    PLAN_SECTIONS: PLAN_SECTIONS,
    SHAPE_LIMITS: SHAPE_LIMITS,
    SHAPES: SHAPES,
    escapeMarkdown: escapeMarkdown,
    inQuotes: inQuotes,
    showAges: showAges,
    ageWords: ageWords,
    staleParts: staleParts,
    stalePartText: stalePartText,
    buildMarkdown: buildMarkdown,
    buildCrmNote: buildCrmNote,
    buildAccountPlan: buildAccountPlan,
    build: build,
    buildBatch: buildBatch,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.AccountBriefReport = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
