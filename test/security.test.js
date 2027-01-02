// Guards the promises in SECURITY.md so a later change cannot quietly break them.
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const read = (name) => fs.readFileSync(path.join(root, name), "utf8");
const scripts = ["guard.js", "extract.js", "sample.js", "verify.js", "brief.js", "profile.js", "report.js", "compare.js", "ai.js", "net.js", "app.js"];
const pure = ["extract.js", "sample.js", "verify.js", "brief.js", "profile.js", "report.js", "compare.js", "ai.js"];
const html = read("index.html");
const Ai = require("../ai.js");
const Sample = require("../sample.js");

const POLICY = html.match(/http-equiv="Content-Security-Policy"\s+content="([^"]+)"/)[1];
const PAGE_URL = "https://shenrydev.github.io/account-research-brief/";

// Every file in the project, apart from what git and the editor keep.
function listFiles(dir, prefix) {
  let found = [];
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    if (entry.name === ".git" || entry.name === "node_modules") return;
    const name = prefix ? prefix + "/" + entry.name : entry.name;
    if (entry.isDirectory()) found = found.concat(listFiles(path.join(dir, entry.name), name));
    else found.push(name);
  });
  return found.sort();
}
const files = listFiles(root, "");
const textFiles = files.filter((name) => !/\.png$/.test(name));

// ---- The content security policy ----

test("the policy is exactly the series policy plus the two provider hosts", () => {
  assert.equal(
    POLICY,
    "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src https://api.anthropic.com https://api.openai.com; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script'; trusted-types 'none'"
  );
  assert.equal(html.match(/Content-Security-Policy/g).length, 1);
});

test("the page may connect to exactly two hosts and nothing else", () => {
  const directive = POLICY.split(";").map((part) => part.trim()).find((part) => part.startsWith("connect-src"));
  assert.deepEqual(directive.split(/\s+/).slice(1), ["https://api.anthropic.com", "https://api.openai.com"]);
  assert.equal(POLICY.match(/connect-src/g).length, 1);
});

test("the two hosts are the only web addresses in the policy, with no wildcard, scheme-only or path source", () => {
  assert.deepEqual(POLICY.match(/https?:[^\s;]*/g), ["https://api.anthropic.com", "https://api.openai.com"]);
  assert.doesNotMatch(POLICY, /\*|unsafe-inline|unsafe-eval|unsafe-hashes|data:|blob:|wss?:|'self'\s+https/);
  assert.doesNotMatch(POLICY, /(^|\s)https:(\s|;|$)/);
});

test("everything but connections stays as strict as the rest of the series", () => {
  assert.match(POLICY, /default-src 'none'/);
  assert.match(POLICY, /script-src 'self'(;|$)/);
  assert.match(POLICY, /style-src 'self'(;|$)/);
  assert.match(POLICY, /img-src 'self'(;|$)/);
  assert.match(POLICY, /base-uri 'none'/);
  assert.match(POLICY, /form-action 'none'/);
  assert.match(POLICY, /require-trusted-types-for 'script'/);
  assert.match(POLICY, /trusted-types 'none'/);
  assert.doesNotMatch(POLICY, /frame-src|child-src|font-src|media-src|object-src|worker-src|manifest-src/);
});

test("the hosts the policy allows are the hosts of the two fixed addresses in net.js", () => {
  const Net = require("../net.js");
  const hosts = Object.keys(Net.ENDPOINTS).map((name) => new URL(Net.ENDPOINTS[name]).origin);
  assert.deepEqual(hosts, ["https://api.anthropic.com", "https://api.openai.com"]);
  hosts.forEach((host) => assert.ok(POLICY.includes(host)));
});

test("the policy comes before anything the page loads", () => {
  assert.ok(html.indexOf("Content-Security-Policy") < html.indexOf("<link"));
  assert.ok(html.indexOf("Content-Security-Policy") < html.indexOf("<script"));
});

test("the page sends no referrer when a link is followed", () => {
  assert.match(html, /<meta name="referrer" content="no-referrer" \/>/);
});

test("everything the page loads is a file in the project, and nothing comes from another site", () => {
  const loaded = [...html.matchAll(/<(?:script|link|img|iframe)[^>]*\s(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(loaded, ["style.css"].concat(scripts));
  loaded.forEach((name) => {
    assert.ok(files.includes(name), name);
    assert.doesNotMatch(name, /^(https?:)?\/\//);
  });
});

test("the page has no images, frames, forms or embedded objects", () => {
  assert.doesNotMatch(html, /<(img|iframe|object|embed|video|audio|source|base|form)\b/i);
  assert.doesNotMatch(html, /\saction\s*=|\smethod\s*=|<input[^>]*type="(submit|hidden)"/i);
});

test("the page has no inline scripts, handlers, or styles", () => {
  assert.doesNotMatch(html, /<script(?![^>]*\ssrc=)[^>]*>/);
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i);
  assert.doesNotMatch(html, /\sstyle\s*=|<style/i);
});

test("the frame guard runs before every other script", () => {
  const order = [...html.matchAll(/<script src="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(order, scripts);
  assert.ok(html.indexOf('<script src="guard.js">') < html.indexOf("<body"));
});

test("the page stays hidden until the frame guard says it is the top page", () => {
  const css = read("style.css");
  assert.match(css, /main \{\s*visibility: hidden;\s*\}/);
  assert.match(css, /\.ready main \{\s*visibility: visible;\s*\}/);
  assert.match(css, /\.framed main \{\s*display: none;\s*\}/);
  assert.match(read("guard.js"), /framed = window\.top !== window\.self/);
});

test("the frame guard hides the page when it is framed and shows it when it is not", () => {
  const run = (top, self) => {
    const document = { documentElement: { className: "" } };
    const window = { self };
    Object.defineProperty(window, "top", { get: top });
    vm.runInNewContext(read("guard.js"), { window, document });
    return document.documentElement.className;
  };
  const self = {};
  assert.equal(run(() => self, self), "ready");
  assert.equal(run(() => ({}), self), "framed");
  assert.equal(run(() => { throw new Error("blocked"); }, self), "framed");
});

// ---- One file may make a request ----

test("net.js is the only file that can make a request", () => {
  for (const name of scripts.filter((item) => item !== "net.js")) {
    assert.doesNotMatch(read(name), /\bfetch\b/i, `${name} mentions the request function`);
  }
  const net = read("net.js");
  // Two mentions in code: the stand-in a test may pass, and the browser's own.
  const code = net.replace(/\/\/.*$/gm, "");
  assert.deepEqual(code.match(/\b[\w.]*fetch\b[^;]*/g), ['options.fetch === "function" ? options.fetch : root.fetch.bind(root)']);
});

test("the page uses the word for fetching only to say that it never fetches a URL", () => {
  const mentions = html.replace(/\s+/g, " ").match(/[^.]*\bfetch\w*\b[^.]*\./gi);
  assert.deepEqual(mentions.map((text) => text.trim()), [
    "Never fetches a URL.",
    "It never fetches a URL, never scrapes a site and never looks anything up.",
  ]);
});

test("no file uses any other way to reach the network", () => {
  const banned = /XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|\bimport\s*\(|new Worker|SharedWorker|serviceWorker|RTCPeerConnection|BroadcastChannel|new Image|\.src\s*=|setAttribute\(\s*["']src["']|window\.open|postMessage|navigator\.connection|\.submit\(|require\s*\(/;
  for (const name of scripts) assert.doesNotMatch(read(name), banned, `${name} uses a banned API`);
  assert.doesNotMatch(html, banned);
});

test("the request goes to an address looked up by a fixed name, never to one that was passed in", () => {
  const net = read("net.js");
  assert.match(net, /var url = ENDPOINTS\[provider\];/);
  assert.match(net, /!own\(ENDPOINTS, provider\)/);
  assert.match(net, /started = send\(url, \{/);
  assert.equal(net.match(/\bsend\(/g).length, 1);
  assert.equal(net.match(/\burl\b/g).length, 2);
  assert.match(net, /var ENDPOINTS = Object\.freeze\(\{\s*anthropic: "https:\/\/api\.anthropic\.com\/v1\/messages",\s*openai: "https:\/\/api\.openai\.com\/v1\/chat\/completions",\s*\}\);/);
});

test("the two provider addresses are the only web addresses in any script", () => {
  const found = [];
  scripts.forEach((name) => (read(name).match(/https?:\/\/[^\s"'`)]+/g) || []).forEach((url) => found.push(name + " " + url)));
  assert.deepEqual(found, ["net.js https://api.anthropic.com/v1/messages", "net.js https://api.openai.com/v1/chat/completions"]);
});

test("pasted text is never turned into an address: no script builds, opens or follows one", () => {
  for (const name of scripts) {
    assert.doesNotMatch(read(name), /new URL\(|URLSearchParams|\.href = (?!url;)|\.open\(|\.assign\(|\.navigate\(|\bnavigation\b|<a\b|createElement\(\s*["'](a|img|iframe|script|link|object|embed|form)["']\s*\)/, name);
  }
});

test("requests carry no cookies, follow no redirects and send no referrer", () => {
  const net = read("net.js");
  assert.match(net, /credentials: "omit"/);
  assert.match(net, /redirect: "error"/);
  assert.match(net, /referrerPolicy: "no-referrer"/);
  assert.match(net, /cache: "no-store"/);
});

test("net.js never reads a header back, never logs, and drops the text of every error", () => {
  const net = read("net.js");
  assert.doesNotMatch(net, /console|alert\(|\.message|\.stack|String\(error\)|error\.toString/);
  assert.doesNotMatch(net, /request\.headers\[|headers\[["']|x-api-key|authorization/i);
  assert.equal(net.match(/request\.headers/g).length, 2);
});

test("a run sends one request, with a two minute limit", () => {
  const net = read("net.js");
  assert.match(net, /concurrency: 1,/);
  assert.match(net, /jobs: 1,/);
  assert.match(net, /timeoutMs: 120000,/);
  assert.match(read("app.js"), /jobs: \[\{\}\],/);
});

// ---- The key ----

test("no script stores anything: no storage, cookies, databases or caches", () => {
  const banned = /localStorage|sessionStorage|indexedDB|document\.cookie|cookieStore|openDatabase|caches\.|\bCacheStorage\b|navigator\.storage|window\.name|history\.state|showSaveFilePicker|PasswordCredential|navigator\.credentials/;
  for (const name of scripts) assert.doesNotMatch(read(name), banned, `${name} stores something`);
  assert.doesNotMatch(html, banned);
});

test("no script writes to the console or shows a dialog", () => {
  for (const name of scripts) assert.doesNotMatch(read(name), /\bconsole\b|\balert\s*\(|\bprompt\s*\(|\bconfirm\s*\(|debugger/, name);
});

test("scripts never build HTML from text or run text as code", () => {
  const banned = /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\s*\(|new Function|createContextualFragment|DOMParser|srcdoc|\.setHTML|createHTML|trustedTypes|execCommand\(\s*["']insertHTML/;
  for (const name of scripts) assert.doesNotMatch(read(name), banned, `${name} uses a banned API`);
  assert.doesNotMatch(html, banned);
});

test("scripts never run a string on a timer, and never set inline styles", () => {
  for (const name of scripts) {
    assert.doesNotMatch(read(name), /set(Timeout|Interval)\(\s*["'`]/, name);
    assert.doesNotMatch(read(name), /setInterval/, name);
    assert.doesNotMatch(read(name), /\.style\b|cssText|setAttribute\(\s*["']style["']|createElement\(\s*["']style["']\)/, name);
  }
});

test("a pattern is only ever built from fixed text or from signal words that were escaped first", () => {
  const extract = read("extract.js");
  // Every place a pattern is built from text at run time.
  assert.equal(extract.match(/new RegExp\(/g).length, 7);
  assert.match(extract, /return escapeForPattern\(term\)\.replace\(\/ \/g, "\\\\s\+"\);/);
  assert.match(extract, /function escapeForPattern\(text\) \{\s*return text\.replace\(\/\[\.\*\+\?\^\$\{\}\(\)\|\[\\\]\\\\\\\/-\]\/g, "\\\\\$&"\);/);
  for (const name of scripts.filter((item) => item !== "extract.js")) assert.doesNotMatch(read(name), /new RegExp|RegExp\(/, name);
});

test("the key field is a password field that the browser is told not to remember", () => {
  const field = html.match(/<input id="api-key"[^>]*>/)[0];
  assert.match(field, /type="password"/);
  assert.match(field, /autocomplete="off"/);
  assert.match(field, /spellcheck="false"/);
  assert.doesNotMatch(field, /\sname=|\svalue=/);
  assert.equal(html.match(/type="password"/g).length, 1);
});

test("the key lives in one variable, and every use of it is one of a fixed few", () => {
  const app = read("app.js");
  const uses = app.split("\n").filter((line) => /apiKey/.test(line) && !/^\s*\/\//.test(line)).map((line) => line.trim());
  assert.deepEqual(uses, [
    'var apiKey = "";',
    "var check = Ai.buildRequest(plan.provider, plan.model, apiKey, plan.input, plan.fields);",
    "return Ai.buildRequest(plan.provider, plan.model, apiKey, plan.input, plan.fields);",
    'apiKey = "";',
    'apiKey = byId("api-key").value;',
    'byId("key-status").textContent = apiKey === "" ? "No key held." : "A key is held in this page\'s memory until you reload or press Forget key.";',
    'if (apiKey === "") byId("key-status").textContent = "No key held.";',
  ]);
  for (const name of scripts.filter((item) => item !== "app.js")) assert.doesNotMatch(read(name), /apiKey/, name);
});

test("the key field is touched in three places: reading it, clearing it and listening to it", () => {
  const app = read("app.js");
  const uses = app.match(/byId\("api-key"\)[^;\n]*/g);
  assert.deepEqual(uses, ['byId("api-key").value = ""', 'byId("api-key").addEventListener("input", function () {', 'byId("api-key").value']);
});

test("the key is handed to the request builder and to nothing else", () => {
  const app = read("app.js");
  const passed = app.match(/[\w.]+\([^()]*\bapiKey\b[^()]*\)/g);
  assert.equal(passed.length, 2);
  passed.forEach((call) => assert.equal(call, "Ai.buildRequest(plan.provider, plan.model, apiKey, plan.input, plan.fields)"));
  // Nothing takes the key out of the request once it is built.
  assert.doesNotMatch(app, /(check|request|built|reply)\.(headers|body)\b/);
  assert.deepEqual(app.match(/\bcheck\.\w+/g), ["check.ok", "check.message"]);
});

test("in ai.js the key goes into one header for each provider and nowhere else", () => {
  const ai = read("ai.js");
  // Comments and the words inside messages are set aside, so only code is looked at.
  const code = ai.replace(/\/\/.*$/gm, "").replace(/"(?:[^"\\]|\\.)*"/g, '""');
  const uses = code.split("\n").filter((line) => /\bkey\b/.test(line)).map((line) => line.trim());
  assert.deepEqual(uses, [
    "function buildHeaders(provider, key) {",
    '"": key,',
    'authorization: "" + key,',
    "function buildRequest(provider, model, key, input, fields) {",
    'if (!keyLooksValid(key)) return { ok: false, message: "" };',
    "return { ok: true, provider: provider, headers: buildHeaders(provider, key), body: buildBody(provider, id, input, fields) };",
  ]);
  assert.match(ai, /"x-api-key": key,/);
  assert.match(ai, /authorization: "Bearer " \+ key,/);
});

test("the request body and the preview are built by a function that is not given the key", () => {
  const ai = read("ai.js");
  assert.match(ai, /function buildBody\(provider, model, input, fields\) \{/);
  assert.match(ai, /function buildPrompt\(input, fields\) \{/);
  const app = read("app.js");
  assert.match(app, /byId\("ai-preview-body"\)\.value = Ai\.buildBody\(plan\.provider, plan\.model, plan\.input, plan\.fields\);/);
});

// ---- What is sent, and what a reply can do ----

test("what is sent is built from the ticked sources, the account name and the offer alone", () => {
  const app = read("app.js");
  const builder = app.slice(app.indexOf("function buildPlan()"), app.indexOf("function invalidatePreview()"));
  assert.match(builder, /var fields = Ai\.sourceFields\(Extract\.cleanSources\(sources\), tickedPositions\(\)\);/);
  assert.match(builder, /input: \{ account: now\.account, sell: now\.offer\.sell, buyers: now\.offer\.buyers \},/);
  assert.doesNotMatch(builder, /categories|aiBrief|Key|signal-words/);
  assert.equal(app.match(/Ai\.sourceFields\(/g).length, 2);
  assert.equal(app.match(/Net\.run\(/g).length, 1);
});

test("an unticked source is left out by position, and a source with no text is never ticked", () => {
  const app = read("app.js");
  assert.match(app, /if \(source\.text\.trim\(\) !== "" && unticked\[index\] !== true\) out\.push\(index\);/);
});

test("the sources are sent as JSON inside one block, with angle brackets escaped so none can close it", () => {
  const ai = read("ai.js");
  assert.match(ai, /return JSON\.stringify\(value, null, 1\)\.replace\(\/<\/g, "\\\\u003c"\)\.replace\(\/>\/g, "\\\\u003e"\);/);
  assert.equal(ai.match(/"<sources>"/g).length, 1);
  assert.equal(ai.match(/"<\/sources>"/g).length, 1);
  const prompt = Ai.buildPrompt({ account: Sample.ACCOUNT, sell: Sample.OFFER.sell, buyers: Sample.OFFER.buyers }, Ai.sourceFields(Sample.SOURCES, [0, 1, 2, 3]));
  assert.equal(prompt.match(/<\/?sources>/g).length, 2);
});

test("a model's reply reaches the page through the shape check and the quote check, and no other way", () => {
  const app = read("app.js");
  assert.equal(app.match(/Ai\.readReply\(/g).length, 1);
  assert.equal(app.match(/Brief\.fromAi\(/g).length, 1);
  assert.match(app, /var reply = Ai\.readReply\(plan\.provider, outcome\.status, outcome\.text\);\s*if \(!reply\.ok\) \{\s*problem = reply\.message;\s*return;\s*\}/);
  assert.match(app, /aiBrief = Brief\.fromAi\(plan\.context, reply\.result, plan\.fields, Verify\);/);
  assert.doesNotMatch(app, /outcome\.text(?!\))|JSON\.parse/);
  const brief = read("brief.js");
  assert.equal(brief.match(/verify\.check\(/g).length, 2);
  assert.equal(brief.match(/verify\.mentions\(/g).length, 1);
  assert.match(brief, /if \(checked\.found\) signals\.items\.push\(/);
  assert.match(brief, /else unverified\.items\.push\(\{ label: "Signal"/);
});

test("the quote check compares plain text on whole words and ignores only capitals, spacing and kinds of quote mark and dash", () => {
  const verify = read("verify.js").replace(/\/\/.*$/gm, "");
  // One helper does every search, and it is the only place that looks a piece up.
  assert.deepEqual(verify.match(/\.indexOf\([^)]*\)/g), [".indexOf(piece)", ".indexOf(piece, at + 1)"]);
  assert.equal(verify.match(/\bwithin\(/g).length, 4);
  assert.match(verify, /if \(standsAlone\(text, at, at \+ piece\.length\)\) return true;/);
  // The only patterns are the two fixed ones that say what a letter or a digit is.
  assert.deepEqual(verify.match(/\/\[[^\n]*?\]\/u/g), ["/[\\p{L}\\p{N}\\p{M}]/u"]);
  assert.match(verify, /var DIGIT = \/\\p\{N\}\/u;/);
  assert.doesNotMatch(verify, /RegExp|\.match\(|\.search\(|similar|distance|fuzzy|includes\(/i);
  assert.match(verify, /var MIN_CHARS = 8;/);
});

// ---- Several accounts, source dates and the shorter shapes ----

test("the AI request is built from the open account alone, and a batch never sends more than one", () => {
  const app = read("app.js");
  const builder = app.slice(app.indexOf("function buildPlan()"), app.indexOf("function invalidatePreview()"));
  // The list of accounts, the number of days and the way to read dates are not in reach of what is sent.
  assert.doesNotMatch(builder, /accounts|staleDays|date-order|readOptions|allBriefs|briefOf/);
  assert.equal(app.match(/Net\.run\(/g).length, 1);
  assert.equal(app.match(/Ai\.buildBody\(/g).length, 1);
  assert.equal(app.match(/Ai\.buildRequest\(/g).length, 2);
  // No loop sends: the sender is called once, from the press of Send.
  const sender = app.slice(app.indexOf("function sendPlan()"), app.indexOf("function resetAi()"));
  assert.doesNotMatch(sender, /forEach|for \(|while \(|accounts/);
  assert.equal(app.match(/sendPlan/g).length, 2);
  assert.match(app, /byId\("ai-send"\)\.addEventListener\("click", sendPlan\);/);
});

test("an account cannot be switched, added or removed while its request is out", () => {
  const app = read("app.js");
  assert.match(app, /if \(sending \|\| !\(index >= 0 && index < accounts\.length\)\) return;/);
  assert.match(app, /if \(\/\^\\d\$\/\.test\(picked\)\) switchAccount\(Number\(picked\)\);/);
  assert.match(app, /if \(sending \|\| accounts\.length >= Extract\.LIMITS\.accounts\) return;/);
  assert.match(app, /byId\("remove-account"\)\.addEventListener\("click", function \(\) \{\s*if \(sending\) return;/);
  assert.deepEqual(app.match(/\bsending = [^;]+;/g), ["sending = false;", "sending = running;"]);
});

test("switching account removes the preview, so Send always needs a fresh one for the account shown", () => {
  const app = read("app.js");
  const switcher = app.slice(app.indexOf("function switchAccount("), app.indexOf("// ---- The source boxes"));
  assert.match(switcher, /openAccount\(index\);\s*invalidatePreview\(\);/);
  assert.match(app, /if \(active \|\| previewPlan === null\) return;/);
});

test("the date of a source, the number of days and the way to read dates are never sent", () => {
  const ai = read("ai.js").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(ai, /\.date\b|stale|dateOrder|accounts\b/);
  assert.match(read("ai.js"), /fields\.push\(\{ name: name === "" \? "Source " \+ \(i \+ 1\) : name, text: text \}\);/);
  const app = read("app.js");
  // The dates are kept beside the plan and used in one place, after the reply is checked.
  assert.deepEqual(app.match(/plan\.dates/g), ["plan.dates"]);
  assert.match(app, /Brief\.setDates\(aiBrief, plan\.dates\);/);
  assert.doesNotMatch(read("net.js"), /\bdates?\b|stale|\baccounts?\b/i);
});

test("the date field is the browser's own, and what it holds is checked before it is used", () => {
  const app = read("app.js");
  assert.match(app, /date\.type = "date";/);
  assert.match(app, /date\.value = Extract\.cleanDay\(sources\[index\]\.date\);/);
  assert.match(app, /sources\[index\]\.date = Extract\.cleanDay\(date\.value\);/);
  assert.match(read("extract.js"), /date: cleanDay\(own\(item, "date"\) \? item\.date : ""\),/);
});

test("there is no built-in number of days: the box starts empty and the code holds no default", () => {
  const field = html.match(/<input id="stale-days"[^>]*>/)[0];
  assert.doesNotMatch(field, /\svalue=|placeholder=/);
  assert.match(read("app.js"), /var staleDays = "";/);
  assert.match(read("brief.js"), /if \(text === ""\) return \{ ok: true, days: null \};/);
  assert.match(html.replace(/\s+/g, " "), /There is no built-in number\. Leave it empty and nothing is flagged\./);
  // The way to read dates starts on "not chosen".
  assert.match(html, /<select id="date-order"[^>]*>\s*<option value="">Not chosen: mark it as ambiguous<\/option>/);
});

test("the shorter shapes and the batch file are built from briefs alone, and never given the key", () => {
  const app = read("app.js");
  assert.deepEqual(app.match(/Report\.build\([^;]*?\)\)/g), [
    'Report.build("note", shownBrief())',
    'Report.build("note", shownBrief())',
    'Report.build("plan", shownBrief())',
    'Report.build("plan", shownBrief())',
  ]);
  assert.deepEqual(app.match(/Report\.buildBatch\([^;]*?\)\)/g), ["Report.buildBatch(shape, allBriefs())"]);
  // Neither shape reads what an AI brief showed apart, beyond counting it.
  const report = read("report.js");
  const shapes = report.slice(report.indexOf("function buildCrmNote("), report.indexOf("// ---- The three shapes"));
  assert.doesNotMatch(shapes, /unverified/);
  assert.equal(report.match(/brief\.unverified\.items\.length/g).length, 2);
});

// ---- Nothing is kept, and nothing is read from the address ----

test("the page never reads or writes its own address, so pasted text cannot end up in a link", () => {
  for (const name of scripts) {
    assert.doesNotMatch(read(name), /\blocation\b|\bhistory\b|pushState|replaceState|hashchange|popstate|document\.URL|document\.referrer|decodeURI|encodeURI|unescape|\bbtoa\b|\batob\b/, name);
  }
  assert.doesNotMatch(html, /href="#/);
});

test("only the page script and the frame guard touch the page", () => {
  pure.forEach((name) => {
    assert.doesNotMatch(read(name), /\bdocument\b|\bwindow\b|\bnavigator\b|\blocation\b|\bhistory\b/, name);
  });
  assert.doesNotMatch(read("net.js"), /\bdocument\b|\bwindow\b|\bnavigator\b|\blocation\b|\bhistory\b/);
});

test("text is only ever placed on the page as plain text, by one helper", () => {
  const app = read("app.js");
  assert.match(app, /node\.textContent = text/);
  assert.doesNotMatch(app, /innerText|\.append\(|\.prepend\(|\.before\(|\.after\(|replaceWith|cloneNode|\.html\(/);
});

test("the only attributes a script sets are a fixed, harmless two", () => {
  const names = [...read("app.js").matchAll(/setAttribute\(\s*"([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(names.sort(), ["for", "for", "readonly"]);
  // The date field's limits are set as properties, from text written in the code.
  assert.match(read("app.js"), /date\.min = "1900-01-01";\s*date\.max = "2100-12-31";/);
  assert.doesNotMatch(read("app.js"), /setAttribute\(\s*[^"]/);
  for (const name of scripts.filter((item) => item !== "app.js")) assert.doesNotMatch(read(name), /setAttribute/, name);
});

test("the only elements a script makes are a fixed, harmless few, and one link for a download", () => {
  const app = read("app.js");
  const tags = [...new Set([...app.matchAll(/(?:make|createElement)\(\s*"([a-z0-9]+)"/g)].map((m) => m[1]))].sort();
  assert.deepEqual(tags, ["a", "button", "div", "fieldset", "h3", "h4", "input", "label", "legend", "li", "option", "p", "span", "strong", "textarea", "ul"]);
  // One helper makes every element, from a name written in the code.
  assert.deepEqual(app.match(/(?:make|createElement)\(\s*[^"\s][^)]*\)/g), ["make(tag, className, text)", "createElement(tag)"]);
  assert.equal(app.match(/make\("a"/g).length, 1);
});

test("the only link a script makes is to a file it just built, saved under one of eight fixed names", () => {
  const app = read("app.js");
  assert.deepEqual(app.match(/\.href = [^;]+;/g), [".href = url;"]);
  assert.match(app, /var url = URL\.createObjectURL\(blob\);/);
  assert.equal(app.match(/\.download = /g).length, 1);
  assert.match(app, /var MD_NAME = Report\.FILE_NAME;/);
  assert.match(app, /var PROFILE_NAME = Profile\.FILE_NAME;/);
  assert.match(read("report.js"), /var FILE_NAME = "account-research-brief\.md";/);
  assert.match(read("profile.js"), /var FILE_NAME = "account-research-brief-profile\.json";/);
  assert.match(app, /var BRIEF_NAME = Compare\.FILE_NAME;/);
  assert.match(read("compare.js"), /var FILE_NAME = "account-research-brief-saved\.json";/);
  // The helper, and one call for each kind of file: the brief, the profile, the brief
  // file, the CRM note, the account plan and the one file for a batch. Every name is a constant.
  assert.equal(app.match(/saveFile\(/g).length, 7);
  assert.match(app, /var NOTE_NAME = Report\.SHAPES\.note\.file;/);
  assert.match(app, /var PLAN_NAME = Report\.SHAPES\.plan\.file;/);
  assert.match(app, /saveFile\(Report\.build\("note", shownBrief\(\)\), Report\.SHAPES\.note\.type, NOTE_NAME, /);
  assert.match(app, /saveFile\(Report\.build\("plan", shownBrief\(\)\), Report\.SHAPES\.plan\.type, PLAN_NAME, /);
  // The batch file takes its name from a frozen list in report.js, looked up by a fixed name.
  assert.match(app, /var known = Object\.prototype\.hasOwnProperty\.call\(Report\.SHAPES, shape\) \? Report\.SHAPES\[shape\] : Report\.SHAPES\.brief;\s*saveFile\(Report\.buildBatch\(shape, allBriefs\(\)\), known\.type, known\.batchFile, /);
  const Report = require("../report.js");
  assert.ok(Object.isFrozen(Report.SHAPES));
  Object.keys(Report.SHAPES).forEach((name) => assert.ok(Object.isFrozen(Report.SHAPES[name]), name));
  assert.deepEqual(
    Object.keys(Report.SHAPES).map((name) => [name, Report.SHAPES[name].file, Report.SHAPES[name].batchFile]),
    [
      ["brief", "account-research-brief.md", "account-research-briefs.md"],
      ["note", "account-research-crm-note.txt", "account-research-crm-notes.txt"],
      ["plan", "account-research-account-plan.md", "account-research-account-plans.md"],
    ]
  );
  // The words inside a name are written in the code, never built from text.
  assert.equal(read("report.js").match(/"account-research-[a-z-]+\.(md|txt)"/g).length, 6);
  assert.match(app, /saveFile\(Compare\.toText\(shownBrief\(\), today\(\)\), "application\/json", BRIEF_NAME, /);
  assert.equal(app.match(/new Blob\(/g).length, 1);
  assert.match(app, /link\.download = fileName;/);
  assert.match(app, /saveFile\(Report\.buildMarkdown\(shownBrief\(\)\), "text\/markdown;charset=utf-8", MD_NAME, /);
  assert.match(app, /saveFile\(Profile\.toText\(\{ sell: offer\.sell, buyers: offer\.buyers, signalWords: categories \}\), "application\/json", PROFILE_NAME, /);
});

test("the profile file is built from the offer and the signal words alone, and read by one function that refuses anything malformed", () => {
  const app = read("app.js");
  assert.equal(app.match(/Profile\.toText\(/g).length, 1);
  assert.equal(app.match(/Profile\.fromText\(/g).length, 1);
  assert.match(app, /var read = Profile\.fromText\(text, Extract\.normalizeCategories\);\s*if \(!read\.ok\) \{\s*showError\("profile-error", read\.message\);\s*return false;/);
  // Comments and the words inside messages are set aside, so only code is looked at.
  const code = read("profile.js").replace(/\/\/.*$/gm, "").replace(/"(?:[^"\\]|\\.)*"/g, '""');
  assert.doesNotMatch(code, /apiKey|\bkey\b|sources|account|brief/);
  assert.equal(code.match(/JSON\.parse\(/g).length, 1);
  assert.match(code, /if \(text\.length > MAX_BYTES\) return refuse\(TOO_BIG\);[\s\S]*JSON\.parse\(text\)/);
});

test("a file is only read when the user picks one, in two places, and an oversized one is not read at all", () => {
  const app = read("app.js");
  // Two places: the profile file and the earlier brief file.
  assert.equal(app.match(/new FileReader\(\)/g).length, 2);
  assert.equal(app.match(/\.readAsText\(file\)/g).length, 2);
  assert.match(app, /if \(file\.size > Compare\.MAX_BYTES\) \{[^}]*showError\("compare-error", Compare\.TOO_BIG\);\s*return;\s*\}\s*var reader = new FileReader\(\);/);
  assert.doesNotMatch(app, /readAsDataURL|readAsArrayBuffer|readAsBinaryString|\.arrayBuffer\(|\.stream\(|webkitRelativePath|showOpenFilePicker|DataTransfer|["']drop["']/);
  assert.match(app, /if \(file\.size > Profile\.MAX_BYTES\) \{[^}]*showError\("profile-error", Profile\.TOO_BIG\);\s*return;\s*\}\s*var reader = new FileReader\(\);/);
  const inputs = [...html.matchAll(/<input[^>]*type="file"[^>]*>/g)].map((m) => m[0]);
  assert.equal(inputs.length, 2);
  inputs.forEach((input) => assert.doesNotMatch(input, /multiple|webkitdirectory|capture|\sname=/));
});

test("the brief file is built from the shown brief alone, and read by one function that refuses anything malformed", () => {
  const app = read("app.js");
  assert.equal(app.match(/Compare\.toText\(/g).length, 1);
  assert.equal(app.match(/Compare\.fromText\(/g).length, 1);
  assert.equal(app.match(/Compare\.pack\(/g).length, 1);
  assert.match(app, /var read = Compare\.fromText\(text\);\s*if \(!read\.ok\) \{\s*showError\("compare-error", read\.message\);\s*return false;/);
  assert.match(app, /var changes = Compare\.diff\(earlier, Compare\.pack\(brief, ""\)\);/);
  // The earlier brief is set in one place, from a file that passed the check, and cleared in one.
  assert.deepEqual(app.match(/\bearlier = [^;]+;/g), ["earlier = null;", "earlier = null;", "earlier = read.brief;"]);
  // Comments and the words inside messages are set aside, so only code is looked at.
  const code = read("compare.js").replace(/\/\/.*$/gm, "").replace(/"(?:[^"\\]|\\.)*"/g, '""');
  assert.doesNotMatch(code, /apiKey|\bkey\b|offer|\bsell\b|buyers|\.chars\b|\.note\b|reason/i);
  assert.equal(code.match(/JSON\.parse\(/g).length, 1);
  assert.match(code, /if \(text\.length > MAX_BYTES\) return refuse\(TOO_BIG\);[\s\S]*JSON\.parse\(text\)/);
});

test("the page writes to the clipboard when asked and never reads it", () => {
  for (const name of scripts) assert.doesNotMatch(read(name), /readText|clipboard\.read|["']paste["']\s*,/, name);
  assert.equal(read("app.js").match(/clipboard\.writeText\(/g).length, 1);
});

test("the Markdown is built from the brief alone and is never given the key", () => {
  const app = read("app.js");
  assert.deepEqual(app.match(/Report\.buildMarkdown\([^;]*\)/g).map((call) => call.slice(0, 34)), ["Report.buildMarkdown(shownBrief())", "Report.buildMarkdown(shownBrief())"]);
  assert.doesNotMatch(read("report.js").replace(/\/\/.*$/gm, ""), /apiKey|\bkey\b/i);
  assert.doesNotMatch(read("brief.js").replace(/\/\/.*$/gm, ""), /apiKey|\bkey\b/i);
});

test("the page itself links to three fixed places, each with rel noopener", () => {
  const links = [...html.matchAll(/<a\s([^>]*)>/g)].map((m) => m[1]);
  assert.deepEqual(
    links.map((attrs) => attrs.match(/href="([^"]+)"/)[1]),
    [PAGE_URL, "https://seankhenry.com/?intent=project#contact", "https://github.com/shenrydev/account-research-brief"]
  );
  links.forEach((attrs) => assert.match(attrs, /rel="noopener"/));
  assert.doesNotMatch(html, /target="_blank"/);
});

// ---- The project ----

test("there are no dependencies to compromise", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.dependencies, undefined);
  assert.equal(pkg.devDependencies, undefined);
  assert.equal(pkg.optionalDependencies, undefined);
  assert.equal(pkg.peerDependencies, undefined);
  assert.deepEqual(pkg.scripts, { test: "node --test" });
  assert.deepEqual(Object.keys(pkg).sort(), ["description", "license", "name", "private", "scripts", "version"]);
});

test("there is no lock file, no installed package folder and no build output", () => {
  ["package-lock.json", "yarn.lock", "pnpm-lock.yaml", "node_modules", "dist", "build", ".env"].forEach((name) => {
    assert.equal(fs.existsSync(path.join(root, name)), false, name);
  });
});

test("the list of files in the project is pinned", () => {
  assert.deepEqual(files, [
    ".gitattributes",
    ".github/ISSUE_TEMPLATE/bug_report.md",
    ".github/ISSUE_TEMPLATE/config.yml",
    ".github/ISSUE_TEMPLATE/feature_request.md",
    ".github/dependabot.yml",
    ".github/workflows/test.yml",
    "CONTRIBUTING.md",
    "LICENSE",
    "README.md",
    "SECURITY.md",
    "ai.js",
    "app.js",
    "brief.js",
    "compare.js",
    "extract.js",
    "guard.js",
    "index.html",
    "net.js",
    "package.json",
    "profile.js",
    "report.js",
    "sample.js",
    "screenshot.png",
    "style.css",
    "test/ai.test.js",
    "test/brief.test.js",
    "test/compare.test.js",
    "test/dates.test.js",
    "test/extract.test.js",
    "test/net.test.js",
    "test/page.test.js",
    "test/profile.test.js",
    "test/report.test.js",
    "test/sample.test.js",
    "test/security.test.js",
    "test/shapes.test.js",
    "test/verify.test.js",
    "verify.js",
  ]);
});

test("the tests load only Node's own modules and the project's own files", () => {
  files.filter((name) => name.startsWith("test/")).forEach((name) => {
    [...read(name).matchAll(/require\("([^"]+)"\)/g)].forEach((m) => {
      assert.match(m[1], /^(node:(test|assert\/strict|fs|path|vm)|\.\.\/[a-z]+\.js)$/, `${name} requires ${m[1]}`);
    });
  });
});

test("no test calls a real provider: none makes a request of its own", () => {
  // This file is left out only because it holds the pattern itself.
  files.filter((name) => name.startsWith("test/") && name !== "test/security.test.js").forEach((name) => {
    assert.doesNotMatch(read(name), /globalThis\.fetch|\bawait fetch\(|node:https?|node:net|node:dns|node:child_process|process\.env/, name);
  });
});

test("no file holds anything shaped like a real key", () => {
  for (const name of textFiles) {
    const text = read(name);
    assert.doesNotMatch(text, /sk-ant-[A-Za-z0-9_-]{20,}/, name);
    assert.doesNotMatch(text, /sk-proj-[A-Za-z0-9_-]{20,}/, name);
    (text.match(/sk-[A-Za-z0-9_-]{20,}/g) || []).forEach((found) => assert.match(found, /^sk-test-/, `${name}: ${found.slice(0, 12)}`));
  }
});

test("the test workflow is pinned to a commit, read-only, and runs on Linux and Windows", () => {
  const workflow = read(".github/workflows/test.yml");
  const uses = [...workflow.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
  assert.equal(uses.length, 1);
  assert.match(uses[0], /^actions\/checkout@[0-9a-f]{40}$/);
  assert.match(workflow, /permissions:\s*\n\s*contents: read/);
  assert.match(workflow, /persist-credentials: false/);
  assert.match(workflow, /os: \[ubuntu-latest, windows-latest\]/);
  assert.match(workflow, /- run: node --test/);
  assert.doesNotMatch(workflow, /secrets\.|API_KEY/);
});

test("no file in the project has a long dash", () => {
  for (const name of textFiles) {
    const text = read(name);
    assert.ok(!text.includes(String.fromCharCode(0x2014)), `${name} has an em dash`);
    assert.ok(!text.includes(String.fromCharCode(0x2013)), `${name} has an en dash`);
  }
});

test("no file name has a character that Windows refuses", () => {
  files.forEach((name) => assert.match(name, /^[A-Za-z0-9._\/-]+$/, name));
});

test("the example is made up: an example web address, a reserved phone number and no real company", () => {
  const sample = read("sample.js");
  assert.match(sample, /made-up example/);
  assert.deepEqual(sample.match(/[a-z0-9-]+\.(?:com|net|org|io|co|ai|example)\b/g), ["brindlemoor.example"]);
  assert.deepEqual(sample.match(/\d{3}-\d{4}/g), ["555-0142"]);
  // Both companies say so in their names.
  assert.equal(sample.match(/\(made-up example\)"/g).length, 2);
});

test("the styles set no fixed width that could push a narrow screen sideways, and load nothing", () => {
  const css = read("style.css");
  assert.doesNotMatch(css, /(^|[\s;{])(min-)?width:\s*\d{3,}px/);
  assert.doesNotMatch(css, /@import|url\(|expression\(|javascript:/i);
});

test("every control on the page has a label, and every button has words on it", () => {
  const ids = [...html.matchAll(/<(?:input|select|textarea)\b[^>]*\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, ["account-pick", "account", "stale-days", "date-order", "sell", "buyers", "signal-words", "profile-file", "batch-shape", "brief-view", "copy-text", "compare-file", "provider", "model", "api-key", "ai-preview-body"]);
  ids.forEach((id) => assert.match(html, new RegExp(`<label for="${id}"`), `${id} has no label`));
  const buttons = [...html.matchAll(/<button\b[^>]*>([^<]*)<\/button>/g)];
  assert.equal(buttons.length, 22);
  buttons.forEach((m) => {
    assert.ok(m[1].trim().length > 3, m[0]);
    assert.match(m[0], /type="button"/);
  });
});

test("every control a script adds gets a label too", () => {
  const app = read("app.js");
  assert.match(app, /box\.appendChild\(field\("Name of source " \+ number/);
  assert.match(app, /box\.appendChild\(field\("Text of source " \+ number, text, "source-text-" \+ number\)\);/);
  assert.match(app, /label\.setAttribute\("for", id\);\s*var box = make\("input"\);\s*box\.type = "checkbox";\s*box\.id = id;/);
  assert.match(app, /box\.appendChild\(field\("Date of source " \+ number \+ " \(optional\), the day it was written or copied", date, "source-date-" \+ number\)\);/);
  assert.equal(app.match(/make\("(input|textarea)"\)/g).length, 4);
  assert.equal(app.match(/remove\.type = "button";/g).length, 1);
});

test("no id is used twice on the page", () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length);
});

// ---- What the page and the docs say ----

test("the page says it works only from pasted text and never fetches, scrapes or looks anything up", () => {
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /It works only from the text you paste\. It never fetches a URL, never scrapes a site and never looks anything up\./);
});

test("the page is honest about how limited the rules-only brief is", () => {
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /The rules-only brief is a word finder, not research\. It misses anything worded in a way the rules do not expect/);
  assert.match(flat, /Likely priorities and questions for a first call are marked "needs a model or a person" in the rules-only brief\. The rules never write them\./);
  assert.match(flat, /The starting list is an example to edit, not a standard\./);
});

test("the page states its caps, and they are the caps in the code", () => {
  const flat = html.replace(/\s+/g, " ");
  const Extract = require("../extract.js");
  const Profile = require("../profile.js");
  const Verify = require("../verify.js");
  assert.deepEqual([Extract.LIMITS.sources, Extract.LIMITS.sourceChars, Extract.LIMITS.account, Profile.OFFER_CHARS], [6, 20000, 80, 600]);
  assert.deepEqual([Ai.LIMITS.sources, Ai.LIMITS.sourceChars, Ai.LIMITS.account, Ai.LIMITS.offer, Ai.LIMITS.sourceName], [6, 20000, 80, 600, Extract.LIMITS.sourceName]);
  assert.match(flat, /Up to 6 sources, 20,000 characters each\./);
  assert.match(flat, /Up to 6 sources of 20,000 characters each, an account name of 80 characters and 600 characters for each offer box\./);
  assert.match(html, /<input id="account" type="text" maxlength="80"/);
  assert.equal(html.match(/maxlength="600"/g).length, 2);
  assert.deepEqual([Extract.LIMITS.categories, Extract.LIMITS.terms, Extract.LIMITS.perCategory, Extract.LIMITS.signals, Extract.LIMITS.about], [12, 24, 6, 30, 4]);
  assert.match(flat, /Up to 12 groups of up to 24 words\./);
  assert.match(flat, /At most 6 are shown for a group and 30 in all\./);
  assert.match(flat, /Up to 4 sentences that hold a phrase/);
  assert.match(flat, new RegExp("A quote under " + Verify.MIN_CHARS + " characters is too short to check and fails\\."));
});

test("the page says there is no share link, and why", () => {
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /There is no link to share a brief\. Your pasted text may be confidential, so it is never put in an address\./);
  assert.doesNotMatch(flat, /Copy link/i);
});

test("the page says where requests go, what is sent, and that quotes are checked", () => {
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /One request goes straight from your browser to the provider you pick\. There is no server of ours in between/);
  assert.match(flat, /The sources you tick below, the account name and your offer text\. Nothing else\. You see the exact request before anything is sent\./);
  assert.match(flat, /A quote that is not there is marked "Not found in your sources" and shown apart\./);
  assert.match(flat, /It is never saved, never put in a link or a download, and it is gone when you reload or press "Forget key"\./);
  assert.match(flat, /Create a key just for this, with a low spending limit and only the access it needs, and revoke it when you are done\./);
  assert.match(flat, /text inside a pasted source could try to steer it\. A checked quote shows the words are in your text, not that the model read them correctly\./);
});

test("the page and the docs say a quote must stand on whole words and that a person's role is not checked", () => {
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /A quote must start and end on a whole word, so a changed word fails, and so does a word or a number cut short\./);
  assert.match(flat, /A person's role is the model's wording and is not checked\./);
  const readme = read("README.md");
  assert.match(readme, /A quote must start and end on a whole word, so a changed word fails/);
  assert.match(readme, /the role beside a name is the model's wording, and the quote is not checked for being about that person/);
  const security = read("SECURITY.md");
  assert.match(security, /A quote must start and end on a whole word/);
  assert.match(security, /A person's role is not checked\. It is the model's wording/);
  assert.match(read("brief.js"), /The role is the model's wording and is not checked/);
});

test("the page and the docs say what a brief file holds, and the README gives the figures the tests check", () => {
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /A brief file holds what the brief shows: the account name, the day, and each item with its quote and source name\. It never holds your full pasted sources, your offer or a key\. The file is read here in the page, is not uploaded and is not saved in the browser\./);
  assert.match(flat, /An item counts as unchanged only when its group, its words and its quote are the same\./);
  const Compare = require("../compare.js");
  assert.equal(Compare.MAX_BYTES, 128 * 1024);
  assert.match(flat, /A brief file may be up to 128 KB\./);
  assert.match(Compare.TOO_BIG, /over 128 KB/);
  const readme = read("README.md");
  assert.match(readme, /a brief file of up to 128 KB/);
  assert.match(readme, /the brief file is 7,241 bytes and holds 37 items/);
  assert.match(readme, /the page shows 6 new, 5 gone and 32 unchanged/);
  assert.match(readme, /\| Signals, numbers and dates \| 6 \| 4 \| 24 \|/);
  assert.match(readme, /It never holds your full pasted sources, your offer, the notes or a key\./);
  const security = read("SECURITY.md");
  assert.match(security, /"Download brief file"/);
  assert.match(security, /A hostile brief file/);
  assert.match(security, /It is twelve small files/);
  scripts.concat(["index.html"]).forEach((name) => assert.ok(security.includes("`" + name + "`"), name));
});

test("the README gives the figures the tests check for old sources, the two shapes and the batch file", () => {
  const readme = read("README.md");
  // Each of these is checked against the code in test/dates.test.js, test/shapes.test.js or test/page.test.js.
  assert.match(readme, /Older than 180 days: Rep notes \(dated 2026-03-03, 303 days old\); CRM row \(dated 2026-03-03, 303 days old\); Press release \(dated 2026-02-10, 324 days old\)\./);
  assert.match(readme, /the note is 2,150 characters on 28 lines and holds 5 of the 10 signals, all 3 people, 8 of the 12 numbers and all 6 dates/);
  assert.match(readme, /the plan is 4,201 characters on 94 lines/);
  assert.match(readme, /the one file of full briefs is 7,947 characters/);
  assert.match(readme, /The same batch as CRM notes is 4,024 characters, and as account plans 7,109\./);
  assert.match(readme, /with 2 sources and 412 characters of text\. The rules find 6 signals, 1 person, 2 numbers and 5 dates in it, and 2 of those dates could be read two ways\./);
  assert.match(readme, /09\/12\/2026, ambiguous: 9 December 2026 or 12 September 2026\n28\/02\/2027, which can only be 28 February 2027\n06\/05\/2026, ambiguous: 6 May 2026 or 5 June 2026/);
  assert.match(readme, /1\. Brindlemoor Cold Chain \(made-up example\): rules-only brief, 4 sources, 3 older than 180 days\n2\. Quillhaven Print Works \(made-up example\): rules-only brief, 2 sources, 1 older than 180 days/);
  const Report = require("../report.js");
  const L = Report.SHAPE_LIMITS;
  assert.deepEqual([L.noteAbout, L.noteSignals, L.notePeople, L.noteFacts, L.noteList], [2, 5, 5, 8, 3]);
  assert.deepEqual([L.planAbout, L.planSignals, L.planPeople, L.planFacts, L.planList], [3, 10, 8, 12, 6]);
  assert.match(readme, /up to 2 lines on what the company does/);
  assert.match(readme, /up to 5 people, 8 numbers and 8 dates/);
  assert.match(readme, /up to 3 gaps/);
  assert.match(readme, /up to 3 lines on what the company does, and up to 12 numbers/);
  assert.match(readme, /up to 10 signals/);
  assert.match(readme, /up to 8 people/);
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /up to 2 lines on what the company does, up to 5 signals \(the first of each group, in the order of the brief\), up to 5 people, up to 8 numbers and 8 dates, and up to 3 gaps\./);
});

test("the page and the docs say the AI brief is for one account at a time, and that nothing about dates is sent", () => {
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /With several accounts in a batch, the AI brief is made for the account picked in step 1 and no other\. Each account needs its own preview and its own press of Send\. The dates you give your sources, the number of days and the way to read dates are not sent\./);
  assert.match(flat, /Up to 5 accounts in one batch\. The AI brief is made for one account at a time\. Printing prints the brief that is shown, not the whole batch\./);
  const readme = read("README.md");
  assert.match(readme, /There is no "send all"\. Each account needs its own preview and its own press of Send, and switching account removes the preview\./);
  assert.match(readme, /There is no built-in number and no suggested one\. With the box empty, nothing is flagged\./);
  assert.match(readme, /Up to 5 accounts in one batch, each with up to 6 sources of 20,000 characters\./);
  const security = read("SECURITY.md");
  assert.match(security, /There is no way to send a batch: each account needs its own preview and its own press of Send/);
  assert.match(security, /Each of the eight downloads has its own fixed file name/);
  assert.match(security, /A date written as numbers is never guessed\./);
  assert.match(read("CONTRIBUTING.md"), /Do not add a way to send a batch\./);
  const Brief = require("../brief.js");
  assert.equal(Brief.MAX_LIMIT, 36500);
  assert.match(readme, /A number of days from 0 to 36,500\./);
});

test("the page says a date written as numbers is never guessed, and that a source with no date is never called old", () => {
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /The page never guesses\. Until you choose, a date that could be read two ways is shown with both readings\./);
  assert.match(flat, /If both are, the page shows both and marks the date ambiguous until you choose day first or month first\./);
  assert.match(flat, /A source with no date is never called old or fresh: the brief says its age is not known\./);
  assert.match(flat, /A date written as numbers needs a four digit year, so 03\/04\/26 is not found\./);
  assert.doesNotMatch(flat, /dates written as 03\/04\/2026, are not found/);
});

test("the version is 0.3.0", () => {
  assert.equal(JSON.parse(read("package.json")).version, "0.3.0");
});

test("the page says what a profile file holds", () => {
  const flat = html.replace(/\s+/g, " ");
  assert.match(flat, /A profile file holds your offer and your signal words only\. It never holds the account name, your pasted sources, a brief or a key\. Nothing on this page is saved in the browser\./);
});

test("the README gives the same advice about keys, and the same honesty about the rules", () => {
  const readme = read("README.md").replace(/\s+/g, " ");
  assert.match(readme, /restricted/);
  assert.match(readme, /spending limit/);
  assert.match(readme, /revoke/);
  assert.match(readme, /It never fetches a URL, never scrapes a site and never looks anything up\./);
  assert.match(readme, /a word finder, not research/);
  assert.match(readme, /needs a model or a person/);
  assert.match(readme, /https:\/\/shenrydev\.github\.io\/account-research-brief\//);
});

test("the README states the number of tests that are in the project", () => {
  const count = files.filter((name) => name.startsWith("test/")).reduce((sum, name) => {
    const text = read(name);
    // Tests written one by one, and tests written in a loop over a list, are both counted by running them.
    return sum + (text.match(/^test\(/gm) || []).length;
  }, 0);
  assert.ok(count > 100);
  assert.match(read("README.md"), /There are \d+ tests\./);
});

test("the page and the docs carry no prices and no sales pitch beyond the one footer line", () => {
  for (const name of ["index.html", "README.md", "SECURITY.md", "CONTRIBUTING.md"]) {
    // The table of other tools names the Discount Impact Calculator. That one row, word for word, is set aside, and the word stays refused everywhere else.
    const toolRow = "| [Discount Impact Calculator](https://seankhenry.com/tools/discount-impact-calculator) | What a discount does to margin per deal and how many more deals it takes to make the same total margin, with the working shown line by line. Runs in the browser. | [Source](https://github.com/shenrydev/discount-impact-calculator) |";
    assert.doesNotMatch(name === "README.md" ? read(name).replace(toolRow, "") : read(name), /hire me|book a call|pricing|per month|discount|limited time|industry standard|on average|typical(ly)? /i, name);
  }
  assert.equal(html.match(/Talk to Sean Henry/g).length, 1);
});

test("no analytics, tracking or outside script is named anywhere in the page or its scripts", () => {
  for (const name of scripts.concat(["index.html", "style.css"])) {
    assert.doesNotMatch(read(name), /analytics\.|gtag|googletagmanager|plausible|segment\.|mixpanel|hotjar|beacon|pixel|utm_/i, name);
  }
});

test("the README lists every other tool in the series, each with its page and its source, and not this one", () => {
  const readme = read("README.md");
  const section = readme.slice(readme.indexOf("## More free GTM tools"), readme.indexOf("## Contributing"));
  const rows = section.split("\n").filter((line) => /^\| \[/.test(line));
  assert.deepEqual(
    rows.map((row) => row.match(/^\| \[[^\]]+\]\((https:\/\/seankhenry\.com\/tools\/[a-z-]+)\) \| [^|]+ \| \[Source\]\((https:\/\/github\.com\/shenrydev\/[A-Za-z-]+)\) \|$/).slice(1)),
    [
      ["https://seankhenry.com/tools/speed-to-lead-calculator", "https://github.com/shenrydev/speed-to-lead-calculator"],
      ["https://seankhenry.com/tools/crm-dedupe-auditor", "https://github.com/shenrydev/crm-dedupe-auditor"],
      ["https://seankhenry.com/tools/rev-share-payout-calculator", "https://github.com/shenrydev/rev-share-payout-calculator"],
      ["https://seankhenry.com/tools/dedupe-cli", "https://github.com/shenrydev/Dedupe-CLI"],
      ["https://seankhenry.com/tools/gtm-agent-skills", "https://github.com/shenrydev/gtm-agent-skills"],
      ["https://seankhenry.com/tools/gtm-mcp-server", "https://github.com/shenrydev/GTMMCPserver"],
      ["https://seankhenry.com/tools/revops-plugin", "https://github.com/shenrydev/RevOpspluginforClaudeCode"],
      ["https://seankhenry.com/tools/awesome-gtm-engineering", "https://github.com/shenrydev/awesome-gtm-engineering"],
      ["https://seankhenry.com/tools/agent-guardrail-starter", "https://github.com/shenrydev/agent-guardrail-starter"],
      ["https://seankhenry.com/tools/gtm-systems-scorecard", "https://github.com/shenrydev/GTM-Systems-Scorecard"],
      ["https://seankhenry.com/tools/icp-account-scorer", "https://github.com/shenrydev/ICP-account-scorer"],
      ["https://seankhenry.com/tools/reverse-funnel-calculator", "https://github.com/shenrydev/reverse-funnel-calculator"],
      ["https://seankhenry.com/tools/pipeline-coverage-calculator", "https://github.com/shenrydev/pipeline-coverage-calculator"],
      ["https://seankhenry.com/tools/call-transcript-to-crm-notes", "https://github.com/shenrydev/call-transcript-to-crm-notes"],
      ["https://seankhenry.com/tools/sales-capacity-planner", "https://github.com/shenrydev/sales-capacity-planner"],
      ["https://seankhenry.com/tools/cac-payback-ltv-calculator", "https://github.com/shenrydev/cac-payback-ltv-calculator"],
      ["https://seankhenry.com/tools/sales-commission-calculator", "https://github.com/shenrydev/sales-commission-calculator"],
      ["https://seankhenry.com/tools/discount-impact-calculator", "https://github.com/shenrydev/discount-impact-calculator"],
      ["https://seankhenry.com/tools/outbound-math-calculator", "https://github.com/shenrydev/outbound-math-calculator"],
    ]
  );
  assert.doesNotMatch(section, /account-research-brief/i);
  assert.match(section, /This is one of a series of open source GTM tools\./);
  assert.doesNotMatch(section, /one of (\d+|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)\b/i);
});

test("the README and the page point at this tool's own demo, site page and source", () => {
  const readme = read("README.md");
  assert.match(readme, /\*\*\[Try the live demo\]\(https:\/\/shenrydev\.github\.io\/account-research-brief\/\)\*\*/);
  assert.match(readme, /https:\/\/seankhenry\.com\/tools\/account-research-brief\b/);
  assert.match(readme, /https:\/\/github\.com\/shenrydev\/account-research-brief\/actions\/workflows\/test\.yml/);
  assert.match(readme, /\(screenshot\.png\)/);
});
