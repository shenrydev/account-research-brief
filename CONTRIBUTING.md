# Contributing to Account Research Brief

Thanks for wanting to help. Small, focused changes are the easiest to review.

## Before you start

- For a bug, open an issue with the steps to see it. For a new feature or a new kind of rule, open an issue first so we can agree on the shape before you write code.
- For a security problem, do not open a public issue. Follow [SECURITY.md](SECURITY.md).

## Where things live

- The rules that find signals, people, numbers and dates are in `extract.js`. It has no DOM and no network code, and `test/extract.test.js` covers it.
- The six sections of a brief are put together in `brief.js`, and the quote check is in `verify.js`.
- The text sent to a model, the request bodies and the check on every reply are in `ai.js`. It makes no request itself.
- `net.js` is the only file allowed to make a request, and only to the two fixed provider addresses. A test fails if any other file does.
- The Markdown output, the CRM note, the account plan and the one file for a batch are in `report.js`, and the profile file is written and read in `profile.js`.
- The age of a source is worked out in `brief.js`, and a date written as numbers is read in `extract.js`. A date that could be read two ways is never guessed. Do not add a default.
- The brief file and the comparison with an earlier brief are in `compare.js`. A file is read whole or refused whole. Do not loosen that check.
- The example account is in `sample.js`. It is made up.

## Rules for a change

- No dependencies. The project has none, and a test fails if one is added.
- The tool works only from pasted text. It never fetches a URL, never scrapes and never looks anything up. That is a promise to the people who use it.
- The rules-only brief makes no request of any kind, and it never writes a judgement. A section the rules cannot fill says it needs a model or a person.
- A quote from a model is never shown as found unless `verify.js` finds it in the sources that were sent. Do not loosen the check.
- An AI request is for one account, and what is sent is exactly what the preview showed. Do not add a way to send a batch.
- There is no built-in number of days for an old source. The user types one or nothing is flagged.
- No new address may be added to the content security policy or to `net.js` without an issue that agrees it first.
- An API key is never stored, logged, shown, put in a link or put in a download. Tests in `test/security.test.js` pin this. Do not loosen them.
- Pasted text is never put in a link, in storage or in the profile file.
- The page must keep working from a plain file with no build step.
- Every change in behavior comes with a test.
- Sample data is made up. Never commit text about a real company or a real person, and never commit a key.
- Plain words in text people read. No em dashes. No statistics or benchmarks stated as fact.

## Run the tests

```bash
npm test
```

There is no install step. The tests make no network request and need no key.

## Send the change

1. Fork the repository and make a branch.
2. Make the change with its test.
3. Run the tests.
4. Open a pull request that says what changed and why.

By contributing, you agree that your work is released under the [MIT license](LICENSE).
