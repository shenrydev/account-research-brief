// Tests for the Markdown text of a brief, and for the escaping that keeps
// pasted text and model text from adding Markdown, markup or links.
const test = require("node:test");
const assert = require("node:assert/strict");
const Report = require("../report.js");
const Brief = require("../brief.js");
const Extract = require("../extract.js");
const Verify = require("../verify.js");
const Sample = require("../sample.js");

const esc = Report.escapeMarkdown;
const exampleBrief = Brief.fromRules({ account: Sample.ACCOUNT, offer: Sample.OFFER }, Extract.extract(Sample.SOURCES));
const example = Report.buildMarkdown(exampleBrief);
const rules = (account, sources, offer) => Report.buildMarkdown(Brief.fromRules({ account, offer: offer || {} }, Extract.extract(sources)));

// ---- Escaping ----

const escapes = [
  ["plain words stay as they are", "Plain words, 40% and $5.", "Plain words, 40% and $5."],
  ["a star", "*bold*", "\\*bold\\*"],
  ["an underscore", "_em_", "\\_em\\_"],
  ["a backtick", "`code`", "\\`code\\`"],
  ["a bar", "a | b", "a \\| b"],
  ["a hash", "# Heading", "\\# Heading"],
  ["brackets", "[text](target)", "\\[text\\](target)"],
  ["an image mark", "![alt](x)", "\\!\\[alt\\](x)"],
  ["a tilde", "~~gone~~", "\\~\\~gone\\~\\~"],
  ["a backslash", "a\\b", "a\\\\b"],
  ["an angle bracket", "<b>bold</b>", "&lt;b&gt;bold&lt;/b&gt;"],
  ["an ampersand", "a &amp; b", "a &amp;amp; b"],
  ["a script tag", "<script>alert(1)</script>", "&lt;script&gt;alert(1)&lt;/script&gt;"],
  ["a web address", "see https://bad.example/x", "see https\\://bad.example/x"],
  ["a bare www address", "www.bad.example", "www\\.bad.example"],
  ["a mail address scheme", "mailto:a@b.example", "mailto\\:a@<!-- -->b.example"],
  ["a leading dash", "- item", "\\- item"],
  ["a leading plus", "+ item", "\\+ item"],
  ["a leading equals", "=SUM(A1)", "\\=SUM(A1)"],
  ["a leading number and dot", "1. item", "\\1. item"],
  ["a line break", "one\ntwo\r\nthree", "one two three"],
  ["a control character", "a\u0000b\u0007c", "a b c"],
  ["a line separator", "a\u2028b\u2029c", "a b c"],
  ["spare space", "  a   b  ", "a b"],
];
for (const [name, input, expected] of escapes) {
  test(`escaping: ${name}`, () => {
    assert.equal(esc(input), expected);
  });
}

test("escaping turns nothing, a number and an object into text", () => {
  assert.equal(esc(null), "");
  assert.equal(esc(undefined), "");
  assert.equal(esc(42), "42");
  assert.equal(esc({}), "\\[object Object\\]");
});

test("a long value is cut, without splitting a character in two", () => {
  assert.equal(esc("x".repeat(500)).length, 403);
  assert.equal(esc("x".repeat(9) + "\ud83d\ude00", 10), "x".repeat(9) + "...");
  assert.equal(esc("abcdef", 3), "abc...");
});

test("an escaped value can never start a new line, a heading or a list", () => {
  for (const value of ["\n# Title", "\n- item", "\n\n> quote", "\r\n1. one", "a\n| b | c |"]) {
    assert.doesNotMatch(esc(value), /\n/);
    assert.doesNotMatch(esc(value), /^(#|-|>|\d+\.)\s/);
  }
});

// ---- The brief as Markdown ----

test("the Markdown starts with the title and the account name", () => {
  assert.equal(example.split("\n")[0], "# Account Research Brief: Brindlemoor Cold Chain (made-up example)");
});

test("with no account name the title stands alone", () => {
  assert.equal(rules("", [{ name: "Notes", text: "They are hiring." }]).split("\n")[0], "# Account Research Brief");
});

test("the Markdown has the six section headings in order, and no other second-level heading", () => {
  assert.deepEqual(example.match(/^## .*$/gm), [
    "## What the company does",
    "## Signals found in the pasted text",
    "## Likely priorities",
    "## People and roles mentioned",
    "## Open questions to ask on a first call",
    "## What is not in the sources",
  ]);
});

test("the Markdown says which mode made it and names every source with its length", () => {
  assert.match(example, /^_Rules-only brief\. .*Nothing was sent anywhere.*_$/m);
  assert.match(example, /^\*\*Sources:\*\* Rep notes \(430 characters\); CRM row \(266 characters\); Company site, About page \(270 characters\); Press release \(343 characters\)$/m);
});

test("the Markdown carries the offer when there is one, and leaves it out when there is not", () => {
  assert.match(example, /^\*\*What I sell:\*\* Route planning software/m);
  assert.match(example, /^\*\*Who I sell to:\*\* Operations and revenue leaders/m);
  assert.doesNotMatch(rules("A", [{ name: "Notes", text: "They are hiring." }]), /What I sell|Who I sell to/);
});

test("a signal is written with its group, its quote and its source", () => {
  assert.ok(example.includes('- **Hiring:** \n  - "We are hiring 25 drivers and two dispatch planners this spring." (Company site, About page)'));
});

test("a person is written with name and title, then the quote and its source", () => {
  assert.ok(example.includes('- Teodor Vasska, VP of Revenue Operations\n  - "Call with Teodor Vasska, VP of Revenue Operations, on March 3, 2026." (Rep notes)'));
});

test("numbers and dates are each one line", () => {
  assert.match(example, /^\*\*Numbers with units:\*\* 3 hours \(Rep notes\); 9% \(Rep notes\); \$50,000 \(Rep notes\); /m);
  assert.match(example, /^\*\*Dates:\*\* March 3, 2026 \(Rep notes\); Q3 2026 \(Rep notes\); /m);
});

test("the judgement sections say they need a model or a person, and hold no list", () => {
  const priorities = example.slice(example.indexOf("## Likely priorities"), example.indexOf("## People and roles"));
  assert.match(priorities, /_Needs a model or a person\./);
  assert.doesNotMatch(priorities, /^- /m);
});

test("the Markdown ends by saying nothing was fetched or looked up", () => {
  assert.match(example, /\n---\n\nBuilt only from pasted text\. Nothing was fetched or looked up\.\n$/);
});

test("an empty section says nothing was found", () => {
  const text = rules("A", [{ name: "Notes", text: "They are hiring." }]);
  const people = text.slice(text.indexOf("## People and roles"), text.indexOf("## Open questions"));
  assert.match(people, /Nothing found\./);
});

test("with nothing pasted the Markdown says there is no brief", () => {
  assert.equal(rules("Vellacourt", []), "# Account Research Brief: Vellacourt\n\nNothing was pasted, so there is no brief.\n");
});

test("the Markdown has no long dash and no trailing spaces that would matter", () => {
  assert.ok(!example.includes(String.fromCharCode(0x2014)) && !example.includes(String.fromCharCode(0x2013)));
});

test("the same brief always gives the same Markdown", () => {
  assert.equal(Report.buildMarkdown(exampleBrief), example);
});

test("the download has one fixed name", () => {
  assert.equal(Report.FILE_NAME, "account-research-brief.md");
});

// ---- Hostile text ----

const hostile = [
  "They are hiring. # Fake heading",
  "They are hiring [a link](https://bad.example) now.",
  "They are hiring <script>alert(1)</script> now.",
  "They are hiring ![img](https://bad.example/x.png) now.",
  "They are hiring | a | table | row |",
  "They are hiring **loudly** and `quietly`.",
  "They are hiring. <!-- comment --> <iframe src=x>",
  "They are hiring, see www.bad.example today.",
];
for (const text of hostile) {
  test(`hostile source text cannot add Markdown or markup: ${text}`, () => {
    const out = rules("Acct", [{ name: "Notes", text }]);
    assert.doesNotMatch(out, /<[a-z!\/]/i);
    assert.doesNotMatch(out, /\]\(https?:\/\//);
    assert.doesNotMatch(out, /(^|[^\\])https?:\/\//);
    assert.equal(out.match(/^## /gm).length, 6);
    assert.equal(out.match(/^# /gm).length, 1);
    assert.doesNotMatch(out, /(^|[^\\*])\*\*loudly/);
  });
}

test("a hostile account name, source name and offer are escaped too", () => {
  const out = rules("# <b>Acct</b> [x](https://bad.example)", [{ name: "<i>Notes</i> | x", text: "They are hiring." }], { sell: "**Bold** <u>claims</u>", buyers: "`code`\n# Heading" });
  assert.doesNotMatch(out, /<[a-z\/]/i);
  assert.equal(out.match(/^# /gm).length, 1);
  assert.equal(out.match(/^## /gm).length, 6);
  assert.match(out, /^# Account Research Brief: \\# &lt;b&gt;Acct&lt;\/b&gt; \\\[x\\\]\(https\\:\/\/bad\.example\)$/m);
  assert.match(out, /&lt;i&gt;Notes&lt;\/i&gt; \\\| x/);
});

test("an AI brief writes what was not found under its own heading, with the reason on each", () => {
  const sent = [{ name: "Notes", text: "They are migrating off a legacy dispatch system." }];
  const result = {
    company: "A distributor.",
    signals: [
      { signal: "Migration", quote: "They are migrating off a legacy dispatch system.", source: 1 },
      { signal: "Contract", quote: "They signed a three year contract in May.", source: 1 },
    ],
    priorities: ["Finish the migration."],
    people: [],
    questions: ["Who owns it?"],
    gaps: ["No budget."],
  };
  const out = Report.buildMarkdown(Brief.fromAi({ account: "Acct", offer: {} }, result, sent, Verify));
  assert.match(out, /^_AI brief\. A model wrote this/m);
  assert.deepEqual(out.match(/^### .*$/gm), ["### Not found in your sources"]);
  const apart = out.slice(out.indexOf("### Not found in your sources"), out.indexOf("## Likely priorities"));
  assert.match(apart, /They may be made up\. Do not rely on them\./);
  assert.ok(apart.includes('- **Signal:** Contract\n  - "They signed a three year contract in May."\n  - Not found in your sources.'));
  const found = out.slice(out.indexOf("## Signals found"), out.indexOf("### Not found"));
  assert.ok(found.includes('- Migration\n  - "They are migrating off a legacy dispatch system." (Notes)'));
  assert.doesNotMatch(found, /three year contract/);
});

test("hostile text from a model is escaped in the Markdown, found or not", () => {
  const sent = [{ name: "Notes", text: "They are migrating off a legacy dispatch system." }];
  const result = {
    company: "<script>alert(1)</script> # Heading",
    signals: [{ signal: "[x](https://bad.example)", quote: "<img src=x onerror=alert(1)> not in the text", source: 1 }],
    priorities: ["**bold** [link](javascript:alert(1))"],
    people: [],
    questions: ["=HYPERLINK(\"https://bad.example\")"],
    gaps: ["| a | b |"],
  };
  const out = Report.buildMarkdown(Brief.fromAi({ account: "Acct", offer: {} }, result, sent, Verify));
  assert.doesNotMatch(out, /<[a-z\/]/i);
  assert.doesNotMatch(out, /(^|[^\\])https?:\/\//);
  assert.doesNotMatch(out, /\]\((https?|javascript):/);
  assert.equal(out.match(/^## /gm).length, 6);
  assert.ok(out.includes("- \\=HYPERLINK"));
});

// ---- One pair of quote marks ----

test("a quote gets one quote mark at each end, and a mark the text already has is not doubled", () => {
  const q = Report.inQuotes;
  assert.equal(q("They are hiring."), '"They are hiring."');
  assert.equal(q('"We are growing," said the founder.'), '"We are growing," said the founder."');
  assert.equal(q('The founder said "we are growing."'), '"The founder said "we are growing."');
  assert.equal(q('"We are growing."'), '"We are growing."');
  assert.equal(q("\u201cWe are growing.\u201d"), "\u201cWe are growing.\u201d");
  assert.equal(q("\u201eWir wachsen.\u201c"), "\u201eWir wachsen.\u201c");
  // A single mark such as an apostrophe is not a quote mark for this.
  assert.equal(q("'Tis the season"), "\"'Tis the season\"");
  assert.equal(q('"'), '"');
  assert.equal(q(""), "");
});

test("the Markdown shows one quote mark, not two, when a sentence starts or ends with its own", () => {
  const text = rules("", [{ name: "Press", text: '"We are hiring 60 drivers," said Dana Whitlock, VP of Sales.\nThe COO said "we raised money."' }]);
  assert.ok(text.includes('- "We are hiring 60 drivers," said Dana Whitlock, VP of Sales." (Press)'), text);
  assert.ok(text.includes('- "The COO said "we raised money." (Press)'), text);
  assert.doesNotMatch(text, /""/);
  assert.doesNotMatch(example, /""/);
});

test("the text of a quote is left as it stands: only the marks added around it change", () => {
  const quote = '"We are hiring 60 drivers," said Dana Whitlock, VP of Sales.';
  const brief = Brief.fromRules({ account: "", offer: {} }, Extract.extract([{ name: "Press", text: quote }]));
  const kept = brief.sections.find((part) => part.id === "signals").items[0].quote;
  assert.equal(kept, quote);
  assert.equal(Verify.check(kept, Verify.prepare([{ name: "Press", text: quote }]), 0).found, true);
  Report.buildMarkdown(brief);
  assert.equal(brief.sections.find((part) => part.id === "signals").items[0].quote, quote);
});
