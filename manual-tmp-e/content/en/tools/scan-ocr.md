---
title: "Scan & OCR"
summary: "One place to start for scanned documents: scan paper and recognize its text, make a scanned PDF searchable, or clean up scanned pages."
tools: [scan-ocr]
keywords: [scan and OCR, OCR, text recognition, searchable PDF, scanned document, recognize text, make searchable, scan to searchable PDF, enhance scan]
---

**Scan & OCR** is the starting point for scanned documents. It opens a small
window with three choices, each of which opens the tool that does the job.

| Choice | What it does | Opens |
|---|---|---|
| **Select a file** | Make a PDF that’s already scanned searchable and copyable. | [OCR PDF](tool:ocr-pdf), on the open document. |
| **Scan a document** | Scan paper with your scanner and recognize its text. | [Scanner](tool:scanner), with **Recognize text (OCR)** already ticked. |
| **Enhance scanned pages** | Straighten, clean up and sharpen the pages of a scanned PDF. | [Enhance scanned pages](tool:enhance-scan). |

[OCR](glossary:ocr) (text recognition) turns the picture of a page into text
you can search, select and copy, without changing how the page looks. See
[How OCR works](page:scanning/index#how-ocr-works).

## When to use it

- You have a paper document and want a searchable PDF of it in one go.
- Someone sent you a scanned PDF and Find doesn't find anything in it.
- A scanned PDF looks grey, crooked or speckled and you want it cleaner.

## How to use it

1. Choose **Scan & OCR** in **All tools**.
2. Choose one of the three:
   - **Select a file**: open the scanned PDF first (or Paperwing asks you to
     pick one). [OCR PDF](tool:ocr-pdf) opens beside it. Choose the
     **Languages** of the text and click **Start OCR**. The text is added to
     the document; save it with **Save** {{key save}}.
   - **Scan a document**: the scan window opens. Choose the **Language**
     under **Output**, scan, then click **Scan is complete**. The searchable
     PDF opens in a new tab; save it with **Save as…** {{key saveAs}}.
   - **Enhance scanned pages**: choose the clean-up and click **Enhance**.
     The pages of the open document are cleaned up; **Undo** {{key undo}}
     takes it back.

## Options

**Scan & OCR** itself has no options: each choice opens a tool with its own.
See [OCR PDF's options](page:tools/ocr-pdf#options),
[Scanner's options](page:tools/scanner#options) and
[Enhance scanned pages' options](page:tools/enhance-scan#options).

## Limits

- Scanning needs a scanner Paperwing can reach: see
  [Connecting scanners](page:scanning/scanners).
- Text recognition is good with clear, printed text. Handwriting, very small
  or faint print, and unusual fonts are often misread.
- Languages other than English are downloaded the first time you use them,
  so the first time needs an internet connection.

## Tips

- If you're about to scan, choose **Scan a document**: the clean-up happens
  while you scan, so you don't need **Enhance scanned pages** afterwards.
- For a scanned PDF that's also crooked or grey, run **Enhance scanned
  pages** first, then **Select a file**: cleaner pages are read better.

## Related tools

- [](tool:ocr-pdf): make a PDF searchable.
- [](tool:scanner): scan paper into a PDF.
- [](tool:enhance-scan): clean up pages scanned earlier.
- [Batch actions](tool:pdf-workflow): straighten, recognize and compress many scanned files at once.
