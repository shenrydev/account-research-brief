// Tests for the date of a source, the age of a source, the number of days
// that flags an old one, and dates written as numbers such as 03/04/2026.
const test = require("node:test");
const assert = require("node:assert/strict");
const Extract = require("../extract.js");
const Brief = require("../brief.js");
const Report = require("../report.js");
const Sample = require("../sample.js");

const TODAY = "2026-12-31";
const datesOf = (text, order) => Extract.extract([{ name: "Notes", text }], null, { dateOrder: order }).dates.map((item) => item.text);
const briefOf = (sources, today, limit) => Brief.stamp(Brief.fromRules({ account: "Vellacourt Tools" }, Extract.extract(sources)), today, limit);

// ---- The date of a source ----

for (const value of ["2026-03-03", "1900-01-01", "2100-12-31", "2024-02-29", "2000-02-29"]) {
  test(`a source date is kept when it is a real day: ${value}`, () => {
    assert.equal(Extract.cleanDay(value), value);
    assert.equal(Brief.cleanDay(value), value);
    assert.equal(Extract.cleanSources([{ name: "A", text: "x", date: value }])[0].date, value);
  });
}

const BAD_DAYS = [
  ["empty text", ""],
  ["a day that does not exist", "2026-02-30"],
  ["the 29th of February in a year without one", "2025-02-29"],
  ["the 29th of February 1900", "1900-02-29"],
  ["month 13", "2026-13-01"],
  ["day 0", "2026-03-00"],
  ["a year before 1900", "1899-12-31"],
  ["a year after 2100", "2101-01-01"],
  ["day first", "03/04/2026"],
  ["no leading zeros", "2026-3-3"],
  ["a time after it", "2026-03-03T10:00"],
  ["a space before it", " 2026-03-03"],
  ["a line break after it", "2026-03-03\n"],
  ["words", "yesterday"],
  ["markup", "<img src=x onerror=alert(1)>"],
  ["a number", 20260303],
  ["nothing", null],
  ["undefined", undefined],
  ["a list", ["2026-03-03"]],
  ["an object", { toString: () => "2026-03-03" }],
  ["a huge text", "2026-03-03".repeat(5000)],
];
for (const [name, value] of BAD_DAYS) {
  test(`a source date is dropped when it is ${name}`, () => {
    assert.equal(Extract.cleanDay(value), "");
    assert.equal(Brief.cleanDay(value), "");
    assert.equal(Extract.cleanSources([{ name: "A", text: "x", date: value }])[0].date, "");
  });
}

test("a source with no date field gets an empty date, so old lists of sources still work", () => {
  assert.deepEqual(Extract.cleanSources([{ name: "A", text: "x" }]), [{ name: "A", text: "x", date: "" }]);
  const found = Extract.extract([{ name: "A", text: "They are hiring." }]);
  assert.equal(found.sources[0].date, "");
});

test("the date of a source rides along to the brief, and an inherited date is not read", () => {
  const brief = Brief.fromRules({}, Extract.extract([{ name: "A", text: "They are hiring.", date: "2026-05-01" }]));
  assert.deepEqual(brief.sources, [{ name: "A", chars: 16, date: "2026-05-01" }]);
  const sly = Object.create({ date: "2026-05-01" });
  sly.name = "A";
  sly.text = "They are hiring.";
  assert.equal(Extract.cleanSources([sly])[0].date, "");
});

test("the date of a source changes nothing the rules find", () => {
  const plain = Extract.extract(Sample.SOURCES.map((source) => ({ name: source.name, text: source.text })));
  const dated = Extract.extract(Sample.SOURCES);
  ["signals", "people", "numbers", "dates", "about", "categories", "chars"].forEach((part) => assert.deepEqual(dated[part], plain[part], part));
});

// ---- The number of days ----

for (const [typed, days] of [["", null], ["   ", null], ["0", 0], ["1", 1], ["30", 30], [" 90 ", 90], ["36500", 36500], [45, 45], [null, null], [undefined, null]]) {
  test(`the number of days reads ${JSON.stringify(typed)} as ${days}`, () => {
    assert.deepEqual(Brief.readLimit(typed), { ok: true, days });
  });
}

for (const typed of ["abc", "-1", "1.5", "1e3", "36501", "100000", "30 days", "0x10", "+5", "١٢", "3\n0", "<b>", "NaN", "Infinity"]) {
  test(`the number of days refuses ${JSON.stringify(typed)} and flags nothing`, () => {
    assert.deepEqual(Brief.readLimit(typed), { ok: false, days: null });
    const brief = briefOf([{ name: "A", text: "They are hiring.", date: "2020-01-01" }], TODAY, typed);
    assert.equal(brief.freshness.limit, null);
    assert.equal(brief.sources[0].stale, false);
    assert.deepEqual(Report.staleParts(brief), []);
  });
}

test("there is no built-in number of days: with nothing typed, no source is flagged however old", () => {
  const brief = briefOf([{ name: "A", text: "They are hiring.", date: "1900-01-01" }], TODAY, "");
  assert.equal(brief.freshness.limit, null);
  assert.equal(brief.freshness.stale, 0);
  assert.equal(brief.sources[0].stale, false);
  assert.equal(brief.sources[0].days, 46385);
  assert.deepEqual(Report.staleParts(brief), []);
});

// ---- The age of a source ----

const AGES = [
  ["2026-12-31", 0],
  ["2026-12-30", 1],
  ["2026-12-01", 30],
  ["2026-03-03", 303],
  ["2026-02-10", 324],
  ["2025-12-31", 365],
  ["2024-12-31", 730],
  ["2024-02-29", 1036],
  ["2027-01-01", -1],
];
for (const [date, days] of AGES) {
  test(`on ${TODAY} a source dated ${date} is ${days} days old`, () => {
    const brief = briefOf([{ name: "A", text: "They are hiring.", date }], TODAY, "");
    assert.equal(brief.sources[0].days, days);
    assert.equal(brief.sources[0].future, days < 0);
  });
}

test("the age counts calendar days across a leap day and a change of clocks", () => {
  assert.equal(briefOf([{ name: "A", text: "x y z", date: "2024-02-28" }], "2024-03-01", "").sources[0].days, 2);
  assert.equal(briefOf([{ name: "A", text: "x y z", date: "2025-02-28" }], "2025-03-01", "").sources[0].days, 1);
  assert.equal(briefOf([{ name: "A", text: "x y z", date: "2026-03-28" }], "2026-03-30", "").sources[0].days, 2);
  assert.equal(briefOf([{ name: "A", text: "x y z", date: "2026-10-24" }], "2026-10-26", "").sources[0].days, 2);
});

test("a source is flagged only when its age is more than the number of days, not when it is equal", () => {
  const sources = [{ name: "A", text: "They are hiring.", date: "2026-12-01" }];
  assert.equal(briefOf(sources, TODAY, "29").sources[0].stale, true);
  assert.equal(briefOf(sources, TODAY, "30").sources[0].stale, false);
  assert.equal(briefOf(sources, TODAY, "31").sources[0].stale, false);
  assert.equal(briefOf([{ name: "A", text: "They are hiring.", date: TODAY }], TODAY, "0").sources[0].stale, false);
  assert.equal(briefOf([{ name: "A", text: "They are hiring.", date: "2026-12-30" }], TODAY, "0").sources[0].stale, true);
});

test("a source with no date is never called old or fresh: the brief says its age is not known", () => {
  const brief = briefOf([{ name: "A", text: "They are hiring." }, { name: "B", text: "They are hiring too.", date: "2026-12-30" }], TODAY, "10");
  assert.equal(brief.sources[0].days, null);
  assert.equal(brief.sources[0].stale, false);
  assert.deepEqual(brief.freshness, { today: TODAY, limit: 10, dated: 1, undated: 1, future: 0, stale: 0 });
  assert.deepEqual(Report.staleParts(brief).map(Report.stalePartText), ["No dated source is older than 10 days.", "No date given, so the age is not known: A."]);
});

test("a source dated after today is not counted as old, and the brief says so", () => {
  const brief = briefOf([{ name: "A", text: "They are hiring.", date: "2027-02-01" }], TODAY, "5");
  assert.equal(brief.sources[0].stale, false);
  assert.equal(brief.freshness.future, 1);
  assert.equal(Report.ageWords(brief.sources[0]), "dated 2027-02-01, which is after today");
  assert.deepEqual(Report.staleParts(brief).map(Report.stalePartText), ["Dated after today, so not counted as old: A (dated 2027-02-01, which is after today)."]);
});

test("the words for an age: today, one day, many days, no date", () => {
  const words = (date) => Report.ageWords(briefOf([{ name: "A", text: "They are hiring.", date }], TODAY, "").sources[0]);
  assert.equal(words(TODAY), "dated 2026-12-31, today");
  assert.equal(words("2026-12-30"), "dated 2026-12-30, 1 day old");
  assert.equal(words("2026-03-03"), "dated 2026-03-03, 303 days old");
  assert.equal(words(""), "no date given");
});

for (const today of ["", "today", "2026-02-30", "31/12/2026", null, undefined, 20261231]) {
  test(`with no usable day for today (${JSON.stringify(today)}), dates are shown but no age is worked out and nothing is flagged`, () => {
    const brief = briefOf([{ name: "A", text: "They are hiring.", date: "2020-01-01" }], today, "30");
    assert.equal(brief.sources[0].days, null);
    assert.equal(brief.sources[0].stale, false);
    assert.equal(brief.freshness.limit, null);
    assert.equal(brief.freshness.today, "");
    assert.equal(Report.ageWords(brief.sources[0]), "dated 2020-01-01");
  });
}

test("working out the ages twice gives the same brief, and a changed number of days is picked up", () => {
  const brief = briefOf(Sample.SOURCES, TODAY, "180");
  const first = JSON.stringify(brief);
  Brief.stamp(brief, TODAY, "180");
  assert.equal(JSON.stringify(brief), first);
  Brief.stamp(brief, TODAY, "320");
  assert.deepEqual(brief.sources.map((source) => source.stale), [false, false, false, true]);
  Brief.stamp(brief, TODAY, "");
  assert.deepEqual(brief.sources.map((source) => source.stale), [false, false, false, false]);
});

test("the dates of an AI brief are set by position, and only when the list lines up", () => {
  const make = () => ({ sources: [{ name: "A", chars: 3 }, { name: "B", chars: 4 }] });
  assert.deepEqual(Brief.setDates(make(), ["2026-01-02", ""]).sources.map((source) => source.date), ["2026-01-02", ""]);
  assert.deepEqual(Brief.setDates(make(), ["2026-01-02", "<script>"]).sources.map((source) => source.date), ["2026-01-02", ""]);
  for (const bad of [[], ["2026-01-02"], ["2026-01-02", "", ""], null, undefined, "2026-01-02", { length: 2 }]) {
    assert.deepEqual(Brief.setDates(make(), bad).sources.map((source) => source.date), [undefined, undefined]);
  }
});

// ---- The brief and the Markdown say it ----

test("with no date and no number of days, the list of sources reads as it did before", () => {
  const brief = briefOf([{ name: "Notes", text: "They are hiring." }], TODAY, "");
  assert.equal(Report.showAges(brief), false);
  assert.match(Report.buildMarkdown(brief), /\*\*Sources:\*\* Notes \(16 characters\)\n/);
  assert.doesNotMatch(Report.buildMarkdown(brief), /dated|days old|no date given|Older than/);
});

test("a brief that was never given ages still builds, as it did before", () => {
  const brief = Brief.fromRules({ account: "Vellacourt Tools" }, Extract.extract([{ name: "Notes", text: "They are hiring.", date: "2026-01-01" }]));
  assert.equal(Report.showAges(brief), false);
  assert.match(Report.buildMarkdown(brief), /\*\*Sources:\*\* Notes \(16 characters\)\n/);
});

test("with a date on one source, every source says its date or that it has none", () => {
  const brief = briefOf([{ name: "Notes", text: "They are hiring.", date: "2026-12-01" }, { name: "Site", text: "They are a maker." }], TODAY, "");
  assert.match(Report.buildMarkdown(brief), /\*\*Sources:\*\* Notes \(16 characters, dated 2026-12-01, 30 days old\); Site \(17 characters, no date given\)\n/);
  assert.doesNotMatch(Report.buildMarkdown(brief), /Older than/);
});

test("the example on 2026-12-31 with 180 days typed flags three sources and names the one with no date", () => {
  const brief = briefOf(Sample.SOURCES, TODAY, "180");
  assert.deepEqual(brief.freshness, { today: TODAY, limit: 180, dated: 3, undated: 1, future: 0, stale: 3 });
  assert.deepEqual(brief.sources.map((source) => [source.name, source.date, source.days, source.stale]), [
    ["Rep notes", "2026-03-03", 303, true],
    ["CRM row", "2026-03-03", 303, true],
    ["Company site, About page", "", null, false],
    ["Press release", "2026-02-10", 324, true],
  ]);
  const markdown = Report.buildMarkdown(brief);
  assert.match(markdown, /\*\*Older than 180 days:\*\* Rep notes \(dated 2026-03-03, 303 days old\); CRM row \(dated 2026-03-03, 303 days old\); Press release \(dated 2026-02-10, 324 days old\)\n/);
  assert.match(markdown, /\*\*No date given, so the age is not known:\*\* Company site, About page\n/);
});

test("a hostile source name is escaped in the lines about old sources", () => {
  const brief = briefOf([{ name: "<img src=x> [a](http://bad.example) @admin", text: "They are hiring.", date: "2020-01-01" }], TODAY, "1");
  const markdown = Report.buildMarkdown(brief);
  assert.doesNotMatch(markdown, /<img|[^\\]\]\(http|@admin/);
  assert.match(markdown, /\*\*Older than 1 day:\*\* &lt;img src=x&gt; \\\[a\\\]\(http\\:\/\/bad\.example\) @<!-- -->admin \(dated 2020-01-01, 2556 days old\)/);
});

// ---- Dates written as numbers ----

const READINGS = [
  // text, no choice, day first, month first
  ["03/04/2026", "ambiguous: 3 April 2026 or 4 March 2026", "read day first as 3 April 2026", "read month first as 4 March 2026"],
  ["3/4/2026", "ambiguous: 3 April 2026 or 4 March 2026", "read day first as 3 April 2026", "read month first as 4 March 2026"],
  ["03.04.2026", "ambiguous: 3 April 2026 or 4 March 2026", "read day first as 3 April 2026", "read month first as 4 March 2026"],
  ["03-04-2026", "ambiguous: 3 April 2026 or 4 March 2026", "read day first as 3 April 2026", "read month first as 4 March 2026"],
  ["12/11/2026", "ambiguous: 12 November 2026 or 11 December 2026", "read day first as 12 November 2026", "read month first as 11 December 2026"],
  ["01/12/1999", "ambiguous: 1 December 1999 or 12 January 1999", "read day first as 1 December 1999", "read month first as 12 January 1999"],
  ["25/04/2026", "which can only be 25 April 2026", "which can only be 25 April 2026", "which can only be 25 April 2026"],
  ["04/25/2026", "which can only be 25 April 2026", "which can only be 25 April 2026", "which can only be 25 April 2026"],
  ["13/01/2026", "which can only be 13 January 2026", "which can only be 13 January 2026", "which can only be 13 January 2026"],
  ["05/05/2026", "which can only be 5 May 2026", "which can only be 5 May 2026", "which can only be 5 May 2026"],
  ["29/02/2024", "which can only be 29 February 2024", "which can only be 29 February 2024", "which can only be 29 February 2024"],
  ["31/12/2026", "which can only be 31 December 2026", "which can only be 31 December 2026", "which can only be 31 December 2026"],
  // The 31st of a month with 30 days leaves one reading that is a real day.
  ["31/1/2026", "which can only be 31 January 2026", "which can only be 31 January 2026", "which can only be 31 January 2026"],
  ["02/11/2026", "ambiguous: 2 November 2026 or 11 February 2026", "read day first as 2 November 2026", "read month first as 11 February 2026"],
];
for (const [text, none, dayFirst, monthFirst] of READINGS) {
  test(`the date ${text} is shown with how it was read, and never guessed`, () => {
    assert.deepEqual(datesOf(`Renewal due ${text}.`, ""), [text + ", " + none]);
    assert.deepEqual(datesOf(`Renewal due ${text}.`, "dmy"), [text + ", " + dayFirst]);
    assert.deepEqual(datesOf(`Renewal due ${text}.`, "mdy"), [text + ", " + monthFirst]);
  });
}

for (const text of ["31/02/2026", "30/02/2024", "29/02/2025", "13/13/2026", "00/05/2026", "05/00/2026", "32/01/2026", "31/04/2026", "04/31/2026", "99/99/2026"]) {
  test(`${text} is no real day in either reading, so it is not listed as a date`, () => {
    assert.equal(Extract.readNumericDate(text, ""), null);
    for (const order of ["", "dmy", "mdy"]) assert.deepEqual(datesOf(`Renewal due ${text}.`, order), []);
  });
}

for (const text of ["03/04/26", "3/4", "03/04/20260", "003/04/2026", "03/04-2026", "03.04/2026", "1/2/3/2026", "v1.2.2026", "A03/04/2026", "03/04/2026th", "03/04/3026", "03/04/1899", "12:30/2026", "555-0142"]) {
  test(`${text} is not read as a date written as numbers`, () => {
    for (const order of ["", "dmy", "mdy"]) assert.deepEqual(datesOf(`Value ${text} here`, order).filter((found) => /read|ambiguous|can only/.test(found)), []);
  });
}

test("a date read two ways is counted, and the brief says how to settle it", () => {
  const found = Extract.extract([{ name: "Notes", text: "Renewal due 03/04/2026. Review on 05/06/2026. Signed 25/04/2026." }]);
  assert.equal(found.ambiguousDates, 2);
  assert.equal(found.dateOrder, "");
  const note = Brief.fromRules({}, found).sections[1].note;
  assert.match(note, /2 dates are written as two numbers and a year and could be read two ways\. They are marked ambiguous, not guessed\. Choose day first or month first in step 1 to read them\.$/);
  const one = Brief.fromRules({}, Extract.extract([{ name: "Notes", text: "Renewal due 03/04/2026." }])).sections[1].note;
  assert.match(one, /1 date is written as two numbers and a year and could be read two ways\. It is marked ambiguous, not guessed\. Choose day first or month first in step 1 to read it\.$/);
});

test("once day first or month first is chosen, nothing is counted as ambiguous and the note is gone", () => {
  for (const order of ["dmy", "mdy"]) {
    const found = Extract.extract([{ name: "Notes", text: "Renewal due 03/04/2026. They are hiring." }], null, { dateOrder: order });
    assert.equal(found.ambiguousDates, 0);
    assert.equal(found.dateOrder, order);
    assert.doesNotMatch(Brief.fromRules({}, found).sections[1].note, /ambiguous/);
  }
});

for (const order of ["ymd", "DMY", "dmy ", "day", 1, true, null, undefined, {}, [], ["dmy"], "__proto__", "<script>"]) {
  test(`an order that is not one of the two (${JSON.stringify(order)}) is treated as not chosen`, () => {
    assert.equal(Extract.cleanDateOrder(order), "");
    assert.deepEqual(datesOf("Renewal due 03/04/2026.", order), ["03/04/2026, ambiguous: 3 April 2026 or 4 March 2026"]);
  });
}

test("the options can be left out, or be of the wrong shape, and nothing is chosen", () => {
  for (const options of [undefined, null, "dmy", 7, [], ["dmy"], Object.create({ dateOrder: "dmy" })]) {
    const found = Extract.extract([{ name: "Notes", text: "Renewal due 03/04/2026." }], null, options);
    assert.equal(found.dateOrder, "");
    assert.equal(found.ambiguousDates, 1);
  }
});

test("the dates the rules already found are found as before, beside a date written as numbers", () => {
  const text = "Call on March 3, 2026. Gone by Q3 2026. Last activity: 2026-03-03. Founded in 2009. Renewal 03/04/2026.";
  assert.deepEqual(datesOf(text, ""), ["March 3, 2026", "Q3 2026", "2026-03-03", "in 2009", "03/04/2026, ambiguous: 3 April 2026 or 4 March 2026"]);
});

test("a date written year first is never read as two numbers and a year", () => {
  assert.deepEqual(datesOf("Last activity: 2026-03-04 and 2026-12-11.", "mdy"), ["2026-03-04", "2026-12-11"]);
});

test("the same date written twice in a source is listed once, and each source lists its own", () => {
  const found = Extract.extract([
    { name: "A", text: "Due 03/04/2026. Again 03/04/2026." },
    { name: "B", text: "Due 03/04/2026." },
  ]);
  assert.deepEqual(found.dates.map((item) => [item.text.slice(0, 10), item.sourceName]), [["03/04/2026", "A"], ["03/04/2026", "B"]]);
  assert.equal(found.ambiguousDates, 2);
});

test("at most 24 dates are kept, and a long run of numbers does not slow the rules", () => {
  let text = "";
  for (let i = 0; i < 4000; i++) text += (i % 28 + 1) + "/" + (i % 12 + 1) + "/2026 ";
  const started = Date.now();
  const found = Extract.extract([{ name: "A", text }]);
  assert.ok(found.dates.length <= Extract.LIMITS.dates);
  assert.ok(Date.now() - started < 2000);
  const hostile = "1/".repeat(9000) + "2026";
  const again = Date.now();
  Extract.extract([{ name: "A", text: hostile }]);
  assert.ok(Date.now() - again < 2000);
});

test("a date beside markup is found as text, and its text holds nothing but the date and the reading", () => {
  const found = datesOf("<b>03/04/2026</b> <script>05/06/2026</script>", "dmy");
  assert.deepEqual(found, ["03/04/2026, read day first as 3 April 2026", "05/06/2026, read day first as 5 June 2026"]);
});

test("the example's own dates are unchanged by any choice of order", () => {
  for (const order of ["", "dmy", "mdy"]) {
    const found = Extract.extract(Sample.SOURCES, null, { dateOrder: order });
    assert.deepEqual(found.dates.map((item) => item.text), ["March 3, 2026", "Q3 2026", "2026-03-03", "in 2009", "February 10, 2026", "January 2026"]);
    assert.equal(found.ambiguousDates, 0);
  }
});

test("the second example account has two dates that could be read two ways and one that can only be read one way", () => {
  const texts = (order) => Extract.extract(Sample.SECOND.SOURCES, null, { dateOrder: order }).dates.map((item) => item.text);
  assert.deepEqual(texts(""), [
    "09/12/2026, ambiguous: 9 December 2026 or 12 September 2026",
    "28/02/2027, which can only be 28 February 2027",
    "November 2026",
    "06/05/2026, ambiguous: 6 May 2026 or 5 June 2026",
    "by 2027",
  ]);
  assert.deepEqual(texts("dmy").filter((text) => /read/.test(text)), ["09/12/2026, read day first as 9 December 2026", "06/05/2026, read day first as 6 May 2026"]);
  assert.deepEqual(texts("mdy").filter((text) => /read/.test(text)), ["09/12/2026, read month first as 12 September 2026", "06/05/2026, read month first as 5 June 2026"]);
  assert.equal(Extract.extract(Sample.SECOND.SOURCES).ambiguousDates, 2);
});

// ---- Two dates written as a range ----

const RANGES = [
  ["03/04/2026-05/04/2026", ["03/04/2026", "05/04/2026"]],
  ["25/04/2026-28/04/2026", ["25/04/2026", "28/04/2026"]],
  ["03.04.2026-05.04.2026", ["03.04.2026", "05.04.2026"]],
  ["03-04-2026-05-04-2026", ["03-04-2026", "05-04-2026"]],
  ["3/4/2026-5/4/2026", ["3/4/2026", "5/4/2026"]],
  ["03/04/2026/05/04/2026", ["03/04/2026", "05/04/2026"]],
  ["03/04/2026.05/04/2026", ["03/04/2026", "05/04/2026"]],
  ["01/02/2026-03/02/2026-05/02/2026", ["01/02/2026", "03/02/2026", "05/02/2026"]],
  ["03/04/2026 - 05/04/2026", ["03/04/2026", "05/04/2026"]],
  ["03/04/2026\u201305/04/2026", ["03/04/2026", "05/04/2026"]],
];
for (const [text, dates] of RANGES) {
  test(`both dates of the range ${JSON.stringify(text)} are read, each on its own`, () => {
    for (const order of ["", "dmy", "mdy"]) {
      const found = datesOf(`Trial runs ${text} this year.`, order);
      assert.deepEqual(found.map((item) => item.split(",")[0]), dates, order);
      // Each is read just as it is when it stands alone.
      found.forEach((item, index) => assert.deepEqual([item], datesOf(`Due ${dates[index]}.`, order)));
    }
  });
}

test("a range read day first and month first says how each of its two dates was read", () => {
  assert.deepEqual(datesOf("Trial runs 03/04/2026-05/04/2026.", ""), ["03/04/2026, ambiguous: 3 April 2026 or 4 March 2026", "05/04/2026, ambiguous: 5 April 2026 or 4 May 2026"]);
  assert.deepEqual(datesOf("Trial runs 03/04/2026-05/04/2026.", "dmy"), ["03/04/2026, read day first as 3 April 2026", "05/04/2026, read day first as 5 April 2026"]);
  assert.deepEqual(datesOf("Trial runs 03/04/2026-05/04/2026.", "mdy"), ["03/04/2026, read month first as 4 March 2026", "05/04/2026, read month first as 4 May 2026"]);
});

for (const text of ["1/2/3/2026", "12/03/04/2026", "1-2-3-2026", "1.2.3.2026", "1/2/3/2026-4/5/2026", "2026-03/04/2026", "2026-03-04/05/2026", "12-03/04/2026", "5-03/04/2026", "0.03/04/2026", "03/04/20265/04/2026", "x03/04/2026-05/04/2026"]) {
  test(`in ${text} no part of a longer run of numbers is read as a date`, () => {
    for (const order of ["", "dmy", "mdy"]) assert.deepEqual(datesOf(`Value ${text} here`, order).filter((found) => /read|ambiguous|can only/.test(found)), [], order);
  });
}

test("a long run of dates joined by hyphens does not slow the rules", () => {
  const started = Date.now();
  Extract.extract([{ name: "Notes", text: "03/04/2026-".repeat(3000) + " " + "1/2/".repeat(8000) + " " + "12-".repeat(12000) }], null, { dateOrder: "" });
  assert.ok(Date.now() - started < 3000);
});

// ---- A chain of joined dates of any length ----

const day = (n) => String(n).padStart(2, "0") + "/04/2026";
for (const count of [4, 5, 6, 8]) {
  for (const mark of ["-", "/", "."]) {
    test(`every one of ${count} dates joined by ${JSON.stringify(mark)} is read, the fifth onward too`, () => {
      const dates = Array.from({ length: count }, (_, i) => day(13 + i * 2));
      for (const order of ["", "dmy", "mdy"]) {
        const found = datesOf(`Trial runs ${dates.join(mark)} this year.`, order);
        assert.deepEqual(found.map((item) => item.split(",")[0]), dates, order);
        found.forEach((item, index) => assert.deepEqual([item], datesOf(`Due ${dates[index]}.`, order)));
      }
    });
  }
}

test("a chain of five dates that can each be read two ways counts five ambiguous dates", () => {
  const text = "03/04/2026-05/04/2026-07/04/2026-09/04/2026-11/04/2026";
  assert.deepEqual(datesOf(`Runs ${text}.`, "").map((item) => item.split(",")[0]), text.split("-"));
  assert.equal(Extract.extract([{ name: "Notes", text: `Runs ${text}.` }]).ambiguousDates, 5);
});

test("a date that is no real day inside a chain does not stop the dates after it from being read", () => {
  assert.deepEqual(datesOf("Runs 13/04/2026-31/02/2026-15/04/2026-99/99/2026-17/04/2026-19/04/2026.", "").map((item) => item.split(",")[0]), ["13/04/2026", "15/04/2026", "17/04/2026", "19/04/2026"]);
});

const LONG = "03/04/2026-05/04/2026-07/04/2026-09/04/2026-11/04/2026-13/04/2026";
for (const text of ["A" + LONG, "1." + LONG, "1/2/3/2026-" + LONG.slice(11), "7-" + LONG, "x" + LONG, "2026-" + LONG, "12/" + LONG]) {
  test(`in ${text} no date of a long chain that starts inside a longer run is read`, () => {
    for (const order of ["", "dmy", "mdy"]) assert.deepEqual(datesOf(`Value ${text} here`, order).filter((found) => /read|ambiguous|can only/.test(found)), [], order);
  });
}

test("a chain that is broken in the middle is read up to the break, and again from the next clean start", () => {
  assert.deepEqual(datesOf("Runs 13/04/2026-15/04/2026-x17/04/2026-19/04/2026 and 21/04/2026-23/04/2026.", "").map((item) => item.split(",")[0]), ["13/04/2026", "15/04/2026", "21/04/2026", "23/04/2026"]);
});

// The budget on the clock is a wide one. The inputs are the worst the pattern can be given,
// spread over six sources so that all 110,000 characters are read.
test("110,000 characters of joined dates, or of text that only looks like them, do not slow the rules", () => {
  const started = Date.now();
  const sources = (text) => Array.from({ length: 6 }, (_, i) => ({ name: "Notes " + i, text: text.slice(i * 20000, (i + 1) * 20000) }));
  for (const text of ["03/04/2026-".repeat(10000), "A" + "03/04/2026-".repeat(10000), "1/2/".repeat(27500), "12-".repeat(36666), "03/04/2026-x".repeat(9166), "3/4/20".repeat(18333), "2026-02-30 ".repeat(10000)]) {
    assert.ok(text.length >= 109990 && text.length <= 110001, String(text.length));
    assert.ok(Extract.extract(sources(text), null, { dateOrder: "" }).chars >= 109990);
  }
  assert.ok(Date.now() - started < 20000);
});

// ---- A date written year first must be a real day ----

for (const text of ["2026-02-30", "2026-13-01", "2026-00-10", "2026-04-31", "2025-02-29", "2026-12-00", "2026-12-32"]) {
  test(`${text} is no day that exists, so it is not listed as a date`, () => {
    assert.deepEqual(datesOf(`Renewal due ${text} then.`, ""), []);
    // A real day beside it is still listed.
    assert.deepEqual(datesOf(`Renewal due ${text} or 2026-03-03.`, ""), ["2026-03-03"]);
  });
}

for (const text of ["2026-02-28", "2024-02-29", "2026-12-31", "2026-01-01", "1999-04-30"]) {
  test(`${text} is a real day written year first, so it is listed as written`, () => {
    assert.deepEqual(datesOf(`Renewal due ${text} then.`, ""), [text]);
  });
}
