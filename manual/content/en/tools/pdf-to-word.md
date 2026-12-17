---
title: PDF to Word
summary: Turn a PDF into an editable Word document (.docx), with its text, pictures and tables laid out as close to the original as possible.
tools: [pdf-to-word]
keywords: [pdf to docx, pdf to doc, edit in word, export to word, convert to word, editable document]
options:
  files: The open document is always converted. Add more PDFs here to convert them in the same run. One PDF gives one .docx file; several come packed in one ZIP file.
---

PDF to Word turns a PDF into a Word document (.docx) that you can edit in any
word processor. Paperwing rebuilds the paragraphs, fonts, pictures and tables
from the PDF's pages, and tries to keep them where they were.

This is also what **Export a PDF** opens the first time: see
[Export a PDF](page:converting/export) for the other formats.

## When to use it

- You need to change a document but only have the PDF.
- You want to reuse text and pictures from a PDF in a new document.
- Someone asks for a Word version of a PDF you made.

## How to use it

1. Open the PDF.
2. Choose **Export a PDF** in **All tools** (or **PDF to Word** in the
   **Convert** panel tab). Check that **Export to** says **Word (.docx)**.
3. To convert other PDFs at the same time, click **Add files** under
   **PDFs to convert**.
4. Click **Convert to Word**.
5. Paperwing asks where to save the .docx file. Choose a folder and a name.

{{shot tool-pdf-to-word | PDF to Word, with the Export to list at the top.}}

## Options

{{options}}

## Limits

- Scanned pages are pictures: in Word they stay pictures, with no text to
  edit. Run [OCR PDF](tool:ocr-pdf) first, then convert.
- Complex layouts (several columns, text over pictures, forms, unusual
  tables) are rebuilt as well as possible, but often need tidying.
- Fonts that aren't on the computer that opens the Word file are replaced by
  Word with similar ones.
- Form fields, comments and bookmarks don't carry over.
- A long PDF can take a while: the conversion works page by page.

## Tips

- Check the Word file before you send it on, especially tables and lists.
- If you only need the words, [](tool:pdf-to-text) or
  [](tool:pdf-to-markdown) is faster and gives cleaner text.
- If you only want to change a few words, edit the PDF itself with
  [Edit text & images](tool:edit-pdf-text): it keeps the layout exactly.

## Related tools

- [](tool:edit-pdf-text): edits the PDF directly, without converting.
- [](tool:pdf-to-text): just the text.
- [](tool:word-to-pdf): the opposite direction.
- [](tool:ocr-pdf): makes scanned pages into text first.
