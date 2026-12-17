---
title: "Duplicate & organize"
summary: "Put a PDF's pages in a new order by typing it, such as 3, 1, 2, and copy, move or delete pages in the page grid."
tools: [organize-pdf]
keywords: [page order, reorder, rearrange, type page order, duplicate pages, copy page, repeat page, sort pages, move pages]
---

Duplicate & organize is [Organize pages](tool:pdf-multi-tool) opened at its
**Page order** task. You type the order you want the pages in, such as
`3, 1, 2`, and the document is rearranged in one go. The page grid and all of
Organize pages' tasks are there too, so you can also drag pages, duplicate
them and delete them.

Changes go straight into the open document; take one back with **Undo**
{{key undo}}.

## When to use it

- You know the order you want by page number, such as moving the summary on
  page 9 to the front: `9, 1, 2, 3, 4, 5, 6, 7, 8`.
- A document has many pages and dragging them one by one would take long.
- You want a page twice, such as a cover sheet repeated before each section:
  select it and choose **Duplicate**, then drag the copy into place.

## How to use it

1. Open the PDF.
2. Choose **Duplicate & organize** in **All tools ▸ Organize & manage**, or
   search for "duplicate".
3. In **Page order**, type every page number once, in the order you want,
   separated by commas. Use today's numbers, as shown under the pages in the
   grid.
4. Press {{kbd Enter}} or click **Apply order**. The pages move into that
   order.
5. To copy a page, select it in the grid and click **Duplicate** on the bar
   above the grid (or press {{kbd Ctrl+D}}). The copy goes right after it;
   drag it to where you want it.
6. Save the document with **Save** {{key save}}, or **Save as…**
   {{key saveAs}} to keep the original as it was.

{{shot tool-organize-pdf | Duplicate & organize: type the new order, or work in the page grid.}}

Click {{icon arrowLeft}} **Back to tasks** to see Organize pages' other tasks:
extract, split, page size, page labels, alternate merge and reverse. They're
described on the [Organize pages](tool:pdf-multi-tool) page, along with
everything you can do in the grid.

## Options

| Option | Default | What it does |
|---|---|---|
| **Page order** | Empty | The new order: every current page number once, separated by commas, such as `3, 1, 4, 2`. **Apply order** stays greyed out until you type something. |

If the order isn't right, a message under the box says why, for example:

- "Page 7 is past the end (6 pages)": there's no such page.
- "Page 2 is in the list twice": each page may appear once. To have a page
  twice, duplicate it first, then include both numbers.
- "There are 6 pages; you entered 5": every page has to be in the list. To
  leave a page out, delete it in the grid instead.

## Limits

- Page order can't leave pages out or repeat them: use **Delete** and
  **Duplicate** in the grid for that.
- Ranges such as `1-3` aren't accepted in Page order: list each page.
- The numbers are the pages' places in the file, not their
  [page labels](glossary:page-label). In a document numbered i, ii, iii, 1,
  2…, the page labelled "1" may be page 4 here.
- Page labels stay with the places, not the pages: after a reorder, the first
  page is still labelled as the first page was.
- Pages of a password-protected PDF can't be changed here. Remove its
  password first with [](tool:unlock-pdf).

## Tips

- A copy made with **Duplicate** keeps its links, comments and form fields;
  form fields on the copy are filled in together with the original's, as they
  are the same field.
- To reverse the whole document, don't type the order backwards: click
  **Back to tasks**, then **Reverse page order**.

## Related tools

- [](tool:pdf-multi-tool): the same page grid and tasks, opened at the task list.
- [Page thumbnails](page:organizing/thumbnails): drag pages without opening a tool.
- [](tool:reverse-pages): last page first, in one click.
- [](tool:alternate-merge): take pages from several files in turns.
