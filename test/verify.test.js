// Tests for the quote check: what counts as found in the sources, what
// does not, and input written to get a made-up quote past it.
const test = require("node:test");
const assert = require("node:assert/strict");
const Verify = require("../verify.js");

const sources = Verify.prepare([
  { name: "Notes", text: "They are migrating off a legacy dispatch system.\nBudget owner is unclear." },
  { name: "Press", text: "\u201cWe expect to add 60 trucks,\u201d said the COO. It\u2019s a big year \u2014 truly." },
]);
const check = (quote, claimed) => Verify.check(quote, sources, claimed === undefined ? -1 : claimed);

test("a quote copied word for word is found, with the source it is in", () => {
  assert.deepEqual(check("They are migrating off a legacy dispatch system."), { found: true, source: 0, moved: false, reason: "" });
});

test("a piece of a sentence is found", () => {
  assert.equal(check("migrating off a legacy dispatch system").found, true);
});

test("capitals are ignored", () => {
  assert.equal(check("THEY ARE MIGRATING off a Legacy dispatch system").found, true);
});

test("extra spaces, tabs and line breaks are ignored", () => {
  assert.equal(check("  They   are\tmigrating\noff a legacy   dispatch system. ").found, true);
});

test("a quote may run across a line break in the source", () => {
  assert.equal(check("legacy dispatch system. Budget owner is unclear.").found, true);
});

test("curly and straight quote marks are treated as the same", () => {
  assert.equal(check('"We expect to add 60 trucks," said the COO.').found, true);
  assert.equal(check("It's a big year").found, true);
});

test("kinds of dash are treated as the same", () => {
  assert.equal(check("a big year - truly").found, true);
});

test("a non-breaking space is treated as a space", () => {
  assert.equal(check("legacy\u00a0dispatch\u00a0system").found, true);
});

test("quote marks wrapped around the whole quote are set aside", () => {
  assert.equal(check('"Budget owner is unclear."').found, true);
  assert.equal(check("'Budget owner is unclear.'").found, true);
});

test("dots at the start or the end that stand for left-out text are set aside", () => {
  assert.equal(check("...migrating off a legacy dispatch system...").found, true);
  assert.equal(check("\u2026migrating off a legacy dispatch system\u2026").found, true);
});

const madeUp = {
  "a changed word": "They are migrating off a modern dispatch system.",
  "an added word": "They are quickly migrating off a legacy dispatch system.",
  "a dropped word": "They are migrating a legacy dispatch system.",
  "a changed number": "We expect to add 90 trucks",
  "two true pieces joined": "They are migrating off a legacy dispatch system. said the COO.",
  "dots in the middle for left-out text": "They are migrating ... dispatch system.",
  "words in another order": "a legacy dispatch system they are migrating off",
  "a paraphrase": "The company is replacing its old dispatch software.",
  "a sentence that is nowhere": "They signed a three year contract in May.",
  "the letters with no spaces": "Theyaremigratingoffalegacydispatchsystem",
  "a lookalike letter": "They are migrating off a legacy dispatch syst\u0435m.",
};
for (const [name, quote] of Object.entries(madeUp)) {
  test(`a quote that is not in the sources is not found: ${name}`, () => {
    assert.deepEqual(check(quote), { found: false, source: -1, moved: false, reason: "Not found in your sources." });
  });
}

test("an empty quote is not found, with its own reason", () => {
  for (const quote of ["", "   ", '""', "...", null, undefined]) {
    const result = check(quote);
    assert.equal(result.found, false);
    assert.equal(result.reason, Verify.REASONS.empty);
  }
});

test("a quote under 8 characters is too short to check and is not found", () => {
  assert.equal(Verify.MIN_CHARS, 8);
  for (const quote of ["a", "the", "trucks", "is a", '"legacy"']) {
    const result = check(quote);
    assert.equal(result.found, false, quote);
    assert.equal(result.reason, Verify.REASONS.short);
  }
  assert.equal(check("a legacy").found, true);
});

test("a quote that is not text is turned into text and checked, never trusted", () => {
  assert.equal(check(12345678).found, false);
  assert.equal(check({ toString: () => "Budget owner is unclear." }).found, true);
  assert.equal(check(["Budget owner is unclear."]).found, true);
  assert.equal(check({}).found, false);
});

test("a quote found in the source the model named is not marked as moved", () => {
  assert.deepEqual(check("Budget owner is unclear.", 0), { found: true, source: 0, moved: false, reason: "" });
});

test("a quote found in a different source than the one named reports where it really is", () => {
  assert.deepEqual(check("Budget owner is unclear.", 1), { found: true, source: 0, moved: true, reason: "" });
});

test("a source number that does not exist is ignored, and the quote is still looked for", () => {
  for (const claimed of [-1, 2, 99, 1.5, NaN, "0", null, undefined, {}]) {
    const result = Verify.check("Budget owner is unclear.", sources, claimed);
    assert.equal(result.found, true);
    assert.equal(result.source, 0);
  }
});

test("naming a real source does not make a made-up quote pass", () => {
  assert.equal(check("They signed a three year contract.", 0).found, false);
});

test("with no sources nothing is found", () => {
  for (const list of [[], null, undefined, "text", {}]) {
    assert.equal(Verify.check("Budget owner is unclear.", Verify.prepare(list), 0).found, false);
  }
});

test("a quote is looked for in the sources only, never in a source's name", () => {
  const prepared = Verify.prepare([{ name: "They signed a contract", text: "Nothing of note here." }]);
  assert.equal(Verify.check("They signed a contract", prepared, 0).found, false);
});

test("a source of the wrong shape is read as empty text", () => {
  const prepared = Verify.prepare([null, { name: 7 }, { text: "Budget owner is unclear." }]);
  assert.deepEqual(Verify.check("Budget owner is unclear.", prepared, -1), { found: true, source: 2, moved: false, reason: "" });
});

test("a quote holding pattern characters is compared as plain text", () => {
  const prepared = Verify.prepare([{ name: "A", text: "Price is $5.00 (list) [draft] a+b?" }]);
  assert.equal(Verify.check("$5.00 (list) [draft] a+b?", prepared, 0).found, true);
  assert.equal(Verify.check(".* (list) [draft]", prepared, 0).found, false);
});

test("markup in a quote is compared as plain text like anything else", () => {
  const prepared = Verify.prepare([{ name: "A", text: "See <b>bold</b> claims here." }]);
  assert.equal(Verify.check("<b>bold</b> claims", prepared, 0).found, true);
  assert.equal(Verify.check("<script>alert(1)</script>", prepared, 0).found, false);
});

test("a name is found when it appears in any source, whatever its capitals", () => {
  const prepared = Verify.prepare([{ name: "A", text: "Call with Teodor  Vasska today." }]);
  assert.equal(Verify.mentions("teodor vasska", prepared), true);
  assert.equal(Verify.mentions("Teodor Vasska", prepared), true);
  assert.equal(Verify.mentions("Odalys Fenwright", prepared), false);
  assert.equal(Verify.mentions("", prepared), false);
  assert.equal(Verify.mentions("T", prepared), false);
});

test("the clean-up keeps every letter and digit, so two different quotes never become the same", () => {
  assert.equal(Verify.normalize("  A\u00a0B\n\nC  "), "a b c");
  assert.notEqual(Verify.normalize("60 trucks"), Verify.normalize("90 trucks"));
  assert.notEqual(Verify.normalize("can not"), Verify.normalize("cannot"));
});

test("a very long quote and a very long source are handled without trouble", () => {
  const text = "word ".repeat(40000);
  const prepared = Verify.prepare([{ name: "A", text }]);
  assert.equal(Verify.check("word ".repeat(2000), prepared, 0).found, true);
  assert.equal(Verify.check("word ".repeat(2000) + "other", prepared, 0).found, false);
});

// ---- Whole words only ----

const whole = Verify.prepare([
  { name: "Notes", text: "They are never going public. The board has not approved the plan.\nThe annual review is also due. We have 1,200 drivers and $12.5 million in revenue." },
  { name: "Other", text: "Le caf\u00e9 ouvre. Stra\u00dfenbahn f\u00e4hrt. 2026\u5e74\u306e\u8a08\u753b\u3067\u3059. Naïve plan (draft) ends here" },
]);
const inWhole = (quote) => Verify.check(quote, whole, -1).found;

test("a quote that starts in the middle of a word is not found, so a changed word cannot pass", () => {
  assert.equal(inWhole("they are never going public"), true);
  assert.equal(inWhole("ever going public"), false);
  assert.equal(inWhole("e approved the plan"), false);
  assert.equal(inWhole("has not approved the plan"), true);
});

test("a quote that ends in the middle of a word is not found", () => {
  assert.equal(inWhole("never going pub"), false);
  assert.equal(inWhole("The board has not approv"), false);
  assert.equal(inWhole("never going public"), true);
});

test("a quote that starts or ends inside a number is not found", () => {
  assert.equal(inWhole("We have 1,200 drivers"), true);
  assert.equal(inWhole("We have 1,20"), false);
  assert.equal(inWhole("200 drivers and"), false);
  assert.equal(inWhole("drivers and $12"), false);
  assert.equal(inWhole("5 million in revenue"), false);
  assert.equal(inWhole("$12.5 million in revenue"), true);
});

test("a quote may start or end at the edge of a source, or beside punctuation", () => {
  assert.equal(inWhole("They are never going public."), true);
  assert.equal(inWhole("million in revenue."), true);
  assert.equal(inWhole("million in revenue"), true);
  assert.equal(inWhole("plan (draft) ends here"), true);
  assert.equal(inWhole("Na\u00efve plan (draft"), true);
});

test("the whole word rule knows letters and digits in any script", () => {
  assert.equal(inWhole("Le caf\u00e9 ouvre"), true);
  assert.equal(inWhole("Le caf\u00e9 ouv"), false);
  assert.equal(inWhole("a\u00dfenbahn f\u00e4hrt"), false);
  assert.equal(inWhole("Stra\u00dfenbahn f\u00e4hrt"), true);
  assert.equal(inWhole("026\u5e74\u306e\u8a08\u753b\u3067\u3059"), false);
  const marks = Verify.prepare([{ name: "A", text: "The cafe\u0301 opens today. \ud835\udc00\ud835\udc01 testing here." }]);
  assert.equal(Verify.check("The cafe opens", marks, 0).found, false);
  assert.equal(Verify.check("The cafe", marks, 0).found, false);
  assert.equal(Verify.check("\ud835\udc01 testing here", marks, 0).found, false);
  assert.equal(Verify.check("testing here", marks, 0).found, true);
});

test("a quote that fails at its first place in a source is still found at a later, whole place", () => {
  const prepared = Verify.prepare([{ name: "A", text: "Whenever going public came up they laughed. Is ever going public an option?" }]);
  assert.equal(Verify.check("ever going public", prepared, 0).found, true);
  const none = Verify.prepare([{ name: "A", text: "Whenever going public came up. Whenever going public again." }]);
  assert.equal(Verify.check("ever going public", none, 0).found, false);
});

test("a name is found only as whole words, never as a piece of another word", () => {
  assert.equal(Verify.mentions("Ann", whole), false);
  assert.equal(Verify.mentions("Al", whole), false);
  assert.equal(Verify.mentions("ve", whole), false);
  assert.equal(Verify.mentions("board", whole), true);
  const people = Verify.prepare([{ name: "A", text: "Ann Lee and Al met Joanne Leeson. Dr. O'Neil-Smith (CFO) joined." }]);
  assert.equal(Verify.mentions("Ann", people), true);
  assert.equal(Verify.mentions("Al", people), true);
  assert.equal(Verify.mentions("Ann Lee", people), true);
  assert.equal(Verify.mentions("Anne Lees", people), false);
  assert.equal(Verify.mentions("Anne Lee", people), false);
  assert.equal(Verify.mentions("Joanne Lee", people), false);
  assert.equal(Verify.mentions("O'Neil-Smith", people), true);
  assert.equal(Verify.mentions("Neil", people), true);
  assert.equal(Verify.mentions("Nei", people), false);
});

test("the whole word check stays quick when a quote matches at many places that are not whole", () => {
  const prepared = Verify.prepare([{ name: "A", text: "xab".repeat(7000) }]);
  const started = Date.now();
  assert.equal(Verify.check("abxabxabxab", prepared, 0).found, false);
  assert.ok(Date.now() - started < 2000);
});
