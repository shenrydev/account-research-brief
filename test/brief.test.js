// Tests for how a brief is put together: the six fixed sections, what the
// rules-only brief leaves for a person, and how an AI reply is sorted into
// what was found in the sources and what was not.
const test = require("node:test");
const assert = require("node:assert/strict");
const Brief = require("../brief.js");
const Extract = require("../extract.js");
const Verify = require("../verify.js");

const input = { account: "Vellacourt Tools", offer: { sell: "Shelving", buyers: "Warehouse managers" } };
const rules = (text, categories) => Brief.fromRules(input, Extract.extract([{ name: "Notes", text }], categories));
const part = (brief, id) => brief.sections.find((item) => item.id === id);

const sent = [
  { name: "Notes", text: "They are migrating off a legacy dispatch system. Call with Teodor Vasska, VP of Revenue Operations." },
  { name: "Press", text: "The company raised $12 million. Odalys Fenwright is Chief Operating Officer." },
];
const reply = (over) =>
  Object.assign(
    {
      company: "A regional distributor.",
      signals: [
        { signal: "Replacing dispatch software", quote: "They are migrating off a legacy dispatch system.", source: 1 },
        { signal: "New funding", quote: "The company raised $12 million.", source: 2 },
      ],
      priorities: ["Finish the migration."],
      people: [{ name: "Teodor Vasska", role: "VP of Revenue Operations", quote: "Call with Teodor Vasska, VP of Revenue Operations.", source: 1 }],
      questions: ["Who owns the budget?"],
      gaps: ["No budget figure."],
    },
    over
  );
const ai = (over) => Brief.fromAi(input, reply(over), sent, Verify);

// ---- The fixed sections ----

test("a brief always has the same six sections in the same order", () => {
  const ids = ["company", "signals", "priorities", "people", "questions", "gaps"];
  assert.deepEqual(Brief.SECTIONS.map((item) => item.id), ids);
  assert.deepEqual(rules("They are hiring.").sections.map((item) => item.id), ids);
  assert.deepEqual(rules("").sections.map((item) => item.id), ids);
  assert.deepEqual(ai().sections.map((item) => item.id), ids);
});

test("the section titles are the ones the page promises", () => {
  assert.deepEqual(Brief.SECTIONS.map((item) => item.title), [
    "What the company does",
    "Signals found in the pasted text",
    "Likely priorities",
    "People and roles mentioned",
    "Open questions to ask on a first call",
    "What is not in the sources",
  ]);
});

// ---- The rules-only brief ----

test("the rules-only brief says what it is and that nothing was sent", () => {
  const brief = rules("They are hiring.");
  assert.equal(brief.mode, "rules");
  assert.equal(brief.note, Brief.RULES_NOTE);
  assert.match(brief.note, /Nothing was sent anywhere/);
  assert.equal(brief.unverified, null);
});

test("the rules never write priorities or questions: both say they need a model or a person", () => {
  for (const text of ["They are hiring.", "They raised $5 million and are migrating and expanding.", ""]) {
    const brief = rules(text);
    for (const id of ["priorities", "questions"]) {
      assert.equal(part(brief, id).needs, true);
      assert.deepEqual(part(brief, id).items, []);
      assert.match(part(brief, id).note, /^Needs a model or a person\./);
    }
  }
});

test("the four other sections are never marked as needing a model", () => {
  const brief = rules("They are hiring.");
  ["company", "signals", "people", "gaps"].forEach((id) => assert.equal(part(brief, id).needs, false));
});

test("every signal in the rules-only brief carries its group, its quote and its source", () => {
  const items = part(rules("They are hiring planners. They raised money."), "signals").items;
  assert.deepEqual(items, [
    { label: "Hiring", text: "", quote: "They are hiring planners.", source: "Notes" },
    { label: "Funding", text: "", quote: "They raised money.", source: "Notes" },
  ]);
});

test("numbers and dates are listed under signals with their source", () => {
  const facts = part(rules("They have 40 trucks since March 2020."), "signals").facts;
  assert.deepEqual(facts, [
    { label: "Numbers with units", values: [{ text: "40 trucks", source: "Notes" }] },
    { label: "Dates", values: [{ text: "March 2020", source: "Notes" }] },
  ]);
});

test("with no numbers and no dates there are no fact lines", () => {
  assert.deepEqual(part(rules("They are hiring."), "signals").facts, []);
});

test("a person is listed as name and title, with the sentence and the source", () => {
  assert.deepEqual(part(rules("Dana Whitlock, VP of Sales, called."), "people").items, [
    { label: "", text: "Dana Whitlock, VP of Sales", quote: "Dana Whitlock, VP of Sales, called.", source: "Notes" },
  ]);
});

test("the company section holds quotes only, and says it is not a summary", () => {
  const company = part(rules("Vellacourt is a maker of shelving."), "company");
  assert.deepEqual(company.items, [{ label: "", text: "", quote: "Vellacourt is a maker of shelving.", source: "Notes" }]);
  assert.match(company.note, /Not a summary/);
});

test("the gaps list each thing the rules looked for and did not find", () => {
  const texts = part(rules("Nothing of note was said on the call"), "gaps").items.map((item) => item.text);
  assert.deepEqual(texts, [
    'No sentence with a "Hiring" word.',
    'No sentence with a "Funding" word.',
    'No sentence with a "Launch" word.',
    'No sentence with a "Expansion" word.',
    'No sentence with a "Migration" word.',
    'No sentence with a "Tools" word.',
    'No sentence with a "Leadership" word.',
    'No sentence with a "Pain" word.',
    'No sentence with a "Contract" word.',
    "No sentence that reads like a description of the company.",
    "No person named next to a job title.",
    "No number with a unit.",
    "No date.",
    "What else is missing, such as budget, timing, the buying group or the current supplier, needs a model or a person to judge.",
  ]);
});

test("the gaps always end by saying the rest needs a model or a person, and warn that a miss is not proof", () => {
  const gaps = part(rules("They are hiring."), "gaps");
  assert.match(gaps.items[gaps.items.length - 1].text, /needs a model or a person to judge\.$/);
  assert.match(gaps.note, /does not prove it is absent/);
});

test("when more sentences match than are shown, the note says how many", () => {
  const text = new Array(9).fill(0).map((_, i) => `They are hiring planner ${i}.`).join("\n");
  assert.match(part(rules(text), "signals").note, /Showing 6 of 9 matches\.$/);
});

test("with nothing pasted the brief is marked empty", () => {
  assert.equal(rules("").empty, true);
  assert.equal(rules("   \n").empty, true);
  assert.equal(rules("x").empty, false);
});

test("the brief carries the account name, the offer and each source with its length", () => {
  const brief = rules("They are hiring.");
  assert.equal(brief.account, "Vellacourt Tools");
  assert.deepEqual(brief.offer, { sell: "Shelving", buyers: "Warehouse managers" });
  assert.deepEqual(brief.sources, [{ name: "Notes", chars: 16, date: "" }]);
});

test("a missing account or offer becomes empty text, not an error", () => {
  const brief = Brief.fromRules(null, Extract.extract([{ name: "Notes", text: "They are hiring." }]));
  assert.equal(brief.account, "");
  assert.deepEqual(brief.offer, { sell: "", buyers: "" });
});

test("hostile text in a source is carried as plain text and nothing else", () => {
  const text = "They are hiring <script>alert(1)</script> now.";
  assert.equal(part(rules(text), "signals").items[0].quote, text);
});

// ---- The AI brief ----

test("the AI brief says a model wrote it and that the quotes were checked", () => {
  const brief = ai();
  assert.equal(brief.mode, "ai");
  assert.equal(brief.note, Brief.AI_NOTE);
  assert.match(brief.note, /draft to check/);
});

test("a signal whose quote is in the sources is shown with the source it was found in", () => {
  assert.deepEqual(part(ai(), "signals").items, [
    { label: "", text: "Replacing dispatch software", quote: "They are migrating off a legacy dispatch system.", source: "Notes" },
    { label: "", text: "New funding", quote: "The company raised $12 million.", source: "Press" },
  ]);
  assert.deepEqual(ai().unverified.items, []);
  assert.deepEqual(ai().checked, { passed: 3, failed: 0 });
});

test("a signal whose quote is not in the sources is moved out of the signals and shown apart", () => {
  const brief = ai({ signals: [{ signal: "Signed a new contract", quote: "They signed a three year contract in May.", source: 1 }].concat(reply().signals) });
  assert.equal(part(brief, "signals").items.length, 2);
  assert.ok(!part(brief, "signals").items.some((item) => /contract/.test(item.text + item.quote)));
  assert.deepEqual(brief.unverified.items, [
    { label: "Signal", text: "Signed a new contract", quote: "They signed a three year contract in May.", source: "", reason: "Not found in your sources." },
  ]);
  assert.deepEqual(brief.checked, { passed: 3, failed: 1 });
});

test("the block for what was not found has a fixed title and warning", () => {
  const brief = ai();
  assert.equal(brief.unverified.title, "Not found in your sources");
  assert.match(brief.unverified.note, /They may be made up\. Do not rely on them\./);
});

test("when every quote is made up, the signals section is empty and all are shown apart", () => {
  const brief = ai({ signals: [{ signal: "A", quote: "Entirely invented words here.", source: 1 }, { signal: "B", quote: "More invented words here.", source: 2 }] });
  assert.deepEqual(part(brief, "signals").items, []);
  assert.equal(brief.unverified.items.length, 2);
});

test("a quote named for the wrong source is shown with the source it is really in", () => {
  const brief = ai({ signals: [{ signal: "Funding", quote: "The company raised $12 million.", source: 1 }] });
  assert.equal(part(brief, "signals").items[0].source, "Press");
});

test("a source number of 0, or one past the end, does not stop a real quote being found", () => {
  for (const source of [0, 3, 99]) {
    const brief = ai({ signals: [{ signal: "Funding", quote: "The company raised $12 million.", source }] });
    assert.equal(part(brief, "signals").items[0].source, "Press");
  }
});

test("a signal with an empty or tiny quote is shown apart with the reason", () => {
  const brief = ai({ signals: [{ signal: "A", quote: "", source: 1 }, { signal: "B", quote: "legacy", source: 1 }] });
  assert.deepEqual(brief.unverified.items.map((item) => item.reason), [Verify.REASONS.empty, Verify.REASONS.short]);
});

test("a quote that differs from the source by one word is shown apart", () => {
  const brief = ai({ signals: [{ signal: "Funding", quote: "The company raised $21 million.", source: 2 }] });
  assert.deepEqual(part(brief, "signals").items, []);
  assert.equal(brief.unverified.items[0].reason, "Not found in your sources.");
});

test("a person whose name and quote are in the sources is shown", () => {
  assert.deepEqual(part(ai(), "people").items, [
    { label: "", text: "Teodor Vasska, VP of Revenue Operations", quote: "Call with Teodor Vasska, VP of Revenue Operations.", source: "Notes" },
  ]);
});

test("a person whose name is not in the sources is shown apart, even with a real quote", () => {
  const brief = ai({ people: [{ name: "Invented Person", role: "CEO", quote: "The company raised $12 million.", source: 2 }] });
  assert.deepEqual(part(brief, "people").items, []);
  assert.deepEqual(brief.unverified.items, [
    { label: "Person", text: "Invented Person, CEO", quote: "The company raised $12 million.", source: "", reason: "This name does not appear in your sources." },
  ]);
});

test("a real person with a made-up quote is shown apart", () => {
  const brief = ai({ people: [{ name: "Odalys Fenwright", role: "COO", quote: "Odalys Fenwright approved the purchase.", source: 2 }] });
  assert.deepEqual(part(brief, "people").items, []);
  assert.equal(brief.unverified.items[0].label, "Person");
  assert.equal(brief.unverified.items[0].reason, "Not found in your sources.");
});

test("a person with no role is listed by name alone", () => {
  const brief = ai({ people: [{ name: "Odalys Fenwright", role: "", quote: "Odalys Fenwright is Chief Operating Officer.", source: 2 }] });
  assert.equal(part(brief, "people").items[0].text, "Odalys Fenwright");
});

test("the judgement sections carry the model's words with a note that they are a judgement", () => {
  const brief = ai();
  assert.deepEqual(part(brief, "priorities").items.map((item) => item.text), ["Finish the migration."]);
  assert.match(part(brief, "priorities").note, /judgement, not a fact/);
  assert.deepEqual(part(brief, "questions").items.map((item) => item.text), ["Who owns the budget?"]);
  assert.deepEqual(part(brief, "gaps").items.map((item) => item.text), ["No budget figure."]);
  assert.equal(part(brief, "company").items[0].text, "A regional distributor.");
  assert.match(part(brief, "company").note, /not checked word for word/);
});

test("no section of an AI brief is marked as needing a model", () => {
  ai().sections.forEach((item) => assert.equal(item.needs, false));
});

test("an empty summary leaves the company section empty", () => {
  assert.deepEqual(part(ai({ company: "" }), "company").items, []);
});

test("the AI brief lists the sources that were sent, not the ones on the page", () => {
  assert.deepEqual(ai().sources, [{ name: "Notes", chars: sent[0].text.length }, { name: "Press", chars: sent[1].text.length }]);
});

test("a quote is checked against what was sent only: text that was not sent does not count", () => {
  const brief = Brief.fromAi(input, reply(), [sent[0]], Verify);
  assert.deepEqual(part(brief, "signals").items.map((item) => item.text), ["Replacing dispatch software"]);
  assert.deepEqual(brief.unverified.items.map((item) => item.text), ["New funding"]);
});

test("a quote is never matched against the offer or the account name", () => {
  const brief = ai({ signals: [{ signal: "A", quote: "Warehouse managers", source: 1 }, { signal: "B", quote: "Vellacourt Tools", source: 1 }] });
  assert.equal(brief.unverified.items.length, 2);
});

test("hostile text from a model is carried as plain text, flagged or not", () => {
  const brief = ai({
    signals: [{ signal: "<img src=x onerror=alert(1)>", quote: "<script>alert(1)</script> injected", source: 1 }],
    priorities: ["[click](javascript:alert(1))"],
  });
  assert.equal(brief.unverified.items[0].text, "<img src=x onerror=alert(1)>");
  assert.equal(part(brief, "priorities").items[0].text, "[click](javascript:alert(1))");
});

// ---- Whole words, and what is not checked ----

test("a quote with a word changed by cutting it short is shown apart, not among the signals", () => {
  const sources = [{ name: "Notes", text: "They are never going public. The board has not approved the plan." }];
  const made = Brief.fromAi(input, reply({ signals: [
    { signal: "Going public", quote: "ever going public", source: 1 },
    { signal: "Plan approved", quote: "e approved the plan", source: 1 },
    { signal: "Going public", quote: "never going pub", source: 1 },
    { signal: "Not going public", quote: "never going public", source: 1 },
  ], people: [] }), sources, Verify);
  assert.deepEqual(part(made, "signals").items.map((item) => item.quote), ["never going public"]);
  assert.deepEqual(made.unverified.items.map((item) => item.quote), ["ever going public", "e approved the plan", "never going pub"]);
  made.unverified.items.forEach((item) => assert.equal(item.reason, "Not found in your sources."));
});

test("a made-up person whose name is only a piece of another word is shown apart", () => {
  const sources = [{ name: "Notes", text: "The annual review is also due. We have seen it." }];
  const people = ["Ann", "Al", "ve"].map((name) => ({ name, role: "CEO", quote: "The annual review is also due.", source: 1 }));
  const made = Brief.fromAi(input, reply({ signals: [], people }), sources, Verify);
  assert.deepEqual(part(made, "people").items, []);
  assert.deepEqual(made.unverified.items.map((item) => item.text), ["Ann, CEO", "Al, CEO", "ve, CEO"]);
  made.unverified.items.forEach((item) => assert.equal(item.reason, "This name does not appear in your sources."));
});

test("the people section says the role is the model's wording and is not checked", () => {
  const note = part(ai(), "people").note;
  assert.equal(
    note,
    "Each name and each quote below was found in the sources. The role is the model's wording and is not checked, and the quote is not checked for being about that person."
  );
  // A wrong role beside a real name and a real quote does pass, which is why the note says so.
  const brief = ai({ people: [{ name: "Teodor Vasska", role: "Chief Executive", quote: "The company raised $12 million.", source: 2 }] });
  assert.equal(part(brief, "people").items[0].text, "Teodor Vasska, Chief Executive");
});
