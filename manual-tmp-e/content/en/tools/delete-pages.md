---
title: "Delete pages"
summary: "Remove pages you don't want from a PDF by typing their numbers or selecting them in Page thumbnails."
tools: [delete-pages]
keywords: [delete, remove pages, drop pages, take out pages, discard pages, get rid of pages, cut pages]
options:
  pages: "The pages to remove, such as `2, 4-6`, or `9-` for page 9 to the end. Selecting pages in Page thumbnails fills it. The button says how many pages will go, such as “Delete 3 pages”. You can't remove every page."
---

Delete pages removes the pages you name from the open document. Take it back
with **Undo** {{key undo}} if you change your mind.

## When to use it

- A scan picked up a few pages you don't need.
- You're sending a document without its internal notes at the back.
- A PDF has a page twice.

## How to use it

1. Open the PDF.
2. Choose **Delete pages** in **All tools ▸ Organize & manage**, or search for
   "delete".
3. Type the pages in **Pages to delete**, such as `2, 4-6`, or select them in
   [Page thumbnails](page:organizing/thumbnails) with {{kbd Ctrl}}+click and
   {{kbd Shift}}+click.
4. Click the button. It says how many pages will go, such as
   "Delete 3 pages".
5. The pages are gone from the document. Save it with **Save** {{key save}},
   or keep the original with **Save as…** {{key saveAs}}.

::: tip One page? Right-click it
Right-click a page in Page thumbnails and choose **Delete page**, or select it
in [Organize pages](tool:pdf-multi-tool) and press {{kbd Delete}}.
:::

## Options

{{options}}

## Limits

- A PDF needs at least one page, so you can't delete them all.
- If a page number is past the last page, the button stays greyed out until
  you fix it.
- This tool builds the document again from the pages you keep. Bookmarks, the
  document's properties (such as its title) and fillable form fields may not
  survive. Deleting with Page thumbnails, [Organize pages](tool:pdf-multi-tool)
  or [Remove blank pages](tool:remove-blank-pages) keeps them (bookmarks to
  deleted pages stay, but go nowhere).
- Deleted pages are gone from the file once you save it. Keep a copy, or use
  **Save as…**, if you might need them again.

## Tips

- To keep only a few pages, it can be quicker to
  [extract](tool:extract-pages) or [split](tool:split-pdf) them into a new
  file.
- To find empty pages for you, use [Remove blank pages](tool:remove-blank-pages).

## Related tools

- [](tool:remove-blank-pages): finds blank pages and removes them.
- [](tool:extract-pages): save pages as separate files instead.
- [](tool:pdf-multi-tool): delete, move and copy pages in a grid.
- [Page thumbnails](page:organizing/thumbnails): delete a page with a right-click.
