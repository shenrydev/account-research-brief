// Tests for the profile file: what it holds, that it reads back, and that
// anything not exactly the shape this tool writes is refused whole.
const test = require("node:test");
const assert = require("node:assert/strict");
const Profile = require("../profile.js");
const Extract = require("../extract.js");

const norm = Extract.normalizeCategories;
const profile = { sell: "Shelving for warehouses", buyers: "Warehouse managers", signalWords: Extract.defaultCategories() };
const text = Profile.toText(profile);
const packed = () => JSON.parse(text);
const from = (value) => Profile.fromText(typeof value === "string" ? value : JSON.stringify(value), norm);

test("a saved profile holds the format, the version, the offer and the signal words, and nothing else", () => {
  const value = packed();
  assert.deepEqual(Object.keys(value), ["format", "version", "profile"]);
  assert.equal(value.format, "account-research-brief-profile");
  assert.equal(value.version, 1);
  assert.deepEqual(Object.keys(value.profile), ["sell", "buyers", "signalWords"]);
  assert.deepEqual(value.profile.signalWords, Extract.DEFAULT_CATEGORIES);
});

test("a saved profile reads back the same", () => {
  assert.deepEqual(from(text), { ok: true, profile });
});

test("the file is readable text that ends with a line break", () => {
  assert.match(text, /^\{\n  "format": "account-research-brief-profile",\n/);
  assert.ok(text.endsWith("}\n"));
});

test("anything else handed to the writer does not reach the file", () => {
  const out = Profile.toText(Object.assign({ apiKey: "sk-test-0000000000000000-not-a-real-key", account: "Secret Account", sources: [{ name: "Notes", text: "Secret pasted text" }], brief: "Secret brief" }, profile));
  assert.doesNotMatch(out, /sk-test|Secret/);
  assert.deepEqual(JSON.parse(out), packed());
});

test("a group in the writer's list contributes its name and words only", () => {
  const out = Profile.toText({ sell: "", buyers: "", signalWords: [{ label: "Pain", terms: ["late"], secret: "Secret" }] });
  assert.doesNotMatch(out, /Secret/);
});

test("the offer may be empty", () => {
  const read = from(Profile.toText({ sell: "", buyers: "", signalWords: profile.signalWords }));
  assert.equal(read.ok, true);
  assert.equal(read.profile.sell, "");
});

test("a file with a byte order mark or Windows line ends still reads", () => {
  assert.equal(from("\ufeff" + text).ok, true);
  assert.equal(from(text.replace(/\n/g, "\r\n")).ok, true);
});

test("offer text keeps its line breaks and loses control characters", () => {
  assert.equal(Profile.cleanOfferText("a\r\nb\u0000c\u202ed"), "a\nb c d");
});

test("offer text is cut at 600 characters by the writer", () => {
  const out = JSON.parse(Profile.toText({ sell: "x".repeat(900), buyers: "", signalWords: profile.signalWords }));
  assert.equal(out.profile.sell.length, 600);
});

const change = (edit) => {
  const value = packed();
  edit(value);
  return value;
};
const refused = {
  "not JSON": "not json at all",
  "an empty file": "",
  "a list": [],
  "a number": 7,
  "nothing": null,
  "another tool's file": { format: "icp-account-scorer-profile", version: 1, profile: {} },
  "no format": change((v) => delete v.format),
  "version as text": change((v) => (v.version = "1")),
  "version 0": change((v) => (v.version = 0)),
  "an extra top-level part": change((v) => (v.extra = 1)),
  "a key in the file": change((v) => (v.profile.apiKey = "sk-test-0000000000000000-not-a-real-key")),
  "sources in the file": change((v) => (v.profile.sources = [{ name: "Notes", text: "text" }])),
  "an account in the file": change((v) => (v.profile.account = "Acct")),
  "no offer": change((v) => delete v.profile.sell),
  "offer as a number": change((v) => (v.profile.sell = 7)),
  "offer as a list": change((v) => (v.profile.buyers = ["a"])),
  "offer too long": change((v) => (v.profile.sell = "x".repeat(601))),
  "signal words as text": change((v) => (v.profile.signalWords = "Hiring: hire")),
  "no signal words": change((v) => (v.profile.signalWords = [])),
  "too many groups": change((v) => (v.profile.signalWords = new Array(13).fill(0).map((_, i) => ({ label: "G" + i, terms: ["word"] })))),
  "a group with an extra part": change((v) => (v.profile.signalWords[0].extra = 1)),
  "a group with no terms": change((v) => (v.profile.signalWords[0].terms = [])),
  "a term with markup": change((v) => (v.profile.signalWords[0].terms = ["<script>alert(1)</script>"])),
  "a term that is a pattern": change((v) => (v.profile.signalWords[0].terms = ["(a+)+$"])),
  "a term that is a number": change((v) => (v.profile.signalWords[0].terms = [7])),
  "a label with markup": change((v) => (v.profile.signalWords[0].label = "<img src=x>")),
  "a group named __proto__": change((v) => (v.profile.signalWords[0].label = "__proto__")),
  "the same group twice": change((v) => v.profile.signalWords.push(v.profile.signalWords[0])),
  "profile as a list": change((v) => (v.profile = [])),
  "profile as text": change((v) => (v.profile = "x")),
};
for (const [name, value] of Object.entries(refused)) {
  test(`a file is refused whole: ${name}`, () => {
    const read = from(value);
    assert.equal(read.ok, false);
    assert.ok([Profile.NOT_PROFILE, Profile.BAD_VALUE].includes(read.message));
    assert.equal(read.profile, undefined);
  });
}

test("a file from a newer format is refused with its own message", () => {
  assert.deepEqual(from(change((v) => (v.version = 2))), { ok: false, message: Profile.NEWER });
});

test("text over 64 KB is refused before it is parsed", () => {
  assert.equal(Profile.MAX_BYTES, 65536);
  assert.deepEqual(from("{" + " ".repeat(Profile.MAX_BYTES) + "}"), { ok: false, message: Profile.TOO_BIG });
});

test("a refusal repeats nothing from the file", () => {
  const read = from(change((v) => (v.profile.sell = ["<script>alert(1)</script> sk-test-0000000000000000-not-a-real-key"])));
  assert.doesNotMatch(read.message, /script|sk-test/);
});

test("a __proto__ part in the file changes nothing outside it", () => {
  const read = Profile.fromText('{"format":"account-research-brief-profile","version":1,"profile":{"__proto__":{"polluted":true},"sell":"","buyers":"","signalWords":[{"label":"A","terms":["ab"]}]}}', norm);
  assert.equal(read.ok, false);
  assert.equal({}.polluted, undefined);
});

test("without the checking function, or with text that is not text, nothing loads", () => {
  assert.equal(Profile.fromText(text).ok, false);
  assert.equal(Profile.fromText(text, "normalize").ok, false);
  assert.equal(Profile.fromText(null, norm).ok, false);
  assert.equal(Profile.fromText({ length: 1 }, norm).ok, false);
});

test("hostile offer text loads as the same plain text, since the page only ever shows it as text", () => {
  const read = from(change((v) => (v.profile.sell = "<img src=x onerror=alert(1)>")));
  assert.equal(read.ok, true);
  assert.equal(read.profile.sell, "<img src=x onerror=alert(1)>");
});

test("the file has one fixed name", () => {
  assert.equal(Profile.FILE_NAME, "account-research-brief-profile.json");
});
