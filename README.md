# Account Research Brief

[![Tests](https://github.com/shenrydev/account-research-brief/actions/workflows/test.yml/badge.svg)](https://github.com/shenrydev/account-research-brief/actions/workflows/test.yml)

Paste what you already have about one account and get a one-page brief with the same six sections every time, with every signal quoted from your own text.

It works only from the text you paste. It never fetches a URL, never scrapes a site and never looks anything up.

It has two modes. The rules-only brief is the default: it runs entirely in your browser, needs no key and makes no network request. The AI brief is optional: with your own model API key, a model reads the sources you tick and writes the judgement sections, and the page then checks every quote against your text.

No signup, no tracking, nothing stored.

**[Try the live demo](https://shenrydev.github.io/account-research-brief/)**

More about the tool: https://seankhenry.com/tools/account-research-brief

## Screenshot

[![An AI brief for the built-in made-up company, built from a stand-in reply: two signals with quotes found in the pasted sources, a red box headed "Not found in your sources" holding one signal with a made-up quote and one person who is in no source, and below the brief the part headed "Compare with an earlier brief" with its "Download brief file" button](screenshot.png)](https://shenrydev.github.io/account-research-brief/)

The built-in example, a made-up company, at 1280 pixels wide. The AI brief shown was built from a stand-in reply written for this picture, with one made-up quote and one made-up person in it on purpose. No provider was called.

## What it does

- **Takes pasted text, in labelled boxes:** your notes, a CRM row, text copied from the company's own site, a press release. Each box has a source name, so every line of the brief says where it came from.
- **Six fixed sections:** what the company does, signals found in the pasted text, likely priorities, people and roles mentioned, open questions to ask on a first call, and what is not in the sources.
- **Signals with a quote and a source:** a signal is a sentence from your text, quoted as it stands, with the name of the source it came from. A sentence that already starts or ends with a quote mark is shown with one mark there, not two.
- **Signal words you can edit:** the rules look for words in named groups, such as Hiring or Funding. The starting list is an example to edit, not a standard.
- **People, numbers and dates by pattern:** a name next to a job title, money, percentages, counts with a unit, and dates.
- **Gaps, stated:** the last section lists what the rules looked for and did not find.
- **Your offer, optional:** what you sell and who you sell to. It is printed at the top of the brief, and the AI brief uses it.
- **A profile file:** your offer and your signal words can be saved as a small JSON file and loaded again. Nothing is saved in the browser.
- **Copy as Markdown, download a .md file, or print:** the print layout drops the controls and aims for one page where the content allows.
- **An optional AI brief with checked quotes:** a model must give a word-for-word quote for every signal and every person. The page looks for each quote in the sources you sent. One that is not there is marked "Not found in your sources" and shown apart.
- **Compare with an earlier brief:** download a small brief file today, load it next time you research the account, and the page lists what is new, what is gone and what is unchanged in each section.
- **No share link:** your pasted text may be confidential, so it is never put in an address.

## Use it

Open the [live demo](https://shenrydev.github.io/account-research-brief/), or download this repo and open `index.html`. There is no build step and nothing to install.

1. Press "Load an example" to see a finished brief for a made-up company, or paste your own text into the source boxes and give each a name.
2. Optionally fill in what you sell and who you sell to, and edit the signal words.
3. Read the brief. It updates as you type.
4. Copy it as Markdown, download it, or print it.
5. To see what changed later, press "Download brief file" now. Next time, build the brief again and load that file under "Compare with an earlier brief".
6. Optionally, in the AI section: pick a provider, paste your key, tick the sources to send, press "Preview what will be sent", read the request, then press Send.

## How the rules-only brief is worked out

The rules-only brief is a word finder, not research. Every line in it is a piece of your pasted text that matched a fixed rule.

- **Sentences:** each source is split into lines, and each line into sentences at a full stop, question mark or exclamation mark followed by a capital letter or a digit.
- **Signals:** a sentence is a signal if it holds one of your signal words at the start of a word, so "launch" also finds "launched". At most 6 are shown for a group and 30 in all.
- **What the company does:** up to 4 sentences that hold a phrase such as "is a", "provides" or "founded in", or a line that starts with "Industry:". They are quoted, not summarized.
- **People:** two or three capitalized words next to a job title, such as "Name Surname, VP of Sales". A person with no title beside the name is not found.
- **Numbers and dates:** money, percentages and counts with a unit from a fixed list, such as "420 employees". Dates written with a month and a year, as 2026-03-03, as a quarter, or as a year after a word such as "in" or "by".
- **Likely priorities and open questions:** these are judgement, so the rules never write them. Both sections say "needs a model or a person".

What this means in practice:

- It misses anything worded in a way the rules do not expect.
- It quotes a sentence when a signal word is used in another sense. Read each one.
- It cannot tell what matters, what is new, or what is wrong or out of date in your text.
- It reads English wording only.

The starting signal words, in 9 groups:

```text
Hiring: hiring, hire, recruit, job opening, open role, headcount, new role
Funding: funding, raised, series a, series b, series c, seed round, investment, investor, acquired, acquisition
Launch: launch, released, rollout, rolled out, introduc, announc, new product
Expansion: expand, expansion, new office, new market, new region, new warehouse, opened, opening
Migration: migrat, replac, switch, moving off, moving to, consolidat, legacy, upgrad
Tools: crm, erp, spreadsheet, software, platform, integration, tech stack, data warehouse
Leadership: appointed, promoted, joined as, stepped down, new ceo, new cfo, new coo
Pain: manual, delay, struggl, problem, complain, churn, backlog, error
Contract: renewal, contract, rfp, tender, procurement, vendor review
```

## The example

"Load an example" fills the page with a made-up company, Brindlemoor Cold Chain, and a made-up offer. The company, the people, the web address and the phone number are invented. The web address ends in `.example` and the phone number is in the range reserved for fiction.

It has 4 sources and 1,309 characters of text: rep notes (430), a CRM row (266), text from an About page (270) and a press release (343).

The rules-only brief for it shows:

| Part | What the rules find |
|---|---|
| What the company does | 4 quoted sentences |
| Signals | 10, in 8 of the 9 groups |
| Numbers with units | 12 |
| Dates | 6 |
| People with a title | 3 |
| Likely priorities | Needs a model or a person |
| Open questions | Needs a model or a person |
| What is not in the sources | No sentence with a "Contract" word |

A test checks these figures against the example, so this table cannot drift from the code.

## Compare with an earlier brief

Research on an account goes stale. This part shows what moved since last time, without storing anything.

1. With a brief on the page, press "Download brief file". It saves `account-research-brief-saved.json`.
2. Later, paste the account's text again, then pick that file under "Load an earlier brief file".
3. The page lists each section with three groups: **New** (in the brief shown now, not in the earlier one), **Gone** (in the earlier one, not in this one) and **Unchanged**. The lists follow the text as you type.
4. "Remove the comparison" takes it off the page.

How items are matched:

- An item counts as unchanged only when its group, its words and its quote are the same. Capitals are ignored. One changed word makes an item new and its older wording gone.
- The source name is not compared, so renaming a source box does not make every line look new.
- Each number and each date is compared as an item of its own.
- In an AI brief, what was shown apart under "Not found in your sources" is compared too, under that heading.
- A model rarely words a point the same way twice, so two AI briefs show more as new and gone than really changed. The comparison says most about rules-only briefs.

What a brief file holds: the account name, the day it was saved, whether it was a rules-only or an AI brief, and the items each section shows, with their quotes and source names. It never holds your full pasted sources, your offer, the notes or a key. It is version 1 of a small JSON format, and a file that is not exactly that shape is refused whole.

For the built-in example, the brief file is 7,241 bytes and holds 37 items. Change three things in the example (move the dispatch deadline from Q3 2026 to Q4 2026, replace the hiring sentence with "We are hiring 40 drivers this summer.", and add "They signed a contract renewal with their current vendor in June 2026." to the rep notes), load the file saved before, and the page shows 6 new, 5 gone and 32 unchanged:

| Section | New | Gone | Unchanged |
|---|---|---|---|
| What the company does | 0 | 0 | 4 |
| Signals, numbers and dates | 6 | 4 | 24 |
| People and roles | 0 | 0 | 3 |
| What is not in the sources | 0 | 1 | 1 |

The one gap that is gone is "No sentence with a "Contract" word", because there is one now. Tests check these figures too.

## The AI brief

This part is optional and off until you press Send.

- **Your own key:** from Anthropic or OpenAI. The request goes straight from your browser to the provider. There is no server of ours in between.
- **What is sent:** the sources you tick, the account name, your offer text, a fixed instruction and the model id. Nothing else.
- **A preview first:** the page shows the exact request body before anything is sent. Any change after that removes the preview, and Send needs a fresh one.
- **One request for a brief:** with a two minute limit. "Stop" drops it.
- **Structured output:** the model is asked for the six sections in a fixed JSON shape. A reply in any other shape is not used.
- **Every signal needs a quote:** and every person too. The page checks each quote against the sources you sent, ignoring only capitals, line breaks, extra spaces and the kind of quote mark or dash. A quote must start and end on a whole word, so a changed word fails, and so does a word or a number cut short. A quote under 8 characters is too short to check and fails. A person passes only if the name is in the sources too, as whole words.
- **A person's role is not checked:** the role beside a name is the model's wording, and the quote is not checked for being about that person. The page says so above the list.
- **A failed quote is never trusted silently:** it is shown apart, under "Not found in your sources", on the page, in the Markdown and in print.
- **Pasted text is treated as data:** it is sent inside one marked block, and the instruction tells the model to ignore anything in it that looks like an instruction.
- **The reply is treated as untrusted:** it is cut at fixed lengths and placed on the page as plain text.
- **The model id is yours to set:** the page starts with an example default for each provider. Model names change, so type the one your key can use.

A checked quote proves the words are in your sources. It does not prove the model's reading of them, its summary, its priorities or its questions. Treat the AI brief as a draft to check.

### About your key

- It is held in the page's memory only. It is never saved, never put in a link, a download or the profile file, and it is gone when you reload or press "Forget key".
- Create a restricted key just for this, with a low spending limit and only the access it needs, and revoke it when you are done.
- The provider handles what you send under its own terms. Read them before you send text about real companies or people.

## Privacy

- No server, no database, no login, no cookies, no storage, no analytics.
- No third-party scripts, fonts or images.
- The rules-only brief makes no network request at all.
- The page never fetches an address that appears in your pasted text. A web address in your text is only ever text.
- There is no share link. Nothing you paste is ever put in the page's address.
- A profile file holds your offer and your signal words only. It never holds the account name, your pasted sources, a brief or a key.
- A brief file holds what the brief shows and nothing else. It never holds your full pasted sources, your offer or a key. Loading one reads it in the page. It is not uploaded and not saved in the browser.
- Reload the page and everything is gone.

## Limits

- Up to 6 sources of 20,000 characters each. Longer text is cut at that length and the page says so.
- An account name of up to 80 characters, a source name of up to 60, and 600 characters for each offer box.
- Up to 12 groups of signal words, with up to 24 words in a group.
- A profile file of up to 64 KB, and a brief file of up to 128 KB.
- The comparison matches items by their exact words. It cannot tell that two differently worded lines mean the same thing.
- It knows nothing that is not in your pasted text.
- English wording only. Names in other scripts, and dates written as 03/04/2026, are not found.
- A model can be wrong, can be steered by text in a source, and may answer differently each time.
- The AI brief costs whatever your provider charges for one request.
- No test in this project calls a real provider, so the two request formats are checked against stand-in replies only. If a provider changes its API, the AI brief may stop working until this is updated.

## Security

The rules-only brief cannot send your text anywhere, and the browser enforces that. The AI brief can reach two fixed hosts and nothing else, and only after you preview and press Send. Details, the list of attacks it defends against and how to verify it are in [SECURITY.md](SECURITY.md).

## Run the tests

Needs Node 20 or newer. No install step.

```bash
node --test
```

There are 842 tests. They run on Linux and Windows on every push. No test calls a real provider or uses a real key.

## Files

| File | What it is |
|---|---|
| `index.html` | The page |
| `extract.js` | The rules: sentences, signal words, people, numbers and dates. No DOM |
| `sample.js` | The made-up example account and offer |
| `verify.js` | Checks that a quote is a piece of the pasted text |
| `brief.js` | Puts the six sections together, for the rules-only brief and for the AI brief |
| `report.js` | Builds the Markdown and escapes every value |
| `profile.js` | Writes the offer and signal words as the text of a JSON file and reads one back, refusing anything malformed |
| `compare.js` | Writes a brief as the text of a JSON brief file, reads one back, refusing anything malformed, and says what changed between two briefs |
| `ai.js` | Builds the prompt and the request for each provider, and checks every reply. Makes no request |
| `net.js` | The only file that makes a request. Two fixed addresses, a time limit and Stop |
| `app.js` | Connects the page to all of the above |
| `guard.js` | Keeps the page hidden if another site tries to embed it |
| `style.css` | Styles, light and dark, and the print layout |
| `test/extract.test.js` | Tests for the rules |
| `test/sample.test.js` | Tests that the example gives the figures in this file |
| `test/verify.test.js` | Tests for the quote check |
| `test/brief.test.js` | Tests for the six sections, with made-up quotes and hostile replies |
| `test/report.test.js` | Tests for the Markdown, with hostile input |
| `test/profile.test.js` | Tests for the profile file, with hostile input |
| `test/compare.test.js` | Tests for the brief file and the comparison, with hostile files |
| `test/ai.test.js` | Tests for the prompt, the request for both providers, and replies that are hostile or malformed |
| `test/net.test.js` | Tests for the sender, with a stand-in for the browser's request function |
| `test/page.test.js` | A run of the page's own scripts against a stand-in page, with hostile pasted text and model replies |
| `test/security.test.js` | Tests that the security promises still hold |

## More free GTM tools

This is one of a series of open source GTM tools. Each one is free, has no signup, and keeps your data on your machine. Three of them can optionally send text you pick to a model provider, with your own key, and only when you turn that on.

| Tool | What it does | Code |
|---|---|---|
| [Speed-to-Lead Calculator](https://seankhenry.com/tools/speed-to-lead-calculator) | How fast your team answers new leads, and what the delay costs. Runs in the browser. | [Source](https://github.com/shenrydev/speed-to-lead-calculator) |
| [CRM Dedupe Auditor](https://seankhenry.com/tools/crm-dedupe-auditor) | Finds likely duplicate records in a CRM export and says why each pair matched. Runs in the browser. | [Source](https://github.com/shenrydev/crm-dedupe-auditor) |
| [Rev Share and Payout Calculator](https://seankhenry.com/tools/rev-share-payout-calculator) | Partner payouts, tiers, holds and statements from one file. Runs in the browser. | [Source](https://github.com/shenrydev/rev-share-payout-calculator) |
| [Dedupe CLI](https://seankhenry.com/tools/dedupe-cli) | Finds duplicate records in a CRM export from the command line, and writes a cleaned copy. | [Source](https://github.com/shenrydev/Dedupe-CLI) |
| [GTM Agent Skills](https://seankhenry.com/tools/gtm-agent-skills) | Skills that teach a coding agent common RevOps jobs. | [Source](https://github.com/shenrydev/gtm-agent-skills) |
| [GTM MCP Server](https://seankhenry.com/tools/gtm-mcp-server) | A read-only local MCP server with tools for CRM exports. | [Source](https://github.com/shenrydev/GTMMCPserver) |
| [RevOps Plugin for Claude Code](https://seankhenry.com/tools/revops-plugin) | The skills, an analyst agent and the server in one install. | [Source](https://github.com/shenrydev/RevOpspluginforClaudeCode) |
| [Awesome GTM Engineering](https://seankhenry.com/tools/awesome-gtm-engineering) | A curated list of open source GTM tools, with the license on every entry. | [Source](https://github.com/shenrydev/awesome-gtm-engineering) |
| [Agent Guardrail Starter](https://seankhenry.com/tools/agent-guardrail-starter) | A plan, limits, approval, a receipt and an undo between an automated agent and changes to your CRM records. | [Source](https://github.com/shenrydev/agent-guardrail-starter) |
| [GTM Systems Scorecard](https://seankhenry.com/tools/gtm-systems-scorecard) | Grades your go-to-market systems across six areas and ranks your own gaps. Runs in the browser. | [Source](https://github.com/shenrydev/GTM-Systems-Scorecard) |
| [ICP Account Scorer](https://seankhenry.com/tools/icp-account-scorer) | Scores every account in a CSV against your ideal customer profile, with a tier and the reasons. Runs in the browser. | [Source](https://github.com/shenrydev/ICP-account-scorer) |
| [Reverse Funnel Calculator](https://seankhenry.com/tools/reverse-funnel-calculator) | Works back from a revenue target to the deals, meetings and leads it takes, and the date each must exist by. Runs in the browser. | [Source](https://github.com/shenrydev/reverse-funnel-calculator) |
| [Pipeline Coverage Calculator](https://seankhenry.com/tools/pipeline-coverage-calculator) | Whether you have enough pipeline to hit the number, and how much more you need if you do not. Runs in the browser. | [Source](https://github.com/shenrydev/pipeline-coverage-calculator) |
| [Call Transcript to CRM Notes](https://seankhenry.com/tools/call-transcript-to-crm-notes) | Turns one pasted sales call transcript into CRM-ready notes with fixed sections, every next step quoted from the transcript. Runs in the browser. | [Source](https://github.com/shenrydev/call-transcript-to-crm-notes) |
| [Sales Capacity Planner](https://seankhenry.com/tools/sales-capacity-planner) | How many reps you need, hired by when, to hit the number, from your own quota, ramp, attrition and hiring plan. Runs in the browser. | [Source](https://github.com/shenrydev/sales-capacity-planner) |
| [CAC Payback and LTV Calculator](https://seankhenry.com/tools/cac-payback-ltv-calculator) | Works out customer acquisition cost, payback period and lifetime value from your own numbers, and shows which definition each one uses. Runs in the browser. | [Source](https://github.com/shenrydev/cac-payback-ltv-calculator) |

## Contributing

Want to help? See [CONTRIBUTING.md](CONTRIBUTING.md). New rules, with a made-up sentence each should find, and clearer wording are welcome.

## License

[MIT](LICENSE). Built by [Sean Henry](https://seankhenry.com).
