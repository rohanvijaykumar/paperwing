---
title: "Bates numbering"
summary: "Stamp a running number on every page of one or more PDFs, as legal and business documents need, with your own prefix and layout."
tools: [bates-numbering]
keywords: [bates, bates stamp, legal numbering, exhibit, discovery, document control number, sequential numbers, case number]
options:
  files: More PDFs to number after the open document. Their numbers carry on from the open document's last page, in the order listed. Drag them to change the order.
  style: A ready-made layout for the number, from plain numbers with leading zeros to "Exhibit 1 Case XYZ 000001 Page 1". Choose **Custom** to write your own **Template**.
  template: "What's written on each page. With a ready-made **Style** it shows that style's template; with **Custom** you write it. [BATES] is the running number, [PAGE] the page's number within its file, [FILE] the file's number, and [FILENAME] the file's name without .pdf. Anything else is written as it is."
  padding: How many digits the running number has, filled out with leading zeros (000001), or **None (1)** for no zeros.
  start: The running number on the first page of the first file.
  fileStart: The number [FILE] has for the first file. Each following file counts up by one.
  position: Where the number goes on the page, at the top (header) or bottom (footer), left, centre or right.
  font: The typeface of the number.
  size: How big the number is, from 6 to 72 points.
  color: The colour of the number.
---

Bates numbering writes a unique, running number (a
[Bates number](glossary:bates-number)) on every page, such as
ABC000001, ABC000002 and so on. It's the usual way to label pages in legal
cases and audits, so everyone can refer to exactly the same page. The
numbering can run on across several files.

## When to use it

- You're preparing documents for a court case or disclosure, and each page
  needs its own number.
- Several files must be numbered as one set, the second file carrying on where
  the first stopped.
- You need a prefix such as a case or client name in front of each number.

## How to use it

1. Open the first PDF of the set.
2. Choose **Bates numbering** in the **Edit** panel tab, or in **All tools** ▸
   **Edit**.
3. To number more files in the same run, add them under **PDFs to number**,
   and drag them into order.
4. Pick a **Style**, or choose **Custom** and write your **Template**, for
   example `ACME-[BATES]`.
5. Set **Start at**, the **Position** and the look of the text. The open
   document's numbers show on its pages, and **Preview** lists the first and
   last number of each file.
6. Click **Add Bates numbers**.
7. The open document is numbered as one step that **Undo** {{key undo}} takes
   back. Each extra file opens numbered in a new tab, not saved yet.
8. Save each document with **Save** {{key save}} or **Save as…**
   {{key saveAs}}.

{{shot tool-bates-numbering | Bates numbering with a custom template, previewed in the page's footer.}}

## Options

{{options}}

## Limits

- Only the standard fonts (Helvetica, Times New Roman and Courier) are
  available, and they write only Western European letters. A template with
  other characters makes the tool stop with an error.
- **Start at** can't be 0: a start of 0 is treated as 1.
- The number is drawn on top of what's already on the page. If there's text in
  that spot, they overlap.
- Pages are numbered in the order they're in. Put them in order first with
  [](tool:organize-pdf).

## Tips

- Keep the original files. Number copies, so you can number again if the set
  changes.
- A prefix in the template, such as `SMITH-[BATES]`, tells people at once which
  case the page belongs to.
- To number a second batch later, set **Start at** to one more than the last
  number of the first batch.

## Related tools

- [](tool:page-numbers): simple page numbers.
- [](tool:header-footer): other text at the top and bottom of pages.
- [](tool:merge-pdf): combine the files into one first, if you'd rather have a single PDF.
- [](tool:add-stamps): mark pages as received or approved.
