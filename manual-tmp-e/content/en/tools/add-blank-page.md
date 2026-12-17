---
title: "Add blank page"
summary: "Insert one or more empty pages anywhere in a PDF, such as before the first page or between two sections."
tools: [add-blank-page]
keywords: [blank page, empty page, insert page, add page, new page, white page, separator page, notes page]
options:
  after: "Where the new pages go: after this page number. `0` puts them before page 1; the last page's number puts them at the end. The new pages are the same size as page 1."
  count: How many blank pages to add there. The button changes to say how many, such as “Add 3 blank pages”.
---

Add blank page inserts empty pages into the open document, at the place you
choose. Take it back with **Undo** {{key undo}}.

## When to use it

- A document will be printed double-sided and the next chapter has to start
  on a right-hand page.
- You want empty pages at the end for handwritten notes.
- A section needs a gap where a page will be added later.

## How to use it

1. Open the PDF.
2. Choose **Add blank page** in **All tools ▸ Organize & manage**, or search
   for "blank".
3. In **Insert after page**, type the page the new pages should follow:
   `0` for the very start, or the last page's number for the end.
4. Set **Number of pages**.
5. Click the button. The blank pages appear in the document.
6. Save the document with **Save** {{key save}}.

::: tip Quicker for one page
Right-click a page in [Page thumbnails](page:organizing/thumbnails) and choose
**Insert blank page after**. In [Organize pages](tool:pdf-multi-tool), use
**Insert ▸ Blank page**.
:::

## Options

{{options}}

## Limits

- Blank pages always take page 1's size and shape. To give them another size,
  change them afterwards with [Fix page size](tool:fix-page-size) or the
  **Page size** task in [Organize pages](tool:pdf-multi-tool).
- This tool builds the document again with the new pages in it. Bookmarks, the
  document's properties (such as its title) and fillable form fields may not
  survive. **Insert blank page after** in Page thumbnails or Organize pages
  keeps them.
- Page labels carry on: a blank page takes the numbering of the page before
  it, and the pages after keep theirs.

## Tips

- An inserted blank page made with Page thumbnails takes the size of the page
  before it, which helps in documents with mixed page sizes.
- To remove blank pages later, use [Remove blank pages](tool:remove-blank-pages).

## Related tools

- [](tool:remove-blank-pages): finds and removes empty pages.
- [](tool:pdf-multi-tool): insert blank pages, files or pictures anywhere.
- [](tool:delete-pages): remove pages.
