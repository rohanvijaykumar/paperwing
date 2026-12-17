---
title: "Remove blank pages"
summary: "Find the empty pages in a PDF, such as the blank backs of a scan, check them, and remove them in one go."
tools: [remove-blank-pages]
keywords: [blank pages, empty pages, remove blank, delete empty pages, white pages, scan backs, clean up scan]
options:
  sensitivity: "How empty a page has to be to count as blank. At the default 80%, a page counts as blank when almost nothing on it (about 1% or less) is darker than near-white. Higher finds only pages that are fully blank. Lower also finds pages with a little on them, such as a page number or scanner specks."
---

Remove blank pages looks at every page and finds the ones that are empty or
nearly empty. It marks them on the pages so you can check them, and you can
keep any of them with a click before removing the rest. The open document
changes; take it back with **Undo** {{key undo}}. Bookmarks and the rest of
the document are kept.

## When to use it

- You scanned single-sided sheets with a two-sided scanner, and every other
  page is blank.
- A document exported from another program has empty pages between sections.
- You collated a duplex scan and the backs of some sheets are empty.

## How to use it

1. Open the PDF.
2. Choose **Remove blank pages** in **All tools ▸ Edit**, or search for
   "blank".
3. Click **Find blank pages**. Paperwing checks every page and says how many
   it found, or "No blank pages found."
4. The blank pages are marked on the pages with **Will be removed**, and
   listed in **Pages to remove**. They're also selected in
   [Page thumbnails](page:organizing/thumbnails).
5. To keep one of them, click it on the page: it changes to **Kept**. Click it
   again to remove it after all. Or edit **Pages to remove** directly.
6. Click **Remove pages** (it says how many, such as "Remove 3 pages").
7. Save the document with **Save** {{key save}}.

## Options

{{options}}

After a search, these appear under **Sensitivity**:

| Option | Default | What it does |
|---|---|---|
| **Find blank pages** | | Checks every page of the document as it is now. Changing **Sensitivity** afterwards clears the result: search again. |
| **Pages to remove** | The pages found | The pages that will be removed, such as `2, 5-6`. Clicking a marked page adds or takes it out; you can also type pages, or select them in Page thumbnails. Under the box it says how many pages the document has. |

## Limits

- It looks at what's drawn, not at the file: a page with only a white
  rectangle, or text in white, counts as blank. Check the marked pages before
  you remove them.
- Very faint content (light pencil, a pale watermark) can count as blank at
  high sensitivity. Lower it if pages you want are found.
- Scans with a grey or speckled background may not count as blank. Lower the
  sensitivity, or clean the scan first with
  [Enhance scanned pages](page:scanning/clean-up).
- A document needs at least one page, so you can't remove every page.
- Checking takes a moment for long documents: the button shows the progress.

## Tips

- Turn the sensitivity down a step at a time and search again until the pages
  you expect are found.
- To remove pages you choose yourself, [Delete pages](tool:delete-pages) is
  quicker.

## Related tools

- [](tool:delete-pages): remove the pages you name.
- [](tool:duplex-collate): put a two-sided scan in order first.
- [](tool:add-blank-page): the opposite, add empty pages.
