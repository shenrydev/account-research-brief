# Security

This tool has two modes, and they make different promises.

- **The rules-only brief** (the default) sends nothing anywhere.
- **The AI brief** (optional) sends the sources you tick to the model provider you choose, with a key you supply, and only after you preview the request and press Send.

In both modes the tool works only from text you paste. It never fetches a URL, never scrapes a site and never looks anything up.

## What the rules-only brief does with your data

Nothing leaves your browser.

- There is no server, no database, no login, no cookies, no storage and no analytics.
- The page has no third-party scripts, fonts or images.
- Your pasted sources, your offer and the brief live only in the open page. Reload the page and they are gone.
- A web address inside your pasted text is only ever text. No code turns pasted text into an address, a link, an image or a request.
- The page never reads or writes its own address. There is no share link, so pasted text cannot end up in a link or in browser history.
- The example is built into the page. Loading it makes no request.
- "Download .md" builds the brief as a file and hands it to your browser to save on your device, under one fixed name. It happens only when you press the button, and it makes no request.
- "Download CRM note" and "Download account plan" do the same for two shorter shapes of the brief that is shown, each under its own fixed name. Both are built from that brief by fixed rules and hold nothing the brief does not.
- A batch of up to five accounts is held in the open page, like a single account. "Download all accounts in one file" builds one file from the brief of each account, under one of three fixed names, and makes no request. Nothing about a batch is saved in the browser.
- The date you give a source, the number of days that flags an old source and your choice of how to read a date such as 03/04/2026 stay in the page. They change what the brief says and nothing else. "Today" is read from your device's clock. No time service is asked.
- "Copy as Markdown" puts text on your clipboard when you press it, or shows it in a read-only box when the clipboard is not available. The page never reads your clipboard.
- "Save profile as a file" downloads a JSON file with one fixed name. It holds your offer and your signal words only. It never holds the account name, your pasted sources, a brief or a key. The code that writes it is given those named parts and nothing else.
- "Load a profile file" reads a file you pick, here in the page. It is not uploaded. The text must be the exact shape this tool writes, or the whole file is refused and nothing changes.
- "Download brief file" downloads a JSON file with one fixed name. It holds what the brief on the page shows: the account name, the day, whether it is a rules-only or an AI brief, and each item with its quote and source name. It never holds your full pasted sources, your offer, the notes or a key. The code that writes it is given the brief that is shown and copies only those named parts.
- "Load an earlier brief file" reads a file you pick, here in the page, to compare with the brief shown now. It is not uploaded and not saved in the browser. The earlier brief is held in the page's memory until you remove the comparison, clear everything or reload. The text must be the exact shape this tool writes, or the whole file is refused and nothing changes.

## What the AI brief does with your data

- A content security policy in `index.html` sets `default-src 'none'` and `connect-src https://api.anthropic.com https://api.openai.com`. Those two hosts are the only places the page can connect to. The browser itself refuses every other address, including this project's author.
- The request goes straight from your browser to the provider you picked. There is no server of ours in between. We never receive your text, your offer or your key.
- One file, `net.js`, is the only file that makes a request. It can call two fixed addresses, written as constants: `https://api.anthropic.com/v1/messages` and `https://api.openai.com/v1/chat/completions`. Neither is built from anything typed, pasted, loaded or received.
- What is sent: the sources you ticked, the account name, your offer text, a fixed instruction and the model id. An unticked source is not sent. Your signal words are not sent. The dates of your sources, the number of days and the way to read dates are not sent.
- With several accounts in a batch, a request is for the one account that is open and no other. There is no way to send a batch: each account needs its own preview and its own press of Send, switching account removes the preview, and the account cannot be switched while a request is out.
- Before anything is sent, the page shows the host, the names of the sources and the exact request body. Any change after that removes the preview, and Send needs a fresh one.
- A brief is one request with a two minute limit. "Stop" drops it. A "slow down" reply is retried twice and then given up on.
- Requests carry no cookies, follow no redirects and send no referrer.

### How a reply is handled

- A reply must be JSON with the six fixed parts, or it is not used. Anything else in it is dropped.
- Every piece of text from a reply is cut at a fixed length, stripped of control characters and placed on the page as plain text.
- Every signal and every person must carry a quote. The page looks for each quote in the sources that were sent, ignoring only capitals, line breaks, extra spaces and the kind of quote mark or dash. A quote must start and end on a whole word: the character on each side of it in the source must not be a letter or a digit, so "ever going public" is not found in "never going public", and a number such as 1,200 cannot be cut in two. A quote that is not there, or is under 8 characters, is flagged "Not found in your sources" and shown apart from the checked signals, on the page, in the Markdown and in print. A person whose name is not in the sources as whole words is flagged the same way, so the name "Ann" is not found in "annual".
- A person's role is not checked. It is the model's wording, and the quote beside a person is not checked for being about that person. The page says so above the list of people.
- The check is done by the page, not by the model. The model's own claim about which source a quote is from is not trusted: the page shows the source the quote was really found in.

### Your key

- It is typed into a password field with `autocomplete="off"` and held in one JavaScript variable in the page's memory.
- It is never written to storage, a cookie, the address, a download, the Markdown, the profile file, the console or any other part of the page.
- It is passed to one function, the request builder in `ai.js`, which puts it in one header: `x-api-key` for Anthropic, `authorization` for OpenAI. It is never in a request body or an address. The preview is built by a function that is not given the key.
- "Forget key" and "Clear everything" clear it. It is gone on reload.
- Error messages are fixed text. A provider's own error text, which could repeat part of a key, is never shown.
- **Create a restricted key just for this, with a low spending limit and only the access it needs, and revoke it when you are done.**

### What the provider sees

The provider receives the sources you chose to send, the account name and your offer text, and handles them under its own terms and data retention settings. This tool has no say in that. Read them before you send text about real companies or people.

## How to check this yourself

1. Open the page, then open your browser's developer tools and select the Network tab.
2. Load the example, edit a source, edit the signal words, copy the brief, download it, save and load a profile file, and download and load a brief file. Load the batch example, switch account, give a source a date, type a number of days, copy the CRM note and download all accounts in one file. No requests appear.
3. In the AI section, preview a request. Still no requests. Press Send, and the only request is to the one provider host you picked. With a batch loaded, compare the request body with the preview: they are the same text, and it holds the open account only.
4. In the Console tab, run `fetch("https://example.com")`. The browser refuses it and names the policy.
5. Read the source. It is twelve small files: `index.html`, `guard.js`, `extract.js`, `sample.js`, `verify.js`, `brief.js`, `profile.js`, `report.js`, `compare.js`, `ai.js`, `net.js`, `app.js`. Search them for `fetch`: in code, it is in `net.js` alone.
6. Save a profile as a file and open it in a text editor. It holds your offer and your signal words and nothing else.
7. Download a brief file and open it in a text editor. It holds the items the brief shows and nothing else.

You can also download the repo, turn off your internet connection, and open `index.html`. The rules-only brief works the same.

## What it defends against

| Attack | Defense |
|---|---|
| Your pasted text being sent somewhere by the rules-only brief | No code in that mode makes a request, and a test runs the page and counts none. The policy would refuse any address but the two provider hosts. |
| The page fetching an address that appears in pasted text | No script builds an address, a link, an image or a request from text. The only link a script makes points at a file it just built for a download. Tests pin this. |
| Text being sent to a host other than the provider you picked | The policy's `connect-src` lists exactly two hosts. `net.js` looks the address up by a fixed name in a frozen list of two, and a test checks that no other file can make a request. |
| More text being sent than you expect | Only ticked sources are sent. The exact body is shown first, and a change after the preview cancels it. Tests run the page and check that an unticked source is not in the body. |
| A batch sending an account you did not preview, or several at once | The request is built from the open account alone, by code that cannot reach the list of accounts. One press of Send makes one request. Switching, adding or removing an account removes the preview, and none of the three can be done while a request is out. Tests run the page with two accounts and check that the body sent is the previewed text and holds nothing of the other account. |
| The date of a source or the number of days being sent | The list of what is sent holds a name and a text for each source and nothing else. Tests check the request body is the same with and without dates. |
| A date field or a number of days made to hold something else, such as markup | A source date is used only if it is a real day written as 2026-03-03, from 1900 to 2100. The number of days must be digits, at most 36,500. Anything else is dropped or refused and never placed in the brief. |
| A date in pasted text being read the wrong way round | A date written as numbers is never guessed. If both readings are real days it is shown with both, marked ambiguous, until you choose day first or month first. |
| An "@" in pasted text calling a person by name where a brief is pasted | In every Markdown output an "@" before a letter or a digit is followed by an empty comment, so it stays text. The CRM note is plain text and leaves it as it is. |
| A made-up quote slipping into a CRM note or an account plan | Both shapes are built from the checked sections of the brief. What an AI brief showed apart as not found is left out, and only counted. Tests check that neither holds it. |
| Pasted text that tries to instruct the model (prompt injection) | The sources are sent as JSON inside one marked block, with `<` and `>` escaped so the text cannot close the block, and the instruction tells the model to treat it as data and to ignore instructions inside it. This lowers the risk and does not remove it, so the reply is held to a fixed shape, every quote is checked by the page, and the brief is labelled as a draft to check. |
| A model that makes up a quote, a person or a source | The page checks every quote and every name against the sources that were sent. One that is not found is flagged and shown apart, never among the checked signals. |
| A model reply that holds script, markup or a link | The reply must be JSON in the fixed shape, or it is not used. Text is cut at a fixed length, stripped of control characters, placed on the page as plain text and escaped in the Markdown. |
| The key leaking through storage, a link, a download, the page or a log | It lives in one variable. Tests pin every line that uses it, check that no file uses storage, cookies or the console, and run the page to check the key is in no element, download, copied text, profile file or brief file. |
| The key leaking through an error message | `net.js` drops the text of every error and never reads a header back. `ai.js` answers with fixed messages and never repeats a provider's error text. |
| The key being used to inject a header | A key must be one line of 8 to 400 printable characters with no spaces, or no request is built. |
| Pasted text leaking through a link | There is no share link, and no script reads or writes the page's address. A test fails if one does. |
| A hostile profile file: markup, script, odd names such as `__proto__`, extra parts, wrong types or a huge file | One function reads it. A file over 64 KB is refused before it is read. The JSON must have exactly the names this tool writes at every level, and every value must pass the same checks as text typed into the page. Anything else is refused whole with a fixed message that repeats nothing from the file, and the page stays as it was. |
| A hostile brief file: markup, script, odd names such as `__proto__`, extra parts such as a key or pasted sources, wrong types, hidden characters or a huge file | One function reads it. A file over 128 KB is refused before it is read. The JSON must have exactly the names this tool writes at every level, the six sections in order, lists inside fixed caps, and every text already clean and inside its length cap. Anything else is refused whole with a fixed message that repeats nothing from the file, and the page stays as it was. Text from a file that passes is placed on the page as plain text, like any other. |
| A key, the offer or unshown pasted text ending up in a brief file | The file is built from the brief that is shown by a function that copies only the named parts of each item. Tests check the saved file for the key, the offer and lines of the sources the brief does not show. |
| An earlier brief being kept after you are done | It is held in one variable in the page's memory. "Remove the comparison", "Clear everything" and a reload each drop it. Nothing is written to storage. |
| Pasted text or a key ending up in a profile file | The file is built by a function that is given the offer and the signal words alone. Tests check the saved file for the account, the sources and the key. |
| A signal word chosen to break the search, such as a pattern that never finishes | Signal words are escaped before they are used in a search, so each is matched as plain text. Their number and length are capped. |
| Script injection into the page from pasted text, a file or a model | The page never builds HTML from text. Trusted Types is enforced, so browsers that support it refuse to let any script do so. |
| Running text as code | The policy blocks `eval` and similar. Inline scripts and inline styles are blocked too. |
| Markdown, markup or a link inside pasted text or a reply, copied in the brief | Every value goes through one escape function. Line breaks become spaces, so a value cannot start a heading, and a bare address is not turned into a link. |
| Very large input or a very large reply that freezes the page | A source is read up to 20,000 characters, and there are at most 6. A reply is cut at a fixed size before it is read. The sentence splitter looks back a fixed, short distance at each full stop, so a long line written to make it slow does not, and a test times it. |
| Another site embedding the tool to trick you (clickjacking) | The page stays hidden unless it is the top-level page. |
| A download with a misleading name | Each of the eight downloads has its own fixed file name: the brief, the profile file, the brief file, the CRM note, the account plan, and the one file for a batch in each of its three shapes. No typed text is used in any of them, and a shape name that is not one of the three falls back to the full brief. |
| A compromised dependency | There are none. |
| Tracking or data left behind | No cookies, no storage, no analytics, and nothing written to the address. |

Tests in `test/security.test.js`, `test/page.test.js`, `test/verify.test.js`, `test/brief.test.js`, `test/profile.test.js`, `test/compare.test.js`, `test/dates.test.js`, `test/shapes.test.js`, `test/ai.test.js` and `test/net.test.js` check these on every change, so a later edit cannot quietly remove one. No test calls a real provider or uses a real key: the sender is tested with a stand-in for the browser's request function.

## Limits you should know

- This is a static page hosted on GitHub Pages. Whoever controls this repository controls what the demo serves, and a page you paste a key or confidential text into can use them. If that matters to you, download the files, read them, and run your own copy.
- A key in a browser page can be read by that page's scripts and by browser extensions you have installed. That is why the advice is a restricted key with a low spending limit, revoked afterwards. The same extensions can read your pasted text.
- A browser or a password manager may still offer to save the key field, even though the page asks it not to.
- The policy allows the two provider hosts, not just the two addresses. A policy set in a page cannot be narrower than that in every browser, so the single address for each host is fixed in `net.js` and pinned by tests.
- Marking pasted text as data lowers the chance that text in a source steers the model. It cannot rule it out.
- The quote check proves that the quoted words are in your sources. It does not prove that the model's label for a signal, the role it gives a person, its summary, its priorities or its questions are right, and it does not check those at all. A model can also quote real words out of context.
- The quote check ignores capitals, spacing and the kind of quote mark or dash. Two sentences that differ only in those ways count as the same.
- The whole word rule is strict. A real quote that starts or ends in the middle of a word, or right after a letter with no space, is flagged as not found. In text written without spaces between words, only a quote that runs from one break to the next can pass.
- The request formats for the two providers are tested against stand-in replies, not against the live services.
- The frame protection relies on script, because GitHub Pages cannot send the response header that does this job natively. It fails closed: if scripts are disabled, the page stays hidden.
- A downloaded brief is an ordinary file on your device. It holds quotes from your pasted text. Whoever you send it to can read them. The same goes for a CRM note, an account plan and the one file for a batch, which holds every account in it.
- The age of a source is only as right as the date you gave it and your device's clock. The page checks neither.
- The CRM note is plain text. If you paste it into a field that treats text as markup, that field decides what happens to it. The note itself adds no markup.
- A brief file is an ordinary file on your device. It holds the account name and the quotes the brief shows. Whoever you send it to can read them. It is not signed, so the page cannot tell a file it saved from one written by hand in the same shape. A file from someone else can only add text to the comparison, shown as plain text.
- A profile file is an ordinary file on your device. It holds your offer text and your signal words. Whoever you send it to can read it.
- Text on your clipboard can be read by whatever you paste it into.

## Supply chain

- Zero runtime dependencies and zero build step. What is in the repo is what runs.
- The test workflow pins its one GitHub Action to a commit and has read-only permissions. It uses no secrets.

## Reporting a problem

Open a private report from the repository's Security tab, under "Report a vulnerability". Please do not open a public issue for security problems.
