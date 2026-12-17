---
title: "Split PDF"
summary: "Cut a PDF into smaller PDFs, by page ranges, odd or even pages, every page, every few pages, or at its bookmarks."
tools: [split-pdf]
keywords: [split, cut, separate, break apart, divide file, chapters, one pdf per page, burst, every n pages, by bookmarks]
options:
  mode: "How to cut the document: **By page range** (the pages you name), **Even or odd pages**, **Every page** (one PDF per page), **By bookmarks** (a new PDF at each bookmark) or **Every N pages**. A line under it says what that choice makes."
  pages: "The pages and ranges to take, such as `1-5, 8, 11-13`. You can also select pages in Page thumbnails. You have to fill it in: **Split** waits until you do. Also `9-` or `9-end` (to the last page)."
  evenOdd: "Whether the new PDF gets the **Odd** pages (1, 3, 5…) or the **Even** pages (2, 4, 6…)."
  bookmarkLevel: "Which bookmarks start a new PDF. **All levels** uses every bookmark. **Top level only** uses the main ones (chapters). **Level 1**, **Level 2** and **Level 3** use only the bookmarks that many steps inside the top ones (Level 1: sections inside chapters)."
  n: "How many pages each PDF gets. If the pages don't divide evenly, a note says how many the last PDF will have."
  output: "**One PDF** puts all the pages you named into a single PDF. **One PDF per range** makes a PDF for each part between commas (`1-5, 8` makes two). **One PDF per page** makes a PDF for each page you named."
---

Split PDF makes new PDFs from parts of the open document. Choose how to cut
it, and the new files open in new, unsaved tabs. Your document isn't changed.

## When to use it

- A scan holds several letters one after another and each needs its own file.
- You need just pages 4 to 9 of a long report as a separate PDF.
- A book has bookmarks for its chapters and you want a file per chapter.
- A system only accepts files of a few pages, so you cut a document every 10
  pages.

## How to use it

1. Open the PDF.
2. Choose **Split PDF** in **All tools ▸ Organize & manage**, or search for
   "split".
3. Choose how to cut it in **Split**.
4. Fill in what that choice asks for, such as the **Pages** for
   **By page range**. Selecting pages in
   [Page thumbnails](page:organizing/thumbnails) fills **Pages** for you.
5. Click **Split**.
6. The new PDFs open in new tabs, named after their pages, such as
   pages-1-5.pdf. Check them and save each with **Save as…** {{key saveAs}}.

{{shot tool-split-pdf | Split PDF's options, set to split by page range.}}

::: note Many files at once
Paperwing opens up to 12 new PDFs as tabs. If a split makes more than that,
the rest are saved as files: Paperwing asks where to save each one. To cut a
long document into many files, the **Split** task in
[Organize pages](tool:pdf-multi-tool) is easier, as it saves them all in one
ZIP file.
:::

## Options

The options below **Split** change with the way you choose.

{{options}}

## Limits

- **By bookmarks** needs a PDF with bookmarks. If there are none at the level
  you chose, nothing is split and a message says so. The pages before the
  first bookmark become the first PDF.
- Splitting doesn't make the pages themselves smaller. To make the files
  smaller, use [Compress a PDF](tool:compress-pdf) on them.
- To split by file size, use the **Split** task in
  [Organize pages](tool:pdf-multi-tool) and choose **File size**.

## Tips

- To keep a few pages and drop the rest, it's often quicker to use
  [Delete pages](tool:delete-pages) and **Save as…** a new file.
- To pull out single pages as separate files saved straight to a folder, use
  [Extract pages](tool:extract-pages).
- Selected pages in Page thumbnails fill **Pages** as ranges, so
  {{kbd Shift}}+click is a quick way to name a long run of pages.

## Related tools

- [](tool:extract-pages): save chosen pages as separate files.
- [](tool:pdf-multi-tool): split by file size, and save many parts as one ZIP.
- [](tool:merge-pdf): join PDFs into one.
- [](tool:delete-pages): remove pages from the document itself.
