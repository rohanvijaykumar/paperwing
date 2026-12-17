---
title: "Insert pages from scanner"
summary: "Scan pages straight into the PDF you have open, before or after any page, or at the start or end."
keywords: [insert scanned pages, add scanned page, scan into PDF, add page from scanner, scan and insert, append scan, missing page]
---

You can scan pages straight into a document you have open: a signed page
that goes back into a contract, a page that was missing, or a new last page.
The scan window is the same as for [Scanner](tool:scanner), with a choice of
where the pages go instead of **Output**'s usual choices.

## Insert scanned pages

1. Open the PDF.
2. Open **Page thumbnails** on the right, right-click the page the new pages
   should go next to, and choose **Insert pages from scanner…**. Or search for
   "Insert pages from scanner" with **Search tools & commands** {{key palette}}, which uses the page
   you're on.
3. The window is called **Insert pages from scanner**. Under **Output**,
   choose where the pages go:
   - **Location**: **After** or **Before**.
   - **Page**: **First**, **Last**, or a page (shown as "Page (of 12)"),
     with its **Page number**. It starts on the page you right-clicked.
4. Choose your scanner and settings, and scan as usual (see
   [Scanner](tool:scanner)). Check the pages under **Pages**.
5. Click **Scan is complete**. The pages go into the document at the place
   you chose.
6. The document isn't saved yet: save it with **Save** {{key save}}. To take
   the pages out again, use **Undo** {{key undo}}.

**Prompt to scan more pages**, **Recognize text (OCR)** and **Language** work
as they do when you make a new PDF. Options that only make sense for a new
file (PDF/A, metadata, compress afterwards) aren't shown.

## Other ways to add scanned pages

- To add pages at the *end* of a document, you can also open the scan window
  from **Create ▸ From scanner** and choose **Append to file** under
  **Output**. It works with a PDF that isn't open too.
- If the pages are already scanned into another PDF, use **Insert pages from
  a file…** in the same right-click menu, or [](tool:merge-pdf).

## Tips

- With several pages selected in **Page thumbnails**, the right-click menu
  doesn't offer **Insert pages from scanner…**: right-click a single page.
- A scanned page looks different from the rest of the document? Try the
  [clean-up settings](page:scanning/clean-up), such as
  **Background removal**, so its paper is as white as the other pages.

## Related pages

- [](tool:scanner): the scan window in full.
- [Page thumbnails](page:organizing/thumbnails): moving, turning and deleting pages.
- [](tool:ocr-pdf): make the whole document searchable afterwards.
