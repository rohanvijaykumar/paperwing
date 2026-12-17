---
title: E-books and comics to PDF
summary: Turn EPUB, MOBI and FB2 e-books, and CBZ or CBR comic archives, into PDFs you can read, print and mark up anywhere.
tools: [epub-to-pdf, mobi-to-pdf, fb2-to-pdf, cbz-to-pdf]
keywords: [ebook, e-book, epub, mobi, kindle, fb2, fictionbook, comic, cbz, cbr, manga, book to pdf]
options:
  epub-to-pdf:
    files: The EPUB e-books to convert. Each one becomes its own PDF.
  mobi-to-pdf:
    files: The MOBI e-books to convert. Each one becomes its own PDF.
  fb2-to-pdf:
    files: The FictionBook (FB2) e-books to convert. Each one becomes its own PDF.
  cbz-to-pdf:
    files: The comic archives to convert (CBZ or CBR). Each archive becomes one PDF, its pictures as pages in file-name order.
---

These tools make PDFs from e-books and comics. An e-book (EPUB, MOBI or FB2)
is laid out on pages, with its text, pictures and styles. A comic archive (CBZ
or CBR) is a set of pictures packed in one file; each picture becomes a page.

## When to use it

- You want to print a chapter of an e-book, or read it on a device that only
  opens PDFs.
- You want to highlight and comment on a book or a report you received as an
  EPUB.
- You want a comic as one PDF, to read in any PDF app.

## How to use it

1. Choose the tool for your format in the **Convert** panel tab, under
   **Create PDF from**: [](tool:epub-to-pdf), [](tool:mobi-to-pdf),
   [](tool:fb2-to-pdf) or [](tool:cbz-to-pdf). It opens in a new tab.
2. Click **Add files** and choose your books or comics, or drag them onto the
   list.
3. Click **Convert to PDF**.
4. Each book opens as a PDF in its own tab. Check it, then save it with
   **Save as…** {{key saveAs}}.

## Options

These tools have one option each: the files to convert.

### EPUB to PDF

{{tool-card epub-to-pdf}}

{{options epub-to-pdf}}

### MOBI to PDF

{{tool-card mobi-to-pdf}}

{{options mobi-to-pdf}}

### FB2 to PDF

{{tool-card fb2-to-pdf}}

{{options fb2-to-pdf}}

### CBZ to PDF

{{tool-card cbz-to-pdf}}

Pages are put in the order of the pictures' file names, counting numbers the
way people do (page 2 before page 10). Each page takes the size of its
picture.

{{options cbz-to-pdf}}

## Limits

- E-books are laid out on small, book-sized pages with the book's own styles.
  You can't choose the page size, margins or text size.
- The book's chapter list and its links don't carry over into the PDF. Add
  bookmarks afterwards with [](tool:bookmark) or [](tool:table-of-contents)
  if you need them.
- E-books with copy protection (DRM), such as many bought from online stores,
  can't be read.
- Scripts, embedded video and sound in e-books aren't supported. Text and
  sound) aren't supported. Text and pictures convert; the rest is left out.
- CBR archives use the RAR format. If one doesn't convert, unpack it and use
  [](tool:image-to-pdf), or repack the pictures as a CBZ (a ZIP file).
- In comics, files that aren't pictures (such as a ComicInfo.xml) are left
  out.

## Tips

- For a smaller comic PDF, run [](tool:compress-pdf) on the result.
- To go the other way, and make a comic archive from a PDF, use
  [](tool:pdf-to-cbz).
- If the text of an e-book PDF is too small to read comfortably, zoom in, or
  use **Read mode** {{key readMode}}.

## Related tools

- [](tool:pdf-to-cbz): makes a comic archive from a PDF.
- [](tool:image-to-pdf): makes a PDF from loose pictures.
- [](tool:txt-to-pdf): makes a PDF from plain text.
- [](tool:compress-pdf): makes the PDF smaller.
