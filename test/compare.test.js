// Tests for the brief file and the comparison with an earlier brief: what a
// file holds and never holds, files written to get past the check, and what
// counts as new, gone and unchanged.
const test = require("node:test");
const assert = require("node:assert/strict");
const Compare = require("../compare.js");
const Brief = require("../brief.js");
const Extract = require("../extract.js");
const Verify = require("../verify.js");
const Profile = require("../profile.js");
const Report = require("../report.js");
const Ai = require("../ai.js");
const Sample = require("../sample.js");

const input = { account: Sample.ACCOUNT, offer: Sample.OFFER };
const rules = (sources, account) => Brief.fromRules({ account: account === undefined ? Sample.ACCOUNT : account, offer: Sample.OFFER }, Extract.extract(sources));
const example = rules(Sample.SOURCES);
const exampleText = Compare.toText(example, "2026-12-30");
const parsed = () => JSON.parse(exampleText);
const part = (changes, id) => changes.sections.find((item) => item.id === id);
// The example with three edits: a date moved, a hiring line reworded and a contract line added.
const laterSources = () => {
  const later = Sample.SOURCES.map((source) => ({ name: source.name, text: source.text }));
  later[0].text = later[0].text.replace("want it gone by Q3 2026", "want it gone by Q4 2026") + "\nThey signed a contract renewal with their current vendor in June 2026.";
  later[2].text = later[2].text.replace("We are hiring 25 drivers and two dispatch planners this spring.", "We are hiring 40 drivers this summer.");
  return later;
};
const changesFor = (earlierBrief, nowBrief) => Compare.diff(Compare.fromText(Compare.toText(earlierBrief, "2026-12-30")).brief, Compare.pack(nowBrief, ""));

// ---- What a brief file holds ----

test("a brief file has the format name, version 1 and the brief, and nothing else at the top", () => {
  const file = parsed();
  assert.deepEqual(Object.keys(file), ["format", "version", "brief"]);
  assert.equal(file.format, "account-research-brief-saved-brief");
  assert.equal(file.version, 1);
  assert.deepEqual(Object.keys(file.brief), ["saved", "mode", "account", "sections", "unverified"]);
  assert.equal(file.brief.saved, "2026-12-30");
  assert.equal(file.brief.mode, "rules");
  assert.equal(file.brief.account, Sample.ACCOUNT);
  assert.ok(exampleText.endsWith("}\n"));
});

test("a brief file holds the six sections in order, each with its items and its numbers and dates", () => {
  const file = parsed();
  assert.deepEqual(file.brief.sections.map((item) => item.id), ["company", "signals", "priorities", "people", "questions", "gaps"]);
  assert.deepEqual(file.brief.sections.map((item) => item.items.length), [4, 10, 0, 3, 0, 2]);
  assert.deepEqual(file.brief.sections[1].facts.map((fact) => [fact.label, fact.values.length]), [["Numbers with units", 12], ["Dates", 6]]);
  file.brief.sections.forEach((item) => assert.deepEqual(Object.keys(item), ["id", "items", "facts"]));
  assert.deepEqual(file.brief.sections[1].items[0], { label: "Hiring", text: "", quote: "We are hiring 25 drivers and two dispatch planners this spring.", source: "Company site, About page" });
  assert.deepEqual(file.brief.unverified, []);
});

test("the example brief file is the size the README says", () => {
  assert.equal(Buffer.byteLength(exampleText), 7241);
});

test("a brief file holds no more of the pasted text than the brief shows, and never the offer or the notes", () => {
  // Lines of the example that no rule picks up are in the sources and not in the brief.
  assert.ok(!exampleText.includes("555-0142"));
  assert.ok(!exampleText.includes("brindlemoor.example"));
  assert.ok(!exampleText.includes("Region: Upper Midwest"));
  assert.ok(!exampleText.includes(Sample.OFFER.sell));
  assert.ok(!exampleText.includes(Sample.OFFER.buyers));
  assert.ok(!exampleText.includes("Rules-only brief."));
  assert.ok(!exampleText.includes("characters"));
  // Every quote in the file is a quote the brief shows.
  const shown = Report.buildMarkdown(example);
  parsed().brief.sections.forEach((section) => section.items.forEach((item) => {
    if (item.quote !== "") assert.ok(shown.includes(Report.escapeMarkdown(item.quote, 400)), item.quote);
  }));
});

test("only the named parts of a brief are copied, so nothing else it carries can reach the file", () => {
  const loaded = Object.assign({}, example, { apiKey: "sk-test-0000000000000000-not-a-real-key", secret: "hidden", sourcesText: "full text" });
  loaded.sections = example.sections.map((section) => Object.assign({}, section, { extra: "hidden", items: section.items.map((item) => Object.assign({ extra: "hidden" }, item)) }));
  const text = Compare.toText(loaded, "2026-12-30");
  assert.equal(text, exampleText);
  assert.ok(!text.includes("sk-test"));
  assert.ok(!text.includes("hidden"));
});

test("an AI brief is saved with what was shown apart, without the reasons", () => {
  const sent = [{ name: "Notes", text: "They are migrating off a legacy dispatch system. Call with Teodor Vasska, VP of Revenue Operations." }];
  const brief = Brief.fromAi(input, {
    company: "A distributor.",
    signals: [{ signal: "Replacing dispatch", quote: "They are migrating off a legacy dispatch system.", source: 1 }, { signal: "Made up", quote: "They signed with a rival in May.", source: 1 }],
    priorities: ["Finish the migration."],
    people: [{ name: "Teodor Vasska", role: "VP", quote: "Call with Teodor Vasska, VP of Revenue Operations.", source: 1 }],
    questions: ["Who owns the budget?"],
    gaps: ["No budget."],
  }, sent, Verify);
  const read = Compare.fromText(Compare.toText(brief, "2026-12-30"));
  assert.equal(read.ok, true);
  assert.equal(read.brief.mode, "ai");
  assert.deepEqual(read.brief.unverified, [{ label: "Signal", text: "Made up", quote: "They signed with a rival in May.", source: "" }]);
  assert.deepEqual(read.brief.sections.map((item) => item.items.length), [1, 1, 1, 1, 1, 1]);
});

test("a day that is not a day is saved as no day", () => {
  for (const day of [undefined, null, "", "yesterday", "2026-13-01", "2026-00-10", "2026-12-32", "2026-12-30T10:00", 20261230, "<b>", " 2026-12-30"]) {
    assert.equal(JSON.parse(Compare.toText(example, day)).brief.saved, "", String(day));
  }
});

test("a brief of the wrong shape is saved as an empty brief, not an error", () => {
  for (const value of [null, undefined, {}, "text", { sections: "no" }, { sections: [null, 7, { id: "signals", items: "no", facts: [null, { values: [null] }] }] }]) {
    const read = Compare.fromText(Compare.toText(value, "2026-12-30"));
    assert.equal(read.ok, true);
    assert.equal(read.brief.sections.length, 6);
  }
});

// ---- Reading a file back ----

test("a saved file reads back as the same brief", () => {
  const read = Compare.fromText(exampleText);
  assert.equal(read.ok, true);
  assert.deepEqual(read.brief, parsed().brief);
  assert.deepEqual(read.brief, Compare.pack(example, "2026-12-30"));
});

test("a file with Windows line ends or a byte order mark reads the same", () => {
  assert.deepEqual(Compare.fromText(exampleText.replace(/\n/g, "\r\n")).brief, parsed().brief);
  assert.deepEqual(Compare.fromText("\ufeff" + exampleText).brief, parsed().brief);
});

test("a file with no day reads, and the day stays empty", () => {
  const read = Compare.fromText(Compare.toText(example, ""));
  assert.equal(read.ok, true);
  assert.equal(read.brief.saved, "");
});

test("the largest brief the page can build saves to a file under the cap, and reads back", () => {
  // Three-byte characters, every list full, every text at its cap.
  const wide = (count) => "\u8a08".repeat(count);
  const categories = Extract.normalizeCategories(Array.from({ length: Extract.LIMITS.categories }, (unused, index) => ({ label: "G" + index, terms: ["w" + String.fromCharCode(97 + index) + "x"] })));
  const line = (index) => "w" + String.fromCharCode(97 + (index % 12)) + "x " + wide(230) + " " + index + " drivers in March " + (2000 + index) + ". Dana" + String.fromCharCode(65 + (index % 26)) + " Whitlock, VP of Sales.";
  const sources = Array.from({ length: Extract.LIMITS.sources }, (unused, s) => ({ name: wide(Extract.LIMITS.sourceName), text: Array.from({ length: 60 }, (ignored, index) => line(s * 60 + index)).join("\n") }));
  const big = Brief.fromRules({ account: wide(Extract.LIMITS.account), offer: {} }, Extract.extract(sources, categories));
  assert.equal(big.sections[1].items.length, Extract.LIMITS.signals);
  const text = Compare.toText(big, "2026-12-30");
  assert.ok(Buffer.byteLength(text) < Compare.MAX_BYTES, String(Buffer.byteLength(text)));
  assert.equal(Compare.fromText(text).ok, true);

  const sent = [{ name: wide(Ai.LIMITS.sourceName), text: wide(Ai.LIMITS.quote) + " " + wide(Ai.LIMITS.name) }];
  const reply = {
    company: wide(Ai.LIMITS.company),
    signals: Array.from({ length: Ai.LIMITS.signals }, (unused, index) => ({ signal: wide(Ai.LIMITS.signal - 2) + index, quote: wide(Ai.LIMITS.quote), source: 1 })),
    priorities: Array.from({ length: Ai.LIMITS.priorities }, (unused, index) => wide(Ai.LIMITS.line - 2) + index),
    people: Array.from({ length: Ai.LIMITS.people }, (unused, index) => ({ name: wide(Ai.LIMITS.name), role: wide(Ai.LIMITS.role - 2) + index, quote: index % 2 ? wide(Ai.LIMITS.quote) : wide(Ai.LIMITS.quote - 1), source: 1 })),
    questions: Array.from({ length: Ai.LIMITS.questions }, (unused, index) => wide(Ai.LIMITS.line - 2) + index),
    gaps: Array.from({ length: Ai.LIMITS.gaps }, (unused, index) => wide(Ai.LIMITS.line - 2) + index),
  };
  const bigAi = Brief.fromAi({ account: wide(Ai.LIMITS.account), offer: {} }, reply, sent, Verify);
  assert.ok(bigAi.unverified.items.length > 0);
  const aiText = Compare.toText(bigAi, "2026-12-30");
  assert.ok(Buffer.byteLength(aiText) < Compare.MAX_BYTES, String(Buffer.byteLength(aiText)));
  const read = Compare.fromText(aiText);
  assert.equal(read.ok, true);
  // Nothing the brief shows was cut to fit the file.
  assert.equal(read.brief.sections[1].items.length + read.brief.unverified.length, Ai.LIMITS.signals + Ai.LIMITS.people - read.brief.sections[3].items.length);
  assert.equal(read.brief.sections[0].items[0].text, reply.company);
});

test("text is cleaned on the way into a file, and cleaning it twice changes nothing", () => {
  const messy = ["  two   spaces\tand\na break  ", "zero\u200bwidth\u202eflip", "\u0000nul\u0007bell", "x".repeat(900) + " end", "\ud83d\ude00".repeat(400), "a".repeat(699) + "\ud83d\ude00", "tail " + " ".repeat(800)];
  messy.forEach((value) => {
    const once = Compare.clean(value, 700);
    assert.equal(Compare.clean(once, 700), once);
    assert.ok(once.length <= 700);
    assert.doesNotMatch(once, /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]|^\s|\s$|\s\s/);
    const brief = Compare.fromText(Compare.toText({ account: "", mode: "rules", sections: [{ id: "company", items: [{ label: "", text: value, quote: value, source: value }], facts: [] }] }, ""));
    assert.equal(brief.ok, true);
  });
  assert.equal(Compare.clean("a".repeat(699) + "\ud83d\ude00", 700), "a".repeat(699));
});

// ---- Files that are refused ----

const NOT = Compare.NOT_BRIEF;
const BAD = Compare.BAD_VALUE;
const change = (edit) => {
  const file = parsed();
  edit(file);
  return JSON.stringify(file);
};
const item = (over) => Object.assign({ label: "", text: "t", quote: "", source: "" }, over);
const refused = {
  "an empty file": ["", NOT],
  "plain words": ["They are hiring.", NOT],
  "the Markdown download": [Report.buildMarkdown(example), NOT],
  "a profile file": [Profile.toText({ sell: "a", buyers: "b", signalWords: Extract.defaultCategories() }), NOT],
  "JSON that is a list": ["[]", NOT],
  "JSON that is a number": ["7", NOT],
  "JSON that is null": ["null", NOT],
  "JSON cut short": [exampleText.slice(0, 500), NOT],
  "two files joined": [exampleText + exampleText, NOT],
  "another format name": [change((file) => (file.format = "something-else")), NOT],
  "the format name in other capitals": [change((file) => (file.format = file.format.toUpperCase())), NOT],
  "no format name": [change((file) => delete file.format), NOT],
  "no version": [change((file) => delete file.version), NOT],
  "version 0": [change((file) => (file.version = 0)), NOT],
  "a version written as text": [change((file) => (file.version = "1")), NOT],
  "a version that is not whole": [change((file) => (file.version = 0.5)), NOT],
  "a newer version": [change((file) => (file.version = 2)), Compare.NEWER],
  "an extra part at the top": [change((file) => (file.extra = 1)), NOT],
  "no brief": [change((file) => delete file.brief), NOT],
  "a brief that is a list": [change((file) => (file.brief = [])), BAD],
  "a brief that is text": [change((file) => (file.brief = "brief")), BAD],
  "an extra part in the brief": [change((file) => (file.brief.sources = [{ name: "a", text: "pasted" }])), BAD],
  "a key in the brief": [change((file) => (file.brief.apiKey = "sk-test-0000000000000000-not-a-real-key")), BAD],
  "a missing part in the brief": [change((file) => delete file.brief.unverified), BAD],
  "a mode it does not know": [change((file) => (file.brief.mode = "other")), BAD],
  "a mode that is a list": [change((file) => (file.brief.mode = ["rules"])), BAD],
  "a day that is not a day": [change((file) => (file.brief.saved = "2026-13-40")), BAD],
  "a day with markup": [change((file) => (file.brief.saved = "<img src=x>")), BAD],
  "a day that is a number": [change((file) => (file.brief.saved = 20261230)), BAD],
  "an account that is a number": [change((file) => (file.brief.account = 7)), BAD],
  "an account that is too long": [change((file) => (file.brief.account = "a".repeat(121))), BAD],
  "an account with a line break": [change((file) => (file.brief.account = "a\nb")), BAD],
  "an account with a hidden direction mark": [change((file) => (file.brief.account = "a\u202eb")), BAD],
  "an account with a space at the end": [change((file) => (file.brief.account = "a ")), BAD],
  "sections that are not a list": [change((file) => (file.brief.sections = {})), BAD],
  "five sections": [change((file) => file.brief.sections.pop()), BAD],
  "seven sections": [change((file) => file.brief.sections.push({ id: "extra", items: [], facts: [] })), BAD],
  "sections in another order": [change((file) => file.brief.sections.reverse()), BAD],
  "the same section twice": [change((file) => (file.brief.sections[1] = file.brief.sections[0])), BAD],
  "a section with another name": [change((file) => (file.brief.sections[0].id = "__proto__")), BAD],
  "a section that is null": [change((file) => (file.brief.sections[2] = null)), BAD],
  "a section with an extra part": [change((file) => (file.brief.sections[0].note = "n")), BAD],
  "a section with no facts": [change((file) => delete file.brief.sections[0].facts), BAD],
  "items that are not a list": [change((file) => (file.brief.sections[0].items = "items")), BAD],
  "too many items": [change((file) => (file.brief.sections[0].items = Array.from({ length: 41 }, () => item()))), BAD],
  "an item that is text": [change((file) => (file.brief.sections[0].items = ["text"])), BAD],
  "an item that is a list": [change((file) => (file.brief.sections[0].items = [[]])), BAD],
  "an item with an extra part": [change((file) => (file.brief.sections[0].items = [item({ html: "<b>" })])), BAD],
  "an item with a part missing": [change((file) => delete file.brief.sections[0].items[0].source), BAD],
  "an item whose text is a number": [change((file) => (file.brief.sections[0].items = [item({ text: 7 })])), BAD],
  "an item whose text is null": [change((file) => (file.brief.sections[0].items = [item({ text: null })])), BAD],
  "an item whose text is an object": [change((file) => (file.brief.sections[0].items = [item({ text: { toString: "x" } })])), BAD],
  "an item whose text is too long": [change((file) => (file.brief.sections[0].items = [item({ text: "a".repeat(701) })])), BAD],
  "an item whose quote is too long": [change((file) => (file.brief.sections[0].items = [item({ quote: "a".repeat(401) })])), BAD],
  "an item whose label is too long": [change((file) => (file.brief.sections[0].items = [item({ label: "a".repeat(61) })])), BAD],
  "an item whose source is too long": [change((file) => (file.brief.sections[0].items = [item({ source: "a".repeat(81) })])), BAD],
  "an item with a control character": [change((file) => (file.brief.sections[0].items = [item({ quote: "a\u0000b" })])), BAD],
  "an item with a tab": [change((file) => (file.brief.sections[0].items = [item({ text: "a\tb" })])), BAD],
  "an item with two spaces in a row": [change((file) => (file.brief.sections[0].items = [item({ text: "a  b" })])), BAD],
  "an item with a zero-width mark": [change((file) => (file.brief.sections[0].items = [item({ text: "a\u200bb" })])), BAD],
  "facts that are not a list": [change((file) => (file.brief.sections[1].facts = null)), BAD],
  "too many fact lines": [change((file) => (file.brief.sections[1].facts = Array.from({ length: 5 }, () => ({ label: "l", values: [] })))), BAD],
  "a fact with an extra part": [change((file) => (file.brief.sections[1].facts[0].extra = 1)), BAD],
  "a fact whose values are not a list": [change((file) => (file.brief.sections[1].facts[0].values = "v")), BAD],
  "too many values": [change((file) => (file.brief.sections[1].facts[0].values = Array.from({ length: 41 }, () => ({ text: "1", source: "s" })))), BAD],
  "a value with an extra part": [change((file) => (file.brief.sections[1].facts[0].values[0].extra = 1)), BAD],
  "a value that is too long": [change((file) => (file.brief.sections[1].facts[0].values[0].text = "1".repeat(121))), BAD],
  "a value that is a number": [change((file) => (file.brief.sections[1].facts[0].values[0].text = 420)), BAD],
  "what was shown apart is not a list": [change((file) => (file.brief.unverified = { items: [] })), BAD],
  "an item shown apart with a reason added": [change((file) => (file.brief.unverified = [item({ reason: "r" })])), BAD],
  "a part named __proto__ at the top": [exampleText.replace('"format"', '"__proto__": {"polluted": true}, "format"'), NOT],
  "a part named __proto__ in the brief": [exampleText.replace('"saved"', '"__proto__": {"polluted": true}, "saved"'), BAD],
  "a part named __proto__ in an item": [exampleText.replace('"label": "Hiring"', '"__proto__": {"polluted": true}, "label": "Hiring"'), BAD],
  "a part named constructor in a section": [exampleText.replace('"id": "company"', '"constructor": {"prototype": {"polluted": true}}, "id": "company"'), BAD],
};
for (const [name, [text, message]] of Object.entries(refused)) {
  test(`a file that is not a clean brief file is refused whole: ${name}`, () => {
    const read = Compare.fromText(text);
    assert.deepEqual(read, { ok: false, message });
    assert.equal({}.polluted, undefined);
    assert.equal([].polluted, undefined);
  });
}

test("a value that is not text is refused as not a brief file", () => {
  for (const value of [null, undefined, 7, {}, [], true, Buffer.from(exampleText)]) assert.deepEqual(Compare.fromText(value), { ok: false, message: NOT });
});

test("a file over the cap is refused before it is parsed", () => {
  assert.equal(Compare.MAX_BYTES, 128 * 1024);
  const real = JSON.parse;
  let calls = 0;
  JSON.parse = function () {
    calls++;
    return real.apply(JSON, arguments);
  };
  try {
    assert.deepEqual(Compare.fromText(exampleText + " ".repeat(Compare.MAX_BYTES)), { ok: false, message: Compare.TOO_BIG });
    assert.equal(calls, 0);
    assert.equal(Compare.fromText(exampleText + " ".repeat(Compare.MAX_BYTES - exampleText.length)).ok, true);
    assert.equal(calls, 1);
  } finally {
    JSON.parse = real;
  }
});

test("a deeply nested or very wide file is refused without trouble", () => {
  assert.equal(Compare.fromText("[".repeat(50000) + "]".repeat(50000)).ok, false);
  assert.equal(Compare.fromText(change((file) => (file.brief.sections[0].items = Array.from({ length: 3000 }, () => item())))).ok, false);
});

test("every refusal is fixed text that repeats nothing from the file", () => {
  const marker = "ZZ-from-the-file-ZZ";
  const texts = [marker, '{"format":"' + marker + '"}', change((file) => (file.brief.account = marker + "\n")), change((file) => (file.brief[marker] = marker)), change((file) => (file.version = 9))];
  texts.forEach((text) => {
    const read = Compare.fromText(text);
    assert.equal(read.ok, false);
    assert.ok([Compare.NOT_BRIEF, Compare.BAD_VALUE, Compare.NEWER, Compare.TOO_BIG].includes(read.message));
    assert.ok(!read.message.includes(marker));
  });
});

test("markup and Markdown in a file are kept as plain text, as in any brief", () => {
  const hostile = '<img src=x onerror=alert(1)> [link](https://bad.example) **bold**';
  const text = change((file) => (file.brief.sections[0].items = [item({ text: hostile, quote: hostile, label: "<b>", source: "<i>" })]));
  const read = Compare.fromText(text);
  assert.equal(read.ok, true);
  assert.equal(read.brief.sections[0].items[0].text, hostile);
});

test("what is read is a fresh copy with only the known parts", () => {
  const read = Compare.fromText(exampleText).brief;
  assert.deepEqual(Object.keys(read), ["saved", "mode", "account", "sections", "unverified"]);
  read.sections.forEach((section) => {
    assert.deepEqual(Object.keys(section), ["id", "items", "facts"]);
    section.items.forEach((entry) => assert.deepEqual(Object.keys(entry), ["label", "text", "quote", "source"]));
  });
});

// ---- What changed ----

test("a brief compared with itself has nothing new, nothing gone and everything unchanged", () => {
  const changes = changesFor(example, example);
  assert.deepEqual(changes.totals, { added: 0, gone: 0, same: 37 });
  assert.deepEqual(changes.sections.map((item) => item.id), ["company", "signals", "priorities", "people", "questions", "gaps", "unverified"]);
  assert.deepEqual(changes.sections.map((item) => item.same.length), [4, 28, 0, 3, 0, 2, 0]);
  assert.equal(changes.saved, "2026-12-30");
  assert.equal(changes.otherAccount, false);
  assert.deepEqual([changes.earlierMode, changes.mode], ["rules", "rules"]);
});

test("the example with three edits shows the figures the README gives", () => {
  const changes = changesFor(example, rules(laterSources()));
  assert.deepEqual(changes.totals, { added: 6, gone: 5, same: 32 });
  assert.deepEqual(changes.sections.map((item) => [item.id, item.added.length, item.gone.length, item.same.length]), [
    ["company", 0, 0, 4],
    ["signals", 6, 4, 24],
    ["priorities", 0, 0, 0],
    ["people", 0, 0, 3],
    ["questions", 0, 0, 0],
    ["gaps", 0, 1, 1],
    ["unverified", 0, 0, 0],
  ]);
  const signals = part(changes, "signals");
  assert.deepEqual(signals.added.map((entry) => entry.label + ": " + (entry.quote || entry.text)), [
    "Hiring: We are hiring 40 drivers this summer.",
    "Migration: They are migrating off a legacy dispatch system and want it gone by Q4 2026.",
    "Contract: They signed a contract renewal with their current vendor in June 2026.",
    "Numbers with units: 40 drivers",
    "Dates: Q4 2026",
    "Dates: June 2026",
  ]);
  assert.deepEqual(signals.gone.map((entry) => entry.label + ": " + (entry.quote || entry.text)), [
    "Hiring: We are hiring 25 drivers and two dispatch planners this spring.",
    "Migration: They are migrating off a legacy dispatch system and want it gone by Q3 2026.",
    "Numbers with units: 25 drivers",
    "Dates: Q3 2026",
  ]);
  assert.deepEqual(part(changes, "gaps").gone.map((entry) => entry.text), ['No sentence with a "Contract" word.']);
});

test("new items come in the order of the brief shown now, and gone items in the order of the earlier one", () => {
  const before = rules([{ name: "Notes", text: "They are hiring ten planners.\nThey raised money.\nThey opened a new office." }]);
  const now = rules([{ name: "Notes", text: "They launched a new product.\nThey raised money.\nThey are moving to a new platform." }]);
  const signals = part(changesFor(before, now), "signals");
  assert.deepEqual(signals.added.map((entry) => entry.quote), ["They launched a new product.", "They are moving to a new platform.", "They are moving to a new platform."]);
  assert.deepEqual(signals.added.map((entry) => entry.label), ["Launch", "Migration", "Tools"]);
  assert.deepEqual(signals.gone.map((entry) => entry.quote), ["They are hiring ten planners.", "They opened a new office."]);
  assert.deepEqual(signals.same.map((entry) => entry.quote), ["They raised money."]);
});

test("renaming a source does not make its lines look new, and capitals do not either", () => {
  const before = rules([{ name: "Notes", text: "They are hiring ten planners." }]);
  const renamed = rules([{ name: "Call notes", text: "THEY ARE HIRING TEN PLANNERS." }]);
  const signals = part(changesFor(before, renamed), "signals");
  assert.deepEqual([signals.added.length, signals.gone.length, signals.same.length], [0, 0, 1]);
  // The unchanged item is shown as it stands in the brief shown now.
  assert.deepEqual(signals.same[0], { label: "Hiring", text: "", quote: "THEY ARE HIRING TEN PLANNERS.", source: "Call notes" });
});

test("one changed word makes an item new and its older wording gone", () => {
  const before = rules([{ name: "Notes", text: "They are hiring ten planners." }]);
  const now = rules([{ name: "Notes", text: "They are hiring two planners." }]);
  const signals = part(changesFor(before, now), "signals");
  assert.deepEqual([signals.added.length, signals.gone.length, signals.same.length], [1, 1, 0]);
});

test("the same line in two groups is two items, and the same item twice is counted once", () => {
  const twice = rules([{ name: "A", text: "They are hiring ten planners." }, { name: "B", text: "They are hiring ten planners." }]);
  const once = rules([{ name: "A", text: "They are hiring ten planners." }]);
  const changes = changesFor(twice, once);
  assert.deepEqual(changes.totals, { added: 0, gone: 0, same: part(changes, "signals").same.length + part(changes, "gaps").same.length });
  assert.equal(part(changes, "signals").same.filter((entry) => entry.label === "Hiring").length, 1);
});

test("a different account name is reported, and an unnamed brief compares like any other", () => {
  assert.equal(changesFor(example, rules(Sample.SOURCES, "Another name")).otherAccount, true);
  assert.equal(changesFor(rules(Sample.SOURCES, ""), rules(Sample.SOURCES, "")).otherAccount, false);
  assert.equal(changesFor(example, rules(Sample.SOURCES, "Another name")).account, Sample.ACCOUNT);
});

test("an AI brief compared with a rules-only one says both kinds, and what was shown apart is compared too", () => {
  const sent = [{ name: "Notes", text: "They are migrating off a legacy dispatch system." }];
  const reply = (quote) => ({ company: "A distributor.", signals: [{ signal: "Replacing dispatch", quote: "They are migrating off a legacy dispatch system.", source: 1 }, { signal: "Made up", quote, source: 1 }], priorities: [], people: [], questions: [], gaps: [] });
  const first = Brief.fromAi(input, reply("They signed with a rival in May."), sent, Verify);
  const second = Brief.fromAi(input, reply("They signed with a rival in June."), sent, Verify);
  const changes = changesFor(first, second);
  assert.deepEqual([changes.earlierMode, changes.mode], ["ai", "ai"]);
  const apart = part(changes, "unverified");
  assert.deepEqual([apart.added.length, apart.gone.length, apart.same.length], [1, 1, 0]);
  assert.deepEqual(part(changes, "signals").same.map((entry) => entry.text), ["Replacing dispatch"]);
  const mixed = changesFor(example, second);
  assert.deepEqual([mixed.earlierMode, mixed.mode], ["rules", "ai"]);
});

test("an item named like a built-in part of an object is compared like any other", () => {
  const brief = (text) => ({ account: "", mode: "rules", sections: [{ id: "gaps", items: [{ label: "", text, quote: "", source: "" }], facts: [] }] });
  const changes = changesFor(brief("__proto__"), brief("constructor"));
  assert.deepEqual(part(changes, "gaps").added.map((entry) => entry.text), ["constructor"]);
  assert.deepEqual(part(changes, "gaps").gone.map((entry) => entry.text), ["__proto__"]);
  assert.deepEqual(part(changesFor(brief("__proto__"), brief("__proto__")), "gaps").same.map((entry) => entry.text), ["__proto__"]);
});

test("comparing changes neither brief", () => {
  const earlier = Compare.fromText(exampleText).brief;
  const now = Compare.pack(rules(laterSources()), "");
  const copies = [JSON.stringify(earlier), JSON.stringify(now)];
  Compare.diff(earlier, now);
  assert.deepEqual([JSON.stringify(earlier), JSON.stringify(now)], copies);
});
