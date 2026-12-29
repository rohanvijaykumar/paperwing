---
title: Page thumbnails
summary: Use the Page thumbnails panel to jump to a page, select pages, drag them into a new order, into another PDF or to a folder, and turn, copy, insert, extract or delete pages with a right-click.
keywords: [thumbnails, page thumbnails, navigation pane, pages panel, sidebar, reorder pages, drag pages, move page, rotate page, delete page, insert page, extract page, select pages, copy pages, cut pages, paste pages, drag pages to desktop, drag pages to a folder, drag pages between documents, F4]
help: [thumbnails]
---

The **Page thumbnails** panel shows a small picture of every page beside the
document. Click one to go to that page. It's also the quickest way to change
pages while you read: drag a page to move it (or to take it to another PDF or
a folder), or right-click it to turn, copy, insert, extract or delete pages.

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

To copy the pages instead, hold **Ctrl** (**Option** on a Mac) as you let go. The
label then says **Copy**.

## Drag pages to another document or a folder

Drag pages out of the panel (or out of the grid in
[Organize pages](tool:pdf-multi-tool)) to take them somewhere else:

| Drop them on | What happens |
|---|---|
| Another open document | Hold them over its tab for a moment. It comes to the front with its thumbnails open: drop the pages where the line shows. They're **copied**. Hold {{kbd Shift}} as you let go to **move** them instead. |
| Another document's tab, straight away | They're added at that document's end. |
| The empty part of the row of tabs | They open as a new, unsaved document. |
| The desktop, a folder, an email or another app | Drag them out of the Paperwing window. They arrive as one PDF, named after the document, such as "Report (page 3).pdf" or "Report (4 pages).pdf". |

Your document isn't changed, unless you move pages out of it with
{{kbd Shift}}. The message after a drop has an **Undo** button; for moved pages
it puts both documents back.

::: tip When Paperwing fills the screen
To reach a folder, make the Paperwing window smaller first. Or keep hold of the
pages and press Alt+Tab (Command+Tab on a Mac) to bring the folder's
window to the front. On Windows you can also hold them over the folder's button
in the taskbar until its window opens.
:::

Comments, links, layers and form fields go with their page. If the other
document has a field with the same name but another answer, each page keeps its
own.

If pages have redaction marks that aren't applied yet, Paperwing asks about
them before the pages leave the window: the text under the marks would go with
them. A very large document can take a moment to get ready. If you let go too
soon, a message asks you to drag the pages out again.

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
| **Cut**, **Copy** | Takes the page out (Cut) or copies it, to paste somewhere else. |
| **Paste after** | Pastes the pages you cut or copied after this page, in this document or another. It shares what you copied with [Organize pages](tool:pdf-multi-tool). |
| **Move up** | Swaps the page with the one before it. Greyed out on the first page. |
| **Move down** | Swaps the page with the one after it. Greyed out on the last page. |
| **Delete page** | Deletes the page. Greyed out when it's the only page. |

### With several pages selected

Right-click one of the selected pages, and the menu acts on all of them:

| Item | What it does |
|---|---|
| **Rotate** *N* **pages clockwise**, **Rotate** *N* **pages counterclockwise** | Turns every selected page a quarter turn. |
| **Extract** *N* **pages** | Copies the selected pages, in order, into a new, unsaved tab. |
| **Cut** *N* **pages**, **Copy** *N* **pages** | Takes them out, or copies them, to paste somewhere else. |
| **Paste after** | Pastes the pages you cut or copied after the last selected page. |
| **Delete** *N* **pages** | Deletes them. Greyed out if every page is selected: a PDF needs at least one page. |

Right-clicking a page that isn't selected acts on that page alone.

## Add pages by dropping files

Drag PDFs or pictures from your computer onto the thumbnails. A line shows
where their pages will go; let go and they're inserted there, in the order you
dropped them. Pictures become pages. (Dropped anywhere else, a PDF opens in its
own tab.)

## Undo and saving

Every change you make here is one step: take it back with **Undo**
{{key undo}}, or right-click **Undo** to go back several steps. A message
after a delete or an insert also has an **Undo** button. The changes are in
the open document only until you save it with **Save** {{key save}}.

## Limits

- Pages of a password-protected PDF can't be changed here. Remove its
  password first with [](tool:unlock-pdf).
- **Insert pages from a file…** takes a PDF. To add pictures as pages, drop
  them on the thumbnails.
- A PDF needs at least one page: when you move every page to another document
  with {{kbd Shift}}, they're copied and stay here too.
- The panel has no zoom. For that, and for sorting many pages, use
  [Organize pages](tool:pdf-multi-tool), which shares this panel's selection.

## Related tools

- [](tool:pdf-multi-tool): every page in a big grid, with zoom, keyboard
  shortcuts and more.
- [](tool:rotate-pdf): turn many pages at once, or by any angle.
- [](tool:delete-pages): delete pages by typing their numbers.
- [](tool:extract-pages): save pages as separate files.
