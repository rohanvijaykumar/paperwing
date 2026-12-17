---
title: "Page thumbnails"
summary: "Use the Page thumbnails panel to jump to a page, select pages, drag them into a new order, and turn, insert, extract or delete pages with a right-click."
keywords: [thumbnails, page thumbnails, navigation pane, pages panel, sidebar, reorder pages, drag pages, move page, rotate page, delete page, insert page, extract page, select pages, F4]
help: [thumbnails]
---

The **Page thumbnails** panel shows a small picture of every page beside the
document. Click one to go to that page. It's also the quickest way to change
pages while you read: drag a page to move it, or right-click it to turn,
insert, extract or delete pages.

## Open and close the panel

- Click {{icon thumbnails}} **Page thumbnails** on the right rail, or
- press {{key navPane}}.

Press {{key navPane}} or click the button again to close it. The panel shares
its place with **Bookmarks**: the two tabs at its top switch between them.

## Go to a page

Click a thumbnail and the document shows that page. The thumbnail of the page
you're on is marked, and the list follows as you scroll the document.

Under each thumbnail is the page's number, or its
[page label](glossary:page-label) (such as "iv") if the document has page
labels.

## Select pages

Selecting pages lets you change several at once, and tells the open tool which
pages to work on.

| To | Do this |
|---|---|
| Add a page to the selection, or take it out | {{kbd Ctrl}}+click its thumbnail. |
| Select a run of pages | Click the first (or {{kbd Ctrl}}+click it), then {{kbd Shift}}+click the last. |
| Clear the selection | Press {{kbd Esc}}, or click a thumbnail without a key held down. |

Selected thumbnails have a coloured outline and a bold number.

::: tip Selection and tools work together
When a tool with a **Pages** box is open (Delete pages, Split PDF, Rotate PDF
and many more), the pages you select fill that box, and pages you type in the
box are selected here. While such a tool is open, a plain click selects just
that page instead of clearing the selection.
:::

## Move pages

1. Point at the page you want to move. To move several, select them first.
2. Drag it up or down the panel. A line shows where it will go, and a label
   shows the page number or how many pages you're moving.
3. Let go. The pages move there.

Near the top or bottom of the panel, the list scrolls by itself. Press
{{kbd Esc}} while dragging to cancel.

## The right-click menu

Right-click a thumbnail for the actions on that page.

{{shot thumbnails-menu | Right-click a page thumbnail for its page actions.}}

| Item | What it does |
|---|---|
| **Rotate clockwise** | Turns the page a quarter turn to the right. |
| **Rotate counterclockwise** | Turns it a quarter turn to the left. |
| **Insert blank page after** | Adds an empty page after this one. |
| **Insert pages from a file…** | Asks for a PDF and puts all its pages after this one. |
| **Insert pages from scanner…** | Scans pages and puts them after this one. See [Insert scanned pages](page:scanning/insert-pages). |
| **Extract page** | Copies the page into a new, unsaved tab. Your document isn't changed. |
| **Move up** | Swaps the page with the one before it. Greyed out on the first page. |
| **Move down** | Swaps the page with the one after it. Greyed out on the last page. |
| **Delete page** | Deletes the page. Greyed out when it's the only page. |

### With several pages selected

Right-click one of the selected pages, and the menu acts on all of them:

| Item | What it does |
|---|---|
| **Rotate** *N* **pages clockwise**, **Rotate** *N* **pages counterclockwise** | Turns every selected page a quarter turn. |
| **Extract** *N* **pages** | Copies the selected pages, in order, into a new, unsaved tab. |
| **Delete** *N* **pages** | Deletes them. Greyed out if every page is selected: a PDF needs at least one page. |

Right-clicking a page that isn't selected acts on that page alone.

## Add pages by dropping files

Drag PDF files from your computer onto the thumbnails. A line shows where
their pages will go; let go and they're inserted there, in the order you
dropped them. (Dropped anywhere else, a PDF opens in its own tab.)

## Undo and saving

Every change you make here is one step: take it back with **Undo**
{{key undo}}, or right-click **Undo** to go back several steps. A message
after a delete or an insert also has an **Undo** button. The changes are in
the open document only until you save it with **Save** {{key save}}.

## Limits

- Pages of a password-protected PDF can't be changed here. Remove its
  password first with [](tool:unlock-pdf).
- **Insert pages from a file…** and dropping files take PDFs only. To add
  pictures as pages, use **Insert ▸ From a file…** in
  [Organize pages](tool:pdf-multi-tool).
- The panel has no cut, copy and paste, and no zoom. For those, and for
  sorting many pages, use [Organize pages](tool:pdf-multi-tool), which shares
  this panel's selection.

## Related tools

- [](tool:pdf-multi-tool): every page in a big grid, with cut, copy, paste and
  more.
- [](tool:rotate-pdf): turn many pages at once, or by any angle.
- [](tool:delete-pages): delete pages by typing their numbers.
- [](tool:extract-pages): save pages as separate files.
