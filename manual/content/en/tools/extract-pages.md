---
title: Extract pages
summary: Save chosen pages of a PDF as separate files, one PDF per page, packed in a ZIP file.
tools: [extract-pages]
keywords: [extract, pull out pages, save pages, separate pages, single pages, copy pages out, one pdf per page, burst]
options:
  pages: "The pages to save, such as `2, 4-6, 9`. You can also select them in Page thumbnails. You have to fill it in: **Extract pages** waits until you do."
  deleteAfter: "Takes the pages out of the open document once their file is saved. If you cancel saving, they stay. It's one step you can undo. Paperwing doesn't remember this choice."
---

Extract pages saves each page you choose as its own PDF file. With several
pages they come in one ZIP file; with one page you get that PDF. Paperwing
asks where to save it. Your document isn't changed, unless you choose **Delete
the pages afterwards**.

## When to use it

- You need pages 3, 7 and 12 as separate files to upload one by one.
- Someone asked for "just the signature page" as its own PDF.
- You're filing the pages of a scan into different folders.

## How to use it

1. Open the PDF.
2. Choose **Extract pages** in **All tools ▸ Organize & manage**, or search
   for "extract".
3. Type the pages in **Pages**, such as `2, 4-6`, or select them in
   [Page thumbnails](page:organizing/thumbnails).
4. Click **Extract pages**.
5. Choose where to save the file. Several pages are saved as one ZIP file
   (named after your document, such as report_extracted_pages.zip) holding
   report_page_2.pdf, report_page_4.pdf and so on. Open the ZIP in your file
   manager to get at the PDFs.

## Options

{{options}}

## Limits

- Each page becomes a separate file. To get several pages together in one
  PDF, use **Extract page** in [Page thumbnails](page:organizing/thumbnails)
  (select the pages first), or [Split PDF](tool:split-pdf) with **Output** set
  to **One PDF**.
- The new files are copies of the pages only: the document's bookmarks and
  properties (such as its title) aren't carried over.

## Tips

- For a page or two, right-click them in Page thumbnails and choose
  **Extract page**: they open in a new tab instead, ready to look at and save.
- Or drag them from Page thumbnails out of the window, onto a folder: they
  arrive there as a PDF. See
  [Drag pages to another document or a folder](page:organizing/thumbnails#drag-pages-to-another-document-or-a-folder).
- To save pages as pictures instead of PDFs, use the **Extract pages** task in
  [Organize pages](tool:pdf-multi-tool) with **Format** set to **Images**, or
  [PDF to JPG](tool:pdf-to-jpg).

## Related tools

- [](tool:split-pdf): cut a PDF into parts, several pages per file.
- [](tool:delete-pages): remove pages from the document instead.
- [](tool:pdf-multi-tool): extract pages to a new tab, as PDF or images.
