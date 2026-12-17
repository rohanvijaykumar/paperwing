---
title: Find text & redact
summary: Find every name, word, phone number, email address, card number or date in one document or all open ones, and mark them for redaction in one go.
keywords: [find and redact, search and redact, redact all, redact phone numbers, redact email addresses, redact credit card numbers, redact social security numbers, redact dates, word list, regular expression, regex, pattern, mask card number]
---

Marking text by hand is fine for a few words. When a name appears on forty
pages, or you have to remove every phone number and email address, let
Paperwing find them. **Find text & redact** is part of [](tool:redact): it
searches the document, lists what it found with a checkbox for each, and marks
the ones you keep checked. You review the marks, then apply them as usual.

## When to use it

- A person's name, or a client's, must come out of a long document wherever
  it appears.
- You have a list of names or case numbers to remove (in a text file or a
  spreadsheet).
- Every phone number, email address, card number or date must go before a
  document is published.
- Several documents are open and the same words must come out of all of them.

## How to find and redact

1. Open the PDF (or all the PDFs, to search them together).
2. Choose **Redact a PDF** in **All tools**, or press {{key toolRedact}}.
3. In the panel's **Find text & redact** section, choose what to **Search
   for**: **Word or phrase**, **Word list** or **Patterns** (see below), and
   fill it in.
4. Set **Whole words only**, **Case sensitive** and **Ignore accents** if you
   need them. With several documents open, choose **Search in**: **This
   document** or **All open documents**.
5. Click **Search**. The results appear in a list, page by page, each with a
   little of the text around it. Long documents show a progress bar; click
   **Stop** to end the search early.
6. Uncheck any result you want to keep. Checked results are highlighted on
   the pages; click a result's text to see it there. **Check all** and
   **Uncheck all** help with long lists, and **Show more** lists the rest of a
   long one.
7. Click the **Mark** button under the list (it says how many, such as "Mark
   12 results for redaction"). The checked results become redaction marks,
   all in one step: {{key undo}} takes them back.
8. Check the marks in the **Redactions** panel, then click **Apply** to remove
   what's under them. See [](tool:redact) for applying and saving.

{{shot find-redact | Find text & redact with results listed, each with its page and a checkbox.}}

## What you can search for

### Word or phrase

One word or phrase, typed in **Find**. Paperwing finds it even when it runs
across a line break, or is split with a hyphen at the end of a line
("exam-ple"). Curly and straight quotes and apostrophes count as the same.

### Word list

Many words or phrases at once, one a line, in **Words and phrases**. To fill
the list from a file, click **Import…** and choose a text file with one a
line, or a spreadsheet saved as CSV. **Clear** empties the list. Paperwing
doesn't remember what you searched for, as it may be private.

### Patterns

Tick any of these, and Paperwing finds them however they're written:

| Pattern | Finds, for example |
| --- | --- |
| **Phone numbers** | (555) 123-4567, +44 20 7946 0958, 07700 900123, +91 98765 43210 |
| **Credit card numbers** | 4111 1111 1111 1111 (13 to 19 digits that pass the card number check, so random numbers aren't caught) |
| **Social security numbers** | 123-45-6789 (U.S. numbers) |
| **Email addresses** | name@example.com, even when one wraps onto the next line |
| **Dates** | March 5, 2026; 5 March 2026; 2026-03-05; 05/03/2026; 05-Jan-2026; March 2026; 03/2026. Month names in English and other widely used languages. |

**Custom pattern** lets you write your own as a
[regular expression](glossary:regular-expression) (the way JavaScript writes
them), for things like reference numbers: `[A-Z]{3}\d{6}` finds three capital
letters followed by six digits. Paperwing checks it as you type, warns you if
it may be slow, and stops a search that takes too long.

## Options

| Option | Default | What it does |
| --- | --- | --- |
| **Search for** | Word or phrase | **Word or phrase**, **Word list** or **Patterns**. |
| **Whole words only** | Off | Finds "Ann" but not "Annual" or "Joanne". |
| **Case sensitive** | Off | Finds "Smith" but not "SMITH". |
| **Ignore accents** | Off | "José" finds "Jose", and "Jose" finds "José". |
| **Search in** | This document | **All open documents** searches every open PDF. Shown only when more than one is open. |
| **Mark** | Whole result | **Whole result**, or **Part of it**: only some of each result's letters and digits. |
| **Letters and digits to mark** | 4, from the end | With **Part of it**: how many letters and digits to mark, counted **from the start** or **from the end**. 12 from the start of a card number leaves its last 4 showing. |

**Part of it** is handy for card and account numbers: mark all but the last
four digits, as banks print them. It's switched off again each time you open
the tool, so it doesn't quietly cut later searches short.

## Searching several documents

With **All open documents**, the results list shows each document's results
under its name. Marking them puts marks in each document. Each document is
redacted on its own: switch to its tab, check its marks in the **Redactions**
panel and click **Apply** there, then save it.

If you change or close a document after searching it, its results are
cleared, because they no longer fit its pages. Search again.

## Limits

- Scanned pages have no text to search. Paperwing lists the pages it couldn't
  search; run [OCR PDF](tool:ocr-pdf) on them first, or mark them by hand as
  areas.
- At most 5,000 results are listed for each page. Search for something more
  specific if a pattern finds too much.
- Patterns are good, but not perfect: an unusual way of writing a number or a
  date may be missed, and now and then something else is caught. Always look
  through the results and the pages.
- Text that's part of a picture (a logo, a stamp, a signature) can't be found.

## Tips

- Search for every spelling of a name: with and without a middle initial,
  first name alone, the surname alone, and initials.
- Keep **Whole words only** on for short names, so they aren't found inside
  other words.
- After applying, search again: nothing should be found.
- For a single text mark you made by hand, **Mark every instance** in the
  **Redactions** panel does the same search for you.

## Related pages

- [](tool:redact): marking, applying and redaction properties.
- [Find text](page:viewing/find): search without redacting.
- [](tool:ocr-pdf): make scanned pages searchable.
