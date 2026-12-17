---
title: "Scanning and OCR"
summary: "Scan paper into a PDF, make scanned pages searchable with text recognition, and clean up pages that were scanned before."
keywords: [scan, scanner, scanning, paper, OCR, text recognition, searchable, scanned PDF, digitize, clean up scans, straighten]
---

Paperwing scans paper straight into a PDF, with a flatbed scanner or a
document feeder, and cleans the pages up as they come in. It can also
recognize the text in scanned pages, so you can search it, select it and copy
it, and it can tidy up pages that were scanned some time ago.

Everything happens on your computer: your pages aren't sent anywhere.

## What you can do

- *Scan to PDF:* [Scanner](tool:scanner) scans one page or a whole stack,
  both sides included, into a new PDF. You can review the pages, turn them,
  move them or scan one again before the PDF is made.
- *Add scanned pages to a PDF:* [Insert pages from scanner](page:scanning/insert-pages)
  puts newly scanned pages into the document you have open.
- *Make a scan searchable:* [OCR PDF](tool:ocr-pdf) finds the words in a
  scanned PDF. [Scan & OCR](tool:scan-ocr) is the quickest way in: scan and
  recognize in one go, or pick a file that's already scanned.
- *Clean up:* [the clean-up options](page:scanning/clean-up) straighten
  pages, whiten the paper and remove specks while you scan.
  [Enhance scanned pages](tool:enhance-scan) does the same for a PDF that
  was scanned earlier, and [Deskew PDF](tool:deskew-pdf) only straightens.

## How OCR works

A scanned page is a picture. You can read it, but your computer only sees
dots, so Find can't search it and you can't copy a sentence out of it.
[OCR](glossary:ocr) (text recognition) reads the picture, works out each word
and where it sits, and lays the words over the page as an invisible
[text layer](glossary:text-layer). The page looks exactly as before, but now
its text can be found, selected, copied and read aloud.

{{diagram ocr-flow | OCR adds an invisible text layer over the picture of each page.}}

## Before you start

- Paperwing works with most scanners without installing anything else:
  scanners that work with Windows, with the Mac's Image Capture or with SANE
  on Linux, and network scanners that need no driver at all. See
  [Connecting scanners](page:scanning/scanners).

## In this chapter

{{chapter-pages}}
