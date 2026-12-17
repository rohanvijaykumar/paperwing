---
title: "Table of contents"
summary: "Add a contents page at the front of a PDF, made from its bookmarks, with each entry linking to its page."
tools: [table-of-contents]
keywords: [table of contents, toc, contents page, index page, chapter list, from bookmarks]
options:
  title: The heading at the top of the contents page. Empty uses "Table of Contents".
  size: How big the entries are.
  font: The typeface of the contents page, from the standard fonts in regular, bold, italic and bold italic.
  addBookmark: Adds a bookmark for the new contents page, so it's listed in the **Bookmarks** panel too.
---

Table of contents writes a contents page from the document's bookmarks and
puts it at the front. Each entry shows a bookmark's name and its page number,
indented to match how the bookmarks are nested, and you can click an entry to
go to that page.

## When to use it

- A report or manual will be printed and needs a contents page.
- You've combined several files and want a list of what's inside at the start.
- The bookmarks are already right and you want readers who don't use the
  **Bookmarks** panel to see them too.

## How to use it

1. Open the PDF. It must have bookmarks: check the **Bookmarks** panel, and add
   or tidy them with [](tool:bookmark) first.
2. Choose **Table of contents** in the **Edit** panel tab, or in **All tools** ▸
   **Edit**.
3. Type a **Title**, and choose the **Font size** and **Font**.
4. Click **Add table of contents**.
5. The contents page (or pages, for a long list) is added at the front of the
   document as one step that **Undo** {{key undo}} takes back. Save the
   document with **Save** {{key save}}.

{{shot tool-table-of-contents | Table of contents and its options.}}

## Options

{{options}}

## Limits

- The document needs bookmarks. Without any, the tool says "This document has
  no bookmarks. Add some in Bookmarks first." and the button stays off.
- The contents page always goes at the front, before the first page. Move it
  afterwards with [](tool:organize-pdf) if you want it after a cover.
- Adding the contents page moves every page on by one or more. If you add
  page numbers to the pages, do it after adding the contents page, so they
  match.
- Only the standard fonts can be used, so bookmark names in scripts other than
  Western European letters may not show correctly.
- The layout (margins and spacing) is fixed.

## Tips

- Get the bookmarks right first: their names, order and nesting become the
  contents.
- Run [](tool:page-numbers) after adding the contents page, so the numbers on
  the pages match the ones in the contents.
- Choose a size of 11 or 12 pt for a long list, so it fits on fewer pages.

## Related tools

- [](tool:bookmark): add and arrange the bookmarks the contents are made from.
- [](tool:page-numbers): number the pages.
- [](tool:organize-pdf): move the contents page after a cover page.
- [](tool:merge-pdf): combine files first.
