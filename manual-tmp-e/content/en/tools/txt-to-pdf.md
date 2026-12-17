---
title: "Text to PDF"
summary: "Turn plain text files, or text you type or paste, into a neat PDF with the font and page size you choose."
tools: [txt-to-pdf]
keywords: [txt, plain text, notepad, text file, type text, paste text, notes to pdf]
options:
  source: Whether the PDF is made from text files (**Files**) or from text you type or paste into the panel (**Type text**).
  files:
    text: The text files to convert. Several files are joined, in the order of the list, into one PDF, with a blank line between them.
    when: Shown when **Source** is **Files**.
  text:
    text: The text to put in the PDF. Type it, or paste it from anywhere. Line breaks are kept.
    when: Shown when **Source** is **Type text**.
  font: The font for all the text. **Helvetica (sans-serif)** is plain and modern, **Courier (monospace)** gives every letter the same width, like a typewriter. **Tiro (serif)** and **Times (serif)** are classic book fonts, and look the same.
  size: The text size in points, from 6 to 72. 12 pt is a normal size for reading.
  color: Meant to set the colour of the text. At present the text always comes out black, whatever you choose here (see Limits).
  pageSize: The paper size of the pages. A4 is used in most of the world, Letter in North America. The list also has the other A, B and C (envelope) sizes, Legal, Tabloid and Ledger.
---

Text to PDF makes a PDF from plain text. Pick text files, or type or paste the
text straight into the panel. The text flows onto as many pages as it needs,
with margins of one inch (about 2.5 cm) all round. Text in a right-to-left
language (Arabic, Urdu, Persian, Hebrew…) is found automatically and set
from right to left.

## When to use it

- You have notes, a log file or a README you want to send or print as a PDF.
- You want to make a quick one-page PDF of some text, without a word
  processor.
- A form asks for a PDF and all you have is text.

## How to use it

1. Choose **Create ▸ From text** (or [](tool:txt-to-pdf) in the **Convert**
   panel tab). It opens in a new tab.
2. Under **Source**, choose **Files** and click **Add files**, or choose
   **Type text** and type or paste your text.
3. Choose the **Font**, **Size** and **Page size** you want.
4. Click **Create PDF**.
5. The PDF opens in a new tab. Check it, then save it with **Save as…**
   {{key saveAs}}.

{{shot tool-txt-to-pdf | Text to PDF with text typed into the panel.}}

## Options

The text settings apply to the whole document.

{{options}}

## Limits

- Plain text only: there's no bold, headings or lists. For formatted text,
  write it in Markdown and use [](tool:markdown-to-pdf).
- **Colour** has no effect at the moment: the text is always black.
- **Tiro (serif)** and **Times (serif)** give the same result.
- The margins (one inch) can't be changed.
- Only .txt files can be added. Other text files (such as .log or .csv) can
  be opened in a text editor and pasted in with **Type text**.
- Tabs and runs of spaces are squeezed into one space, so text lined up in
  columns with spaces doesn't stay lined up.

## Tips

- For code, a Markdown code block in [](tool:markdown-to-pdf) keeps the
  spacing and colours it.
- To turn a spreadsheet saved as CSV into a table, use
  [](tool:csv-to-pdf) instead.
- Add page numbers to a long result with [](tool:page-numbers).

## Related tools

- [](tool:markdown-to-pdf): formatted text with headings, lists, tables and code.
- [](tool:csv-to-pdf): tables from CSV files.
- [](tool:pdf-to-text): the opposite direction, the text of a PDF as a .txt file.
- [](tool:page-numbers): numbers the pages of the result.
