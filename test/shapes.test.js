// Tests for the two shorter shapes of a brief, the CRM note and the account
// plan, for the one file that holds a batch of accounts, and for outputs
// made before these existed still coming out the same.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Extract = require("../extract.js");
const Brief = require("../brief.js");
const Report = require("../report.js");
const Compare = require("../compare.js");
const Profile = require("../profile.js");
const Verify = require("../verify.js");
const Ai = require("../ai.js");
const Sample = require("../sample.js");

const TODAY = "2026-12-31";
const offer = Sample.OFFER;
const rulesBrief = (account, sources, limit, order) =>
  Brief.stamp(Brief.fromRules({ account, offer }, Extract.extract(sources, null, { dateOrder: order || "" })), TODAY, limit === undefined ? "180" : limit);
const first = () => rulesBrief(Sample.ACCOUNT, Sample.SOURCES);
const second = () => rulesBrief(Sample.SECOND.ACCOUNT, Sample.SECOND.SOURCES);
const nothing = () => rulesBrief("Empty Co", [{ name: "Notes", text: "" }]);
const undated = (list) => list.map((source) => ({ name: source.name, text: source.text }));

// An AI brief about the example, from a stand-in reply: two quotes that are
// in the sources, one that is made up, and one person who is in no source.
const MADE_UP = "They signed a three year contract with a rival in May.";
const sent = Ai.sourceFields(Extract.cleanSources(Sample.SOURCES), [0, 1, 2, 3]);
const reply = () => ({
  company: "A regional distributor of chilled and frozen food.",
  signals: [
    { signal: "Replacing the dispatch system", quote: "They are migrating off a legacy dispatch system and want it gone by Q3 2026.", source: 1 },
    { signal: "Locked into a rival", quote: MADE_UP, source: 1 },
    { signal: "New funding", quote: "the company raised $12 million in a series b round", source: 4 },
  ],
  priorities: ["Finish the dispatch migration before Q3 2026.", "Plan routes for the added trucks.", "Cut late deliveries.", "A fourth priority."],
  people: [
    { name: "Teodor Vasska", role: "VP of Revenue Operations", quote: "Call with Teodor Vasska, VP of Revenue Operations, on March 3, 2026.", source: 1 },
    { name: "Ansel Drummock", role: "Chief Executive", quote: "Budget owner is unclear.", source: 1 },
  ],
  questions: ["Who signs off on route planning software?"],
  gaps: ["No current supplier is named."],
});
const aiBrief = (over) => {
  const brief = Brief.fromAi({ account: Sample.ACCOUNT, offer }, Object.assign(reply(), over || {}), sent, Verify);
  Brief.setDates(brief, Sample.SOURCES.map((source) => source.date || ""));
  return Brief.stamp(brief, TODAY, "180");
};

// A small hash, so a long text made before this change can be pinned in a line.
function fnv(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16);
}

// ---- What was made before still comes out the same ----

test("the example's Markdown, with no dates on its sources, is the text version 0.2.0 made", () => {
  const brief = Brief.fromRules({ account: Sample.ACCOUNT, offer }, Extract.extract(undated(Sample.SOURCES)));
  const markdown = Report.buildMarkdown(brief);
  assert.deepEqual([markdown.length, fnv(markdown)], [4175, "f9c6bae0"]);
  // The same once ages are worked out, as the page does, with nothing typed.
  const stamped = Report.buildMarkdown(Brief.stamp(brief, TODAY, ""));
  assert.deepEqual([stamped.length, fnv(stamped)], [4175, "f9c6bae0"]);
});

test("the example's brief file is the file version 0.2.0 saved, byte for byte, dates or no dates", () => {
  for (const sources of [undated(Sample.SOURCES), Sample.SOURCES]) {
    const text = Compare.toText(Brief.stamp(Brief.fromRules({ account: Sample.ACCOUNT, offer }, Extract.extract(sources)), TODAY, "180"), "2026-12-30");
    assert.deepEqual([text.length, fnv(text)], [7241, "fbab12f2"]);
    const read = Compare.fromText(text);
    assert.equal(read.ok, true);
    assert.equal(Compare.diff(read.brief, Compare.pack(first(), "")).totals.same, 37);
  }
});

test("a brief file holds no date of a source, no age and no number of days", () => {
  const text = Compare.toText(first(), TODAY);
  assert.doesNotMatch(text, /"date"|"days"|"stale"|"freshness"|303|324|"limit"/);
  assert.equal(Compare.fromText(text).ok, true);
});

test("the request body for the example is the body version 0.2.0 built, for both providers, dates or no dates", () => {
  const input = { account: Sample.ACCOUNT, sell: offer.sell, buyers: offer.buyers };
  const expected = { anthropic: [6152, "6300efff"], openai: [4127, "4a0ea37"] };
  for (const sources of [undated(Sample.SOURCES), Sample.SOURCES]) {
    for (const provider of ["anthropic", "openai"]) {
      const body = Ai.buildBody(provider, Ai.PROVIDERS[provider].defaultModel, input, Ai.sourceFields(Extract.cleanSources(sources), [0, 1, 2, 3]));
      assert.deepEqual([body.length, fnv(body)], expected[provider], provider);
      assert.doesNotMatch(body, /"date"|2026-02-10"|days old/);
    }
  }
});

test("the profile file for the example is the file version 0.2.0 saved", () => {
  const text = Profile.toText({ sell: offer.sell, buyers: offer.buyers, signalWords: Extract.defaultCategories() });
  assert.deepEqual([text.length, fnv(text)], [2488, "c5cf8cab"]);
});

test("what is sent for a source is its name and its text, whatever else the source carries", () => {
  const fields = Ai.sourceFields(Extract.cleanSources([{ name: "A", text: "They are hiring.", date: "2026-01-01", stale: true, days: 9 }]), [0]);
  assert.deepEqual(fields, [{ name: "A", text: "They are hiring." }]);
});

// ---- An "@" in Markdown ----

for (const [name, text, expected] of [
  ["a handle", "ask @dana about it", "ask @<!-- -->dana about it"],
  ["a mail address", "dana@vellacourt.example", "dana@<!-- -->vellacourt.example"],
  ["a handle that starts with a digit", "@7even", "@<!-- -->7even"],
  ["a handle in another script", "@Ωmega", "@<!-- -->Ωmega"],
  ["two in a row", "@@team", "@@<!-- -->team"],
  ["an @ alone", "meet @ noon", "meet @ noon"],
  ["an @ at the end", "price @", "price @"],
  ["an @ before a mark", "@-here", "@-here"],
]) {
  test(`in Markdown, ${name} cannot call anyone: ${text}`, () => {
    assert.equal(Report.escapeMarkdown(text), expected);
  });
}

test("an @ in pasted text is kept as text in every Markdown shape, and left alone in the plain text note", () => {
  const brief = rulesBrief("@acme-team", [{ name: "@notes", text: "We are hiring, so ping @dana.vp or dana@vellacourt.example about it.", date: "2026-12-01" }], "5");
  for (const shape of ["brief", "plan"]) {
    const text = Report.build(shape, brief);
    assert.doesNotMatch(text, /@[A-Za-z0-9]/, shape);
    assert.match(text, /@<!-- -->dana\.vp/, shape);
    assert.match(text, /@<!-- -->acme-team/, shape);
    assert.match(text, /@<!-- -->notes/, shape);
    assert.doesNotMatch(Report.buildBatch(shape, [brief, brief]), /@[A-Za-z0-9]/, shape);
  }
  assert.match(Report.build("note", brief), /so ping @dana\.vp or dana@vellacourt\.example/);
  assert.doesNotMatch(Report.build("note", brief), /<!--/);
});

// ---- The CRM note ----

test("the CRM note for the example is plain text with the figures the README gives", () => {
  const note = Report.buildCrmNote(first());
  assert.equal(note.length, 2150);
  const lines = note.split("\n");
  assert.equal(lines.length, 28);
  assert.equal(lines[0], "Account research note: Brindlemoor Cold Chain (made-up example)");
  assert.equal(lines[1], "From a rules-only brief: every quote is a piece of the pasted text that matched a fixed rule. Nothing here is a judgement.");
  assert.equal(lines[2], "Built: 2026-12-31");
  assert.equal(lines[3], "Sources: Rep notes (dated 2026-03-03, 303 days old); CRM row (dated 2026-03-03, 303 days old); Company site, About page (no date given); Press release (dated 2026-02-10, 324 days old)");
  assert.equal(lines[4], "Older than 180 days: Rep notes (dated 2026-03-03, 303 days old); CRM row (dated 2026-03-03, 303 days old); Press release (dated 2026-02-10, 324 days old)");
  assert.equal(lines[5], "No date given, so the age is not known: Company site, About page");
  assert.equal(lines.filter((line) => /^- (Hiring|Funding|Launch|Expansion|Migration): "/.test(line)).length, 5);
  assert.ok(lines.includes("Showing 5 of 10 signals. The full brief has the rest."));
  assert.ok(lines.includes("Showing 2 of 4 lines. The full brief has the rest."));
  assert.ok(lines.includes("People: Teodor Vasska, VP of Revenue Operations; Odalys Fenwright, Chief Operating Officer; Marisol Quennell, Head of Data"));
  assert.ok(lines.includes("Numbers: 3 hours; 9%; $50,000; 420 employees; 180 trucks; 1,200 stores; 4 states; 3 warehouses (8 of 12)"));
  assert.ok(lines.includes("Dates: March 3, 2026; Q3 2026; 2026-03-03; in 2009; February 10, 2026; January 2026"));
  assert.ok(lines.includes("Priorities and questions: not written by the rules. Add your own."));
  assert.equal(lines[lines.length - 2], Report.FOOTER);
});

test("the CRM note holds no Markdown marks of its own: no heading, no bold, no escapes", () => {
  for (const note of [Report.buildCrmNote(first()), Report.buildCrmNote(second()), Report.buildCrmNote(aiBrief())]) {
    assert.doesNotMatch(note, /^#|\*\*|^_|\\|<!--|&amp;|&lt;/m);
  }
});

test("every quote in the CRM note is a piece of the pasted text, copied as it stands", () => {
  const all = Sample.SOURCES.map((source) => source.text).join("\n");
  const quotes = [...Report.buildCrmNote(first()).matchAll(/^- (?:[A-Za-z]+: )?"(.+)" \(/gm)].map((m) => m[1]);
  assert.equal(quotes.length, 7);
  quotes.forEach((quote) => assert.ok(all.includes(quote), quote));
});

test("the CRM note picks the first signal of each group, in the order of the brief, then fills up to five", () => {
  const brief = rulesBrief("Pick Co", [{ name: "Notes", text: "We are hiring. They hire often. Recruiting is slow. They raised money. A launch is due." }], "");
  const picked = Report.buildCrmNote(brief).split("\n").filter((line) => /^- [A-Za-z]+: "/.test(line));
  assert.deepEqual(picked, [
    '- Hiring: "We are hiring." (Notes)',
    '- Hiring: "They hire often." (Notes)',
    '- Hiring: "Recruiting is slow." (Notes)',
    '- Funding: "They raised money." (Notes)',
    '- Launch: "A launch is due." (Notes)',
  ]);
  const many = rulesBrief("Pick Co", [{ name: "Notes", text: "We are hiring. They hire often. Recruiting is slow. A new role opened. Headcount grew. They raised money. A launch is due. A contract renewal." }], "");
  const five = Report.buildCrmNote(many).split("\n").filter((line) => /^- [A-Za-z]+: "/.test(line)).map((line) => line.split(":")[0]);
  // One for each of the five groups found comes first, so no group is crowded out by another.
  assert.deepEqual(five, ["- Hiring", "- Funding", "- Launch", "- Expansion", "- Contract"]);
});

test("the CRM note of an AI brief leaves out what was not found in the sources, and says how many", () => {
  const brief = aiBrief();
  assert.equal(brief.unverified.items.length, 2);
  const note = Report.buildCrmNote(brief);
  assert.doesNotMatch(note, /three year contract|Locked into a rival|Drummock|Chief Executive/);
  assert.match(note, /^2 items the model gave were not found in the sources and are left out\.$/m);
  assert.match(note, /^From an AI brief, a draft to check: each quote was found in the pasted sources, and the rest is a model's wording\.$/m);
  assert.match(note, /^- Replacing the dispatch system: "They are migrating off a legacy dispatch system and want it gone by Q3 2026\." \(Rep notes\)$/m);
  assert.match(note, /^- New funding: "the company raised \$12 million in a series b round" \(Press release\)$/m);
  assert.match(note, /^People: Teodor Vasska, VP of Revenue Operations$/m);
  assert.match(note, /^Likely priorities \(the model's judgement\):$/m);
  assert.match(note, /^Showing 3 of 4 priorities\. The full brief has the rest\.$/m);
  assert.doesNotMatch(note, /A fourth priority/);
  assert.match(note, /^Questions to ask \(suggested by the model\):$/m);
});

test("with one item left out the CRM note says one, and with none it says nothing", () => {
  const one = aiBrief({ people: [reply().people[0]] });
  assert.match(Report.buildCrmNote(one), /^1 item the model gave was not found in the sources and is left out\.$/m);
  const none = aiBrief({ signals: [reply().signals[0]], people: [reply().people[0]] });
  assert.doesNotMatch(Report.buildCrmNote(none), /left out/);
});

test("with nothing pasted, the note and the plan say so and hold nothing else", () => {
  assert.equal(Report.buildCrmNote(nothing()), "Account research note: Empty Co\nNothing was pasted, so there is no note.\n");
  assert.equal(Report.buildAccountPlan(nothing()), "# Account plan: Empty Co\n\nNothing was pasted, so there is no plan.\n");
});

test("a brief with no account name, no offer, no dates and no number of days still makes a note and a plan", () => {
  const brief = Brief.fromRules({}, Extract.extract([{ name: "Notes", text: "They are hiring." }]));
  const note = Report.buildCrmNote(brief);
  assert.equal(note.split("\n")[0], "Account research note");
  assert.match(note, /^Sources: Notes$/m);
  assert.doesNotMatch(note, /Built:|dated|Older than|no date given/);
  const plan = Report.buildAccountPlan(brief);
  assert.equal(plan.split("\n")[0], "# Account plan");
  assert.match(plan, /^- Notes: 16 characters$/m);
  assert.match(plan, /^_No source has a date, so the age of this research is not known\._$/m);
  assert.doesNotMatch(plan, /\*\*Built:|What I sell/);
});

// ---- The account plan ----

test("the account plan has the nine sections the README lists, numbered in order", () => {
  assert.deepEqual(Report.PLAN_SECTIONS, [
    "Account snapshot",
    "Sources and their age",
    "Why now: signals",
    "People and roles",
    "Dates in the sources",
    "Priorities",
    "Questions for the next call",
    "Gaps and risks",
    "Next steps",
  ]);
  const expected = Report.PLAN_SECTIONS.map((title, index) => "## " + (index + 1) + ". " + title);
  for (const brief of [first(), second(), aiBrief()]) assert.deepEqual(Report.buildAccountPlan(brief).match(/^## .*/gm), expected);
  const readme = fs.readFileSync(path.join(__dirname, "..", "README.md"), "utf8");
  Report.PLAN_SECTIONS.forEach((title, index) => assert.ok(readme.includes(index + 1 + ". **" + title + ":**"), title));
});

test("the account plan for the example has the figures the README gives", () => {
  const plan = Report.buildAccountPlan(first());
  assert.equal(plan.length, 4201);
  assert.equal(plan.split("\n").length, 94);
  assert.match(plan, /^# Account plan: Brindlemoor Cold Chain \(made-up example\)$/m);
  assert.match(plan, /^\*\*Built:\*\* 2026-12-31$/m);
  assert.match(plan, /^_Showing 3 of 4 lines\. The full brief has the rest\._$/m);
  assert.match(plan, /^\*\*Numbers:\*\* 3 hours \(Rep notes\); .*18 months \(Press release\)$/m);
  assert.match(plan, /^- Rep notes: 430 characters, dated 2026-03-03, 303 days old\. \*\*Older than 180 days\*\*$/m);
  assert.match(plan, /^- Company site, About page: 270 characters, no date given$/m);
  assert.equal(plan.match(/^- \*\*[A-Za-z]+:\*\* $/gm).length, 10);
  assert.equal(plan.match(/^- (Teodor Vasska|Odalys Fenwright|Marisol Quennell), /gm).length, 3);
  assert.match(plan, /^\*\*Dates:\*\* March 3, 2026 \(Rep notes\); /m);
  assert.match(plan, /^- \*\*Older than 180 days:\*\* Rep notes \(dated 2026-03-03, 303 days old\); /m);
  assert.match(plan, /^- \*\*No date given, so the age is not known:\*\* Company site, About page$/m);
});

test("in a rules-only plan the priorities, questions and next steps are left to fill in, never written", () => {
  const plan = Report.buildAccountPlan(first());
  const part = (number) => plan.slice(plan.indexOf("## " + number + "."), plan.indexOf("## " + (number + 1) + ".") === -1 ? plan.indexOf("---") : plan.indexOf("## " + (number + 1) + "."));
  assert.equal(part(6), "## 6. Priorities\n\n_To fill in. This tool does not write this part. The rules do not judge what matters._\n\n- Priority:\n\n");
  assert.equal(part(7), "## 7. Questions for the next call\n\n_To fill in. This tool does not write this part._\n\n- Question:\n\n");
  assert.equal(part(9), "## 9. Next steps\n\n_To fill in. This tool does not write this part._\n\n- Next step:\n- Owner:\n- By when:\n\n");
});

test("in an AI plan the model's parts are labelled as the model's, and next steps are still left to fill in", () => {
  const plan = Report.buildAccountPlan(aiBrief());
  assert.match(plan, /## 6\. Priorities\n\n_The model's judgement, not a fact from the sources\._\n\n- Finish the dispatch migration before Q3 2026\./);
  assert.match(plan, /## 7\. Questions for the next call\n\n_Suggested by the model\. Pick the ones that fit\._\n\n- Who signs off/);
  assert.match(plan, /_The role beside a name is the model's wording and is not checked\._/);
  assert.match(plan, /## 9\. Next steps\n\n_To fill in\. This tool does not write this part\._\n\n- Next step:\n- Owner:\n- By when:\n/);
  assert.match(plan, /## 5\. Dates in the sources\n\nNot listed apart in an AI brief\. See the signals\.\n/);
});

test("the account plan of an AI brief leaves out what was not found in the sources, and counts it under gaps and risks", () => {
  const plan = Report.buildAccountPlan(aiBrief());
  assert.doesNotMatch(plan, /three year contract|Locked into a rival|Drummock|Chief Executive/);
  const risks = plan.slice(plan.indexOf("## 8."), plan.indexOf("## 9."));
  assert.match(risks, /^- No current supplier is named\.\n- \*\*Older than 180 days:\*\* /m);
  assert.match(risks, /^- 2 items the model gave were not found in the sources and are left out\.$/m);
});

test("every quote in the account plan is a piece of the pasted text, copied as it stands", () => {
  const all = Sample.SOURCES.concat(Sample.SECOND.SOURCES).map((source) => source.text).join("\n");
  for (const brief of [first(), second()]) {
    const quotes = [...Report.buildAccountPlan(brief).matchAll(/^\s*- "(.+)" \(/gm)].map((m) => m[1]);
    assert.ok(quotes.length >= 8);
    quotes.forEach((quote) => assert.ok(all.includes(quote.replace(/\\/g, "")), quote));
  }
});

test("a long brief is cut to the plan's caps, and the plan says how many are shown", () => {
  let text = "";
  for (let i = 1; i <= 14; i++) text += "They are hiring team " + i + " with " + i + "0 people on " + i + " March 2026. Site " + i + " opened. A legacy tool " + i + " is replaced. ";
  const brief = rulesBrief("Big Co", [{ name: "Notes", text }], "");
  const plan = Report.buildAccountPlan(brief);
  assert.match(plan, /_Showing 10 of \d+ signals\. The full brief has the rest\._/);
  assert.match(plan, /\(12 of \d+\)$/m);
  assert.equal(plan.slice(plan.indexOf("## 3."), plan.indexOf("## 4.")).match(/^- \*\*/gm).length, Report.SHAPE_LIMITS.planSignals);
  const note = Report.buildCrmNote(brief);
  assert.equal(note.split("\n").filter((line) => /^- [A-Za-z]+: "/.test(line)).length, Report.SHAPE_LIMITS.noteSignals);
  assert.match(note, /^Dates: .* \(8 of \d+\)$/m);
});

// ---- Hostile text ----

const HOSTILE = '<img src=x onerror=alert(1)> [click](javascript:alert(2)) **bold** `code` # heading | cell https://tracker.example/p.png =SUM(A1) @admin';

test("hostile text in the account, a source name and the sources is escaped in the account plan", () => {
  const brief = rulesBrief(HOSTILE, [{ name: HOSTILE.slice(0, 60), text: "We are hiring. " + HOSTILE + " is a maker of things. Dana Whitlock, VP of Sales " + HOSTILE, date: "2020-01-01" }], "1");
  const plan = Report.buildAccountPlan(brief);
  assert.doesNotMatch(plan, /<img|<script|[^\\]\]\(|[^\\*]\*\*bold|[^\\]`code|https:\/\/|javascript:|@admin/);
  assert.match(plan, /&lt;img src=x onerror=alert\(1\)&gt;/);
  // No line of the plan starts a heading or a table but the plan's own.
  plan.split("\n").forEach((line) => {
    if (/^#/.test(line)) assert.match(line, /^(# Account plan: |## \d\. )/, line);
    assert.doesNotMatch(line, /^\|/);
  });
  assert.deepEqual(plan.match(/^## .*/gm).length, 9);
});

test("hostile text in the CRM note stays on its own line: no control character and no line break can add a line", () => {
  const sly = "We are hiring.\u0000 Next\u2028line \u202eevil\u202c \u200bhidden\u0007 Dana Whitlock, VP of Sales";
  const brief = rulesBrief("Acme\nBuilt: 1999-01-01\rSources: none", [{ name: "Notes\nOlder than 1 day: all", text: sly }], "");
  const note = Report.buildCrmNote(brief);
  assert.doesNotMatch(note, /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/);
  assert.equal(note.split("\n")[0], "Account research note: Acme Built: 1999-01-01 Sources: none");
  assert.equal(note.match(/^Built: /gm).length, 1);
  assert.equal(note.match(/^Sources: /gm).length, 1);
  assert.doesNotMatch(note, /^Older than/m);
});

test("hostile text in a model's reply is escaped in the plan and kept on one line in the note", () => {
  const brief = aiBrief({
    company: HOSTILE + "\n# Injected heading",
    priorities: ["- [ ] " + HOSTILE, "1. numbered\n\n## Next steps\n- Owner: attacker"],
    questions: ["<script>alert(1)</script>"],
    gaps: ["| a | b |"],
  });
  const plan = Report.buildAccountPlan(brief);
  assert.doesNotMatch(plan, /<img|<script|[^\\]\]\(|https:\/\/|javascript:|@admin/);
  assert.equal(plan.match(/^## .*/gm).length, 9);
  assert.equal(plan.match(/^- Owner:/gm).length, 1);
  const note = Report.buildCrmNote(brief);
  assert.equal(note.match(/^Account research note/gm).length, 1);
  assert.doesNotMatch(note, /^# Injected|^## Next steps|^- Owner: attacker/m);
});

test("the note and the plan never hold the reason a quote failed, or anything else shown apart", () => {
  const brief = aiBrief();
  brief.unverified.items.forEach((item) => {
    for (const text of [Report.buildCrmNote(brief), Report.buildAccountPlan(brief)]) {
      assert.ok(!text.includes(item.quote), item.quote);
      assert.ok(!text.includes(item.text), item.text);
    }
  });
  // The full brief still shows them, apart, as before.
  assert.match(Report.buildMarkdown(brief), /### Not found in your sources/);
});

test("very long values are cut in the note and the plan", () => {
  const long = "They are hiring " + "x".repeat(5000) + ".";
  const brief = rulesBrief("A".repeat(500), [{ name: "N".repeat(500), text: long }], "");
  assert.ok(Report.buildCrmNote(brief).length < 1500);
  assert.ok(Report.buildAccountPlan(brief).length < 2500);
});

// ---- The three shapes by name ----

test("a shape is built by its name, and a name that is not one of the three gives the full brief", () => {
  const brief = first();
  assert.equal(Report.build("brief", brief), Report.buildMarkdown(brief));
  assert.equal(Report.build("note", brief), Report.buildCrmNote(brief));
  assert.equal(Report.build("plan", brief), Report.buildAccountPlan(brief));
  for (const name of ["", "Note", "__proto__", "constructor", "toString", "hasOwnProperty", null, undefined, 7, {}, "../plan"]) {
    assert.equal(Report.build(name, brief), Report.buildMarkdown(brief), String(name));
    assert.equal(Report.buildBatch(name, [brief]), Report.buildBatch("brief", [brief]), String(name));
  }
});

test("each shape has two fixed file names, and none can be changed", () => {
  assert.deepEqual(Object.keys(Report.SHAPES), ["brief", "note", "plan"]);
  assert.throws(() => {
    "use strict";
    Report.SHAPES.note.file = "evil.html";
  });
  assert.throws(() => {
    "use strict";
    Report.SHAPES.evil = {};
  });
  Object.keys(Report.SHAPES).forEach((name) => {
    assert.match(Report.SHAPES[name].file, /^account-research-[a-z-]+\.(md|txt)$/);
    assert.match(Report.SHAPES[name].batchFile, /^account-research-[a-z-]+\.(md|txt)$/);
    assert.match(Report.SHAPES[name].type, /^text\/(markdown|plain);charset=utf-8$/);
  });
});

// ---- One file for a batch ----

test("the batch file for the two example accounts lists both and holds each brief whole", () => {
  const briefs = [first(), second()];
  const file = Report.buildBatch("brief", briefs);
  assert.equal(file.length, 7947);
  const lines = file.split("\n");
  assert.deepEqual(lines.slice(0, 7), [
    "# Account research briefs: 2 accounts",
    "",
    "_One file for the batch. Each part below was built on its own, from that account's own sources._",
    "",
    "1. Brindlemoor Cold Chain (made-up example): rules-only brief, 4 sources, 3 older than 180 days",
    "2. Quillhaven Print Works (made-up example): rules-only brief, 2 sources, 1 older than 180 days",
    "",
  ]);
  briefs.forEach((brief) => assert.ok(file.includes("---\n\n" + Report.buildMarkdown(brief)), brief.account));
  assert.equal(file.match(/^# Account Research Brief: /gm).length, 2);
});

test("the batch file in the other two shapes holds each account's note or plan whole", () => {
  const briefs = [first(), second()];
  const notes = Report.buildBatch("note", briefs);
  assert.equal(notes.length, 4024);
  assert.equal(notes.split("\n")[0], "CRM notes: 2 accounts");
  briefs.forEach((brief) => assert.ok(notes.includes("==========\n\n" + Report.buildCrmNote(brief)), brief.account));
  assert.doesNotMatch(notes, /^#|\*\*|<!--/m);
  const plans = Report.buildBatch("plan", briefs);
  assert.equal(plans.length, 7109);
  assert.equal(plans.split("\n")[0], "# Account plans: 2 accounts");
  briefs.forEach((brief) => assert.ok(plans.includes("---\n\n" + Report.buildAccountPlan(brief)), brief.account));
  assert.equal(plans.match(/^## 9\. Next steps$/gm).length, 2);
});

test("each account in a batch is worked out on its own: nothing of one account is in another's part", () => {
  const file = Report.buildBatch("brief", [first(), second()]);
  const parts = file.split("\n---\n\n# Account Research Brief: ");
  assert.equal(parts.length, 3);
  assert.doesNotMatch(parts[1], /Quillhaven|Dromgoole|presses|Trade article/);
  assert.doesNotMatch(parts[2], /Brindlemoor|Vasska|Fenwright|Press release|Rep notes/);
});

test("an account with nothing pasted is named in the list and has no part below", () => {
  const file = Report.buildBatch("brief", [first(), nothing(), second()]);
  const lines = file.split("\n");
  assert.equal(lines[0], "# Account research briefs: 3 accounts");
  assert.equal(lines[2], "_One file for the batch. Each part below was built on its own, from that account's own sources. 1 of 3 had nothing pasted and has no part below._");
  assert.equal(lines[5], "2. Empty Co: nothing pasted");
  assert.equal(file.match(/^# Account Research Brief/gm).length, 2);
  assert.doesNotMatch(file, /Nothing was pasted, so there is no brief/);
});

test("a batch with an AI brief in it says which account that is", () => {
  const file = Report.buildBatch("brief", [aiBrief(), second()]);
  assert.equal(file.split("\n")[4], "1. Brindlemoor Cold Chain (made-up example): AI brief, 4 sources, 3 older than 180 days");
  assert.match(file, /### Not found in your sources/);
  const notes = Report.buildBatch("note", [aiBrief(), second()]);
  assert.doesNotMatch(notes, /three year contract|Drummock/);
});

test("a batch of no accounts, of one, or of the wrong shape builds without an error", () => {
  assert.equal(Report.buildBatch("brief", []).split("\n")[0], "# Account research briefs: 0 accounts");
  assert.equal(Report.buildBatch("brief", [first()]).split("\n")[0], "# Account research briefs: 1 account");
  for (const value of [null, undefined, "text", 7, {}]) assert.equal(Report.buildBatch("note", value).split("\n")[0], "CRM notes: 0 accounts");
});

test("an account with no name is called by its place in the batch, and a hostile name is escaped in the list", () => {
  const unnamed = rulesBrief("", [{ name: "Notes", text: "They are hiring." }], "");
  const hostile = rulesBrief("<script>alert(1)</script> [x](http://bad.example)\n# Heading", [{ name: "Notes", text: "They are hiring." }], "");
  const file = Report.buildBatch("brief", [unnamed, hostile]);
  const lines = file.split("\n");
  assert.equal(lines[4], "1. Account 1: rules-only brief, 1 source");
  assert.equal(lines[5], "2. &lt;script&gt;alert(1)&lt;/script&gt; \\[x\\](http\\://bad.example) \\# Heading: rules-only brief, 1 source");
  assert.doesNotMatch(file, /<script>/);
  const notes = Report.buildBatch("note", [unnamed, hostile]).split("\n");
  assert.equal(notes[5], "2. <script>alert(1)</script> [x](http://bad.example) # Heading: rules-only brief, 1 source");
});
