# PDF report for clients

`/seo-autopilot pdf-report` produces what an agency hands to a client or a prospect: a designed PDF that someone without technical knowledge understands and can decide on. It needs no code access, a public address is enough.

## 1. Get the facts

The PDF is a second form of the report, never a separate audit.

- A reviewed `SEO-REPORT.md` for this site, not older than 30 days: run the checker again and use it. If the site changed, or an answer of the owner overturns a measure, correct `SEO-REPORT.md` too, with a dated line saying what changed. Its numbers stay; a dropped measure leaves a gap. If it recommends a business profile and nobody has confirmed that customers are met in person, ask that as well.
- Otherwise do report mode completely first, including the review.
- The site is not the one in this project (a client's or a prospect's address): name the files `SEO-REPORT-<domain>.md` and `SEO-REPORT-<domain>.pdf`, so the project's own report stays untouched. Work with normal page requests only. Search Console, Bing and business profiles are "not checked" without access.

## 2. Ask once

One question, only for what you do not know: who the report is from (name, contact, logo file, brand colour) and who it is for. Suggest what the project shows. Without an answer, leave the fields out; the PDF works without a sender. For the user's own site, no recipient is needed.

## 3. Write it for the reader

Fill a JSON file in a temporary folder, following `assets/report-pdf.example.json`. `report-pdf.mjs --help` lists the fields.

- **Language:** the reader's. No rule names, no file paths with line numbers, no DO, GO or GUIDE, no commands. Explain a term the first time: "canonical, the note that tells Google which address counts".
- **Order:** what it means for the business, then the evidence. "Customers searching for the order page cannot find it", then "it carries `noindex`".
- **Summary:** three to five sentences that stand alone, because many read nothing else. Then the three measures that matter most, and what already works. Praise only what was checked.
- **Sections:** technical findings, content, AI assistants, presence outside the site with competitors, new pages. Leave out what has nothing to say.
- **Measures:** all of them, with the numbers of `SEO-REPORT.md`. Merge none, so both documents stay comparable. If a number is missing because a measure was dropped, say why in one sentence in `measuresNote`. `who` addresses the reader: "Agency" or "You". Give effort only if you can justify it; the PDF labels it as an estimate.
- **Roadmap:** phases that depend on each other, usually obstacles, foundations, content, review.
- **Method and limits:** what was checked, when, how many pages, how many runs, and what was not. Always include that nobody can promise rankings or mentions by assistants.

## 4. What must not be in it

- A total score, a predicted ranking, traffic or revenue. There is no honest basis for them.
- Prices, contract terms, references or qualifications of the sender, unless the user gave them for this report.
- Claims of manual or expert review that did not take place.
- Fear. A gap is described by its effect, not as a threat.
- Findings that only concern internal documents, such as an outdated README. Word the measure by its effect on the site, or say what the reader gains.
- Internal matters: open questions to the owner, assumptions about them, anything from the "do not mention" list, private data found on the way.
- Statements about competitors without a direct link and a date, and names of competitors the user has not agreed to: write "a comparable agency" then. A paid place in a list is called paid. A client may pass the PDF on.

If the site belongs to someone else and you found something they would not want public, such as an open customer area, put it in the message to the user, not in the PDF.

## 5. Create and check

```bash
node <skill>/scripts/report-pdf.mjs <temp>/report.json --out SEO-REPORT.pdf
```

`--format Letter` for the USA and Canada. English and German labels are built in (`de-CH` writes ss instead of ß); translate `labels` for other languages.

Then have the text reviewed (`helpers.md`, "Before a PDF is handed over"), because it was rewritten and somebody will rely on it. Open every page of the PDF: is the logo readable, a table cut off, a page nearly empty? Correct the JSON, not the PDF. Keep the file out of the published folder.

Finish with the path, the number of pages, and one line on what the user should read before handing it over. If the report is about the user's own site, say that it shows their own weaknesses, so it is no sample for prospects. Send it to nobody.
