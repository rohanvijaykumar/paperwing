---
title: PDF to text, Markdown and JSON
summary: Save the text of a PDF as plain text or Markdown, its full structure as JSON, or its content ready for AI tools.
tools: [pdf-to-text, pdf-to-markdown, pdf-to-json, prepare-pdf-for-ai]
keywords: [txt, extract text, copy all text, markdown, md, json, ai, llm, rag, llamaindex, chatbot, text only]
options:
  pdf-to-text:
    files: The open document is always converted. Add more PDFs to convert them in the same run. One PDF gives one .txt file; several come packed in a ZIP file.
  pdf-to-markdown:
    files: The open document is always converted. Add more PDFs to convert them in the same run. One PDF gives one .md file; several come packed in a ZIP file.
    images: Puts the PDF's pictures inside the Markdown file itself (as base64 text), so the file shows them on its own. The file gets much bigger. When off, pictures are left out.
  pdf-to-json:
    files: The PDFs to convert, the open document first. Each one gives a .json file; several come packed in a ZIP file.
  prepare-pdf-for-ai:
    files: The open document is always prepared. Add more PDFs to prepare them in the same run. Each one gives a .json file; several come packed in a ZIP file.
---

These tools save what's inside a PDF in a form other programs can use:

- **PDF to text** saves all the text as a plain .txt file.
- **PDF to Markdown** saves the text with its headings, lists, bold and
  tables, as Markdown (.md).
- **PDF to JSON** saves the PDF's complete inner structure (every object,
  page and setting) as JSON. It's for developers, and
  [JSON to PDF](tool:json-to-pdf) can turn it back into a PDF.
- **Prepare PDF for AI** saves the text of each page, as Markdown, with the
  document's details, in the JSON layout that AI tools built with LlamaIndex
  read.

## When to use it

- You want all the words of a PDF to paste, translate or search somewhere
  else.
- You're moving a document into a wiki, a notes app or a website that uses
  Markdown.
- You're giving documents to an AI assistant or building a search over them.
- You're a developer who wants to inspect or change a PDF's structure with a
  script.

## How to use it

1. Open the PDF.
2. Choose the tool in the **Convert** panel tab, under **Export PDF to** (or
   pick **Text (.txt)**, **Markdown (.md)**, **JSON** or
   **For AI tools (LlamaIndex JSON)** in **Export to**).
3. To include other PDFs, click **Add files** in the panel's file list.
4. Click the button (**Extract text**, **Convert to Markdown**,
   **Convert to JSON** or **Extract for AI**).
5. Paperwing asks where to save the file. Choose a folder and a name.

## Options

The options of each tool are in its section.

### PDF to text

{{tool-card pdf-to-text}}

Pages follow each other in order. The text keeps its line breaks, but not its
layout: columns are read one after another, and pictures are left out.

{{options pdf-to-text}}

### PDF to Markdown

{{tool-card pdf-to-markdown}}

Headings are recognized from the size of the text, and tables are rebuilt as
Markdown tables. Pages are separated by a line (`---`).

{{options pdf-to-markdown}}

### PDF to JSON

{{tool-card pdf-to-json}}

The JSON describes the PDF exactly as it's stored, including the drawing
instructions of each page. It isn't a list of the text: for that, use PDF to
text or Prepare PDF for AI.

{{options pdf-to-json}}

### Prepare PDF for AI

{{tool-card prepare-pdf-for-ai}}

Each page becomes one entry, with its text as Markdown, its page number and
the document's details (title, author, number of pages…).

{{options prepare-pdf-for-ai}}

## Limits

- These tools read the text stored in the PDF. Scanned pages have none, so
  they come out empty. Run [OCR PDF](tool:ocr-pdf) first.
- Some PDFs store text in a way that can't be turned back into letters (odd
  fonts, text drawn as shapes): it comes out as gibberish or not at all.
- Complex layouts (columns, sidebars, text over pictures) may come out in an
  unexpected order.
- PDF to JSON files are large, and only useful to programs.

## Tips

- To copy just part of the text, select it in the document and copy it
  ({{kbd Ctrl+C}}): no export needed.
- For the text with its layout, as an editable document, use
  [](tool:pdf-to-word).
- Before giving a PDF to an AI tool, remove pages it doesn't need with
  [](tool:delete-pages) or [](tool:extract-pages).

## Related tools

- [](tool:pdf-to-word): an editable Word document.
- [](tool:pdf-to-excel): only the tables.
- [](tool:ocr-pdf): turns scanned pages into text first.
- [](tool:json-to-pdf): turns PDF to JSON's files back into PDFs.
