---
title: Enhance scanned pages
summary: "Clean up a PDF that was scanned earlier: straighten crooked pages, whiten grey paper, remove specks and edge shadows, and sharpen text."
tools: [enhance-scan]
keywords: [enhance scan, clean up scan, improve scan, scan quality, whiten, grey background, straighten, deskew, despeckle, sharpen, edge shadow, blank pages, scanned PDF]
---

**Enhance scanned pages** gives a PDF that was scanned earlier the same
clean-up the [scan window](tool:scanner) gives new scans. It straightens
crooked pages, makes grey or yellowed paper white, removes specks and the
dark shadows along page edges, and sharpens text. It works on every page of
the open document.

## When to use it

- A scanned PDF looks grey, dirty or crooked.
- Pages photocopied or scanned from a book have dark edges.
- You want a scan to print cleanly, or to be read better by
  [OCR PDF](tool:ocr-pdf).
- A scan has blank pages in it that you want to drop.

## How to use it

1. Open the scanned PDF. (If no document is open, Paperwing asks you to pick
   one.)
2. Choose **Enhance scanned pages** in **All tools** (under
   **Optimize & repair**), or from [Scan & OCR](tool:scan-ocr).
3. Choose the clean-up. The defaults suit most scans.
4. Click **Enhance**. Paperwing cleans up each page; this can take a while
   for a long document.
5. The open document changes. Check it; **Undo** {{key undo}} takes it back.
   Save it with **Save** {{key save}}, or **Save as…** {{key saveAs}} to keep
   the original.

## Options

The window asks for these, each time:

| Option | Default | What it does |
|---|---|---|
| **Colour** | **Keep as it is** | **Keep as it is** keeps colour pages in colour; pages with no colour on them may become greyscale or black and white, which makes the file smaller. **Greyscale** or **Black and white** makes every page that. |
| **Deskew (straighten crooked pages)** | On | Turns crooked pages so their lines of text are level. |
| **Background removal** | **Medium** | Makes the paper white and even: **Off**, **Low**, **Medium** or **High**. See [Cleaning up scans](page:scanning/clean-up#background-removal). |
| **Despeckle (remove stray dots)** | On | Removes small specks of dust and noise. |
| **Text sharpening** | **Low** | Makes letters crisper: **Off**, **Low**, **Medium** or **High**. |
| **Remove edge shadows** | On | Whitens dark bands along the edges, such as a book's spine. |
| **Descreen (printed photos, magazines)** | Off | Smooths away the dot pattern of printed pictures. |
| **Remove blank pages** | Off | Removes pages with nothing on them. The first page always stays. |

What each setting does is explained in more detail in
[Cleaning up scans](page:scanning/clean-up).

## Limits

- *Every page becomes a picture.* Each page is drawn as an image, cleaned up
  and put back as that image. Real text on the page, and any text added by
  OCR before, becomes part of the picture: run [OCR PDF](tool:ocr-pdf)
  again afterwards to make it searchable. Paperwing says so when a page had
  text, with a **Recognize text** button. Use the tool on scanned PDFs, not
  on PDFs made on a computer.
- The page size, links, comments and form fields stay as they are (they
  aren't drawn into the picture), but the page is saved again as a
  JPEG picture (black and white pages in a lossless format), so very fine
  detail can soften.
- It doesn't crop to the paper or turn upside-down pages. Use
  [](tool:crop-pdf) and [](tool:rotate-pdf) for those.
- There's no preview: check the result, and use **Undo** if you don't like
  it.

## Tips

- Run it *before* [OCR PDF](tool:ocr-pdf): cleaner pages give better text.
- If the text looks too thin or broken after **Black and white**, undo and
  try **Greyscale**.
- For many scanned files, a [batch action](tool:pdf-workflow) with
  [](tool:deskew-pdf), OCR and compression can do them all at once.

## Related tools

- [Cleaning up scans](page:scanning/clean-up): the same settings while you scan.
- [](tool:deskew-pdf): only straighten pages.
- [](tool:ocr-pdf): make the cleaned-up pages searchable.
- [](tool:compress-pdf): make the file smaller afterwards.
