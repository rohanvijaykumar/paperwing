---
title: "Deskew PDF"
summary: "Straighten pages that were scanned at an angle, so their lines of text are level."
tools: [deskew-pdf]
keywords: [deskew, straighten, crooked scan, tilted pages, skewed, rotate slightly, align scan, level pages]
options:
  files: Add more PDFs to straighten them in the same run. The open document is always straightened first; each extra file opens in its own new tab.
  threshold: How crooked a page has to be before it's straightened. Pages tilted less than this are left alone. **0.1° (very sensitive)** straightens even the slightest tilt; **2.0° (less sensitive)** only fixes pages that are clearly crooked.
  dpi: How sharp the straightened pages are. Straightened pages are saved as pictures at this resolution, so it decides both the look and the file size. **150 DPI** is fine on screen; choose **300 DPI** for printing or small print.
---

**Deskew PDF** straightens pages that went through the scanner at a slight
angle. It finds the lines on each page, works out how far they slope, and
turns the page by exactly that much so they're level. Pages that are already
straight are left alone.

## When to use it

- A scanned document has pages that sit slightly crooked.
- You're about to run [OCR PDF](tool:ocr-pdf): straight lines of text are
  read better.
- Pages from a document feeder came out tilted by different amounts.

## How to use it

1. Open the scanned PDF.
2. Choose **Deskew PDF** in **All tools** (under **Optimize & repair**), or
   search for "deskew".
3. Leave **Sensitivity** and **Quality** as they are, or change them.
4. Click **Deskew**.
5. The open document changes. The panel shows how far each page was turned.
   Check the pages; **Undo** {{key undo}} takes it back. Save with
   **Save** {{key save}}.

## Options

{{options}}

## Limits

- *Straightened pages become pictures.* Text on them can't be selected or
  searched afterwards, even if it could before. Run [OCR PDF](tool:ocr-pdf)
  afterwards to make them searchable again.
- It works on scans of text. Pages with no clear lines, such as photos, may
  not be straightened.
- It only fixes slight tilts. Pages that are sideways or upside down need
  [](tool:rotate-pdf).

## Tips

- For scans you haven't made yet, the scan window straightens pages as they
  arrive: **Deskew (straighten crooked pages)** is on by default in
  [Cleaning up scans](page:scanning/clean-up).
- [Enhance scanned pages](tool:enhance-scan) straightens and cleans up in one
  go.
- Straighten first, then OCR, then compress: the built-in batch action
  [Optimize scanned documents](page:workflows/built-in-actions#optimize-scanned-documents)
  does all three.

## Related tools

- [](tool:enhance-scan): straighten and clean up scanned pages.
- [](tool:rotate-pdf): turn pages by 90° or 180°.
- [](tool:rotate-custom): turn pages by any angle you choose.
- [](tool:ocr-pdf): make the straightened pages searchable.
