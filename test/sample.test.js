// Tests that the built-in example is made up, fits the caps, and gives the
// figures the README states.
const test = require("node:test");
const assert = require("node:assert/strict");
const Sample = require("../sample.js");
const Extract = require("../extract.js");
const Brief = require("../brief.js");
const Profile = require("../profile.js");

const found = Extract.extract(Sample.SOURCES);

test("the example has four named sources, all within the caps", () => {
  assert.deepEqual(Sample.SOURCES.map((source) => source.name), ["Rep notes", "CRM row", "Company site, About page", "Press release"]);
  Sample.SOURCES.forEach((source) => {
    assert.ok(source.text.length > 0 && source.text.length <= Extract.LIMITS.sourceChars);
    assert.ok(source.name.length <= Extract.LIMITS.sourceName);
  });
  assert.ok(Sample.ACCOUNT.length <= Extract.LIMITS.account);
  assert.ok(Sample.OFFER.sell.length <= Profile.OFFER_CHARS && Sample.OFFER.buyers.length <= Profile.OFFER_CHARS);
});

test("the example says it is made up, in its name and in its offer", () => {
  assert.match(Sample.ACCOUNT, /made-up example/);
  assert.match(Sample.OFFER.sell, /made-up example/);
});

test("the example uses a reserved example web address and a reserved phone number", () => {
  const all = Sample.SOURCES.map((source) => source.text).join("\n");
  assert.deepEqual(all.match(/[a-z0-9-]+\.(?:com|net|org|io|co|example)\b/g), ["brindlemoor.example"]);
  assert.deepEqual(all.match(/\d{3}-\d{4}/g), ["555-0142"]);
  assert.doesNotMatch(all, /https?:|www\.|@/);
});

test("the example reads 1,309 characters in 4 sources", () => {
  assert.equal(found.chars, 1309);
  assert.deepEqual(found.sources.map((source) => source.chars), [430, 266, 270, 343]);
});

test("the example gives 10 signals across 8 of the 9 groups, and none for Contract", () => {
  assert.equal(found.signals.length, 10);
  assert.deepEqual(found.categories, [
    { label: "Hiring", matched: 1 },
    { label: "Funding", matched: 1 },
    { label: "Launch", matched: 1 },
    { label: "Expansion", matched: 2 },
    { label: "Migration", matched: 1 },
    { label: "Tools", matched: 2 },
    { label: "Leadership", matched: 1 },
    { label: "Pain", matched: 1 },
    { label: "Contract", matched: 0 },
  ]);
});

test("the example gives 3 people with titles", () => {
  assert.deepEqual(found.people.map((person) => [person.name, person.title, person.sourceName]), [
    ["Teodor Vasska", "VP of Revenue Operations", "Rep notes"],
    ["Odalys Fenwright", "Chief Operating Officer", "Press release"],
    ["Marisol Quennell", "Head of Data", "Press release"],
  ]);
});

test("the example gives 12 numbers with units and 6 dates", () => {
  assert.deepEqual(found.numbers.map((item) => item.text), [
    "3 hours", "9%", "$50,000", "420 employees", "180 trucks", "1,200 stores", "4 states", "3 warehouses", "25 drivers", "$12 million", "60 trucks", "18 months",
  ]);
  assert.deepEqual(found.dates.map((item) => item.text), ["March 3, 2026", "Q3 2026", "2026-03-03", "in 2009", "February 10, 2026", "January 2026"]);
});

test("the example gives 4 description sentences", () => {
  assert.equal(found.about.length, 4);
  assert.equal(found.about[1].quote, "Brindlemoor Cold Chain is a regional distributor of chilled and frozen food for independent grocers.");
});

test("every quote in the example is a piece of the source it names", () => {
  [].concat(found.signals, found.people, found.about).forEach((item) => {
    assert.ok(Sample.SOURCES[item.source].text.includes(item.quote), item.quote);
    assert.equal(Sample.SOURCES[item.source].name, item.sourceName);
  });
});

test("the example brief leaves the two judgement sections for a model or a person", () => {
  const brief = Brief.fromRules({ account: Sample.ACCOUNT, offer: Sample.OFFER }, found);
  assert.deepEqual(brief.sections.filter((part) => part.needs).map((part) => part.id), ["priorities", "questions"]);
  assert.deepEqual(brief.sections.find((part) => part.id === "gaps").items.map((item) => item.text), [
    'No sentence with a "Contract" word.',
    "What else is missing, such as budget, timing, the buying group or the current supplier, needs a model or a person to judge.",
  ]);
});

test("the example cannot be changed by the page that loads it into its own lists", () => {
  const copy = Sample.SOURCES.map((source) => ({ name: source.name, text: source.text }));
  copy[0].text = "changed";
  assert.notEqual(Sample.SOURCES[0].text, "changed");
});

// ---- The dates on the example's sources, and the second account ----

test("three of the example's four sources carry a date, and the About page has none on purpose", () => {
  assert.deepEqual(Sample.SOURCES.map((source) => source.date || ""), ["2026-03-03", "2026-03-03", "", "2026-02-10"]);
  Sample.SOURCES.forEach((source) => assert.equal(Extract.cleanDay(source.date || ""), source.date || ""));
});

test("the second example account says it is made up, fits the caps and names no web address or phone number", () => {
  assert.match(Sample.SECOND.ACCOUNT, /\(made-up example\)$/);
  assert.ok(Sample.SECOND.ACCOUNT.length <= Extract.LIMITS.account);
  assert.deepEqual(Sample.SECOND.SOURCES.map((source) => [source.name, source.date, source.text.length]), [
    ["Call notes", "2026-12-10", 244],
    ["Trade article", "2026-06-15", 168],
  ]);
  const all = Sample.SECOND.SOURCES.map((source) => source.text).join("\n");
  assert.doesNotMatch(all, /https?:|www\.|@|\.(com|net|org|io|co|example)\b|\d{3}-\d{4}/);
});

test("the second example account gives 6 signals, 1 person, 2 numbers and 5 dates, 2 of them ambiguous", () => {
  const second = Extract.extract(Sample.SECOND.SOURCES);
  assert.equal(second.chars, 412);
  assert.equal(second.signals.length, 6);
  assert.deepEqual(second.categories.filter((group) => group.matched > 0).map((group) => group.label), ["Hiring", "Launch", "Tools", "Leadership", "Pain", "Contract"]);
  assert.deepEqual(second.people.map((person) => [person.name, person.title]), [["Ilse Dromgoole", "Head of Operations"]]);
  assert.deepEqual(second.numbers.map((item) => item.text), ["2 sites", "30 staff"]);
  assert.equal(second.dates.length, 5);
  assert.equal(second.ambiguousDates, 2);
  assert.equal(second.about.length, 1);
});

test("a batch of the two examples is within the cap on accounts", () => {
  assert.ok(2 <= Extract.LIMITS.accounts);
  assert.equal(Extract.LIMITS.accounts, 5);
});
