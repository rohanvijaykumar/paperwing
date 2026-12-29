---
title: Organize pages
summary: See every page of a PDF in a big grid, and drag, turn, copy, insert, extract and delete pages until the document is in the shape you want.
tools: [pdf-multi-tool]
keywords: [organize, reorder pages, move pages, rearrange, sort pages, page grid, rotate pages, insert pages, duplicate pages, copy pages, paste pages, delete pages, extract pages, multi tool, page manager]
---

Organize pages shows the open document's pages as a grid over the document
area. You select pages, then drag them to a new place, turn them, copy them,
insert pages before or after them, or delete them. The left panel holds the
bigger jobs: extract or split pages, change the page size, set page labels,
merge another PDF's pages in between, type a new order, or reverse the
whole document.

Every change goes straight into the open document as one step you can take
back with **Undo** {{key undo}}. There's no Apply button: when the pages look
right, save the document.

## When to use it

- A scan came out in the wrong order and you want to put it right by eye.
- You're putting a report together and need to move a few pages, add a
  blank page between sections and drop the pages you don't need.
- You want to add a page from another PDF, or a photo or screenshot, at an
  exact place.
- One page is upside down or sideways.
- You want to copy pages from one document and paste them into another.

## How to use it

1. Open the PDF.
2. Choose **Organize pages** in **All tools**. The pages appear in a grid, and
   the left panel shows the **Tasks**.
3. Click a page to select it. {{kbd Shift}}+click selects every page between,
   {{kbd Ctrl}}+click adds or removes one page. Click empty space to clear the
   selection.
4. Drag the selected pages to where they should go. The other pages make room
   to show where they'll land.
5. Use the bar above the grid, or right-click a page, to turn, duplicate,
   insert or delete pages.
6. Double-click a page (or press {{kbd Enter}}) to see it full size. Switch
   **View** back to **Page grid** to carry on.
7. When you're done, save the document with **Save** {{key save}}, or keep the
   original as it is and use **Save as…** {{key saveAs}}.

{{shot organize-grid | The page grid. The bar above it turns, duplicates, deletes and inserts the selected pages; each page has its own ⋯ menu.}}

### Start without a document

Opened with no document, Organize pages asks for **Files to organize**. Click
**Choose files** (or drop files on the box) and pick PDFs or images. Several
files are combined into one new document, in the order you chose them, and
the grid opens on it.

### Select pages

| To | Do this |
|---|---|
| Select one page | Click it. Click it again to deselect it. |
| Select a run of pages | Click the first, then {{kbd Shift}}+click the last. |
| Add or remove one page | {{kbd Ctrl}}+click it. |
| Select every page | {{kbd Ctrl+A}} |
| Clear the selection | Click empty space in the grid, or press {{kbd Esc}}. |

The selection is shared with [Page thumbnails](page:organizing/thumbnails):
pages selected in one are selected in the other, and fill the **Pages** box of
the task that's open.

When nothing is selected, the bar's buttons and keys act on the page that has
the keyboard focus (the one with the outline).

### Move pages

- Drag a page with the mouse. If it's one of several selected pages, all of
  them move together, and a label shows how many.
- On a touch screen, press and hold a page, then drag.
- Near the top or bottom edge, the grid scrolls by itself.
- Hold **Ctrl** (**Option** on a Mac) as you let go to copy the pages there
  instead. A line shows where.
- Press {{kbd Esc}} while dragging to cancel.
- Drag them onto another document's tab, or out of the window to a folder or
  an email: see
  [Drag pages to another document or a folder](page:organizing/thumbnails#drag-pages-to-another-document-or-a-folder).
- Or right-click a page and choose **Move up** or **Move down** to move it one
  place.

### The bar above the grid

The bar shows how many pages there are, or how many are selected, and these
buttons:

| Button | What it does |
|---|---|
| {{icon rotateCcw}} **Rotate counterclockwise** | Turns the selected pages a quarter turn to the left. |
| {{icon rotate}} **Rotate clockwise** | Turns them a quarter turn to the right. |
| {{icon duplicate}} **Duplicate** | Puts a copy of the selected pages right after the last of them. |
| {{icon trash}} **Delete** | Deletes the selected pages. A PDF needs at least one page, so you can't delete them all. |
| {{icon filePlus}} **Insert** | **Blank page** adds an empty page after the last page you clicked (or at the end). **From a file…** adds the pages of PDFs or images you choose at the end. **From clipboard** adds a PDF or picture you've copied in another app, such as a screenshot. |

### The page menu

Right-click a page, or click its {{icon more}} button, for everything you can
do with it (or with all the selected pages, if it's one of them):

| Item | What it does |
|---|---|
| **Rotate counterclockwise**, **Rotate clockwise** | Turns the pages a quarter turn. |
| **Insert blank page after** | Adds an empty page after this one. |
| **Insert pages from a file after…** | Adds the pages of PDFs or images you choose after this page. Pictures become pages. |
| **Replace with a page from a file…** | Swaps this page for the first page of a PDF you choose. |
| **Extract page** | Copies the page (or the selected pages) into a new, unsaved tab. |
| **Extract as images…** | Opens the **Extract pages** task set to **Images**, with these pages chosen. |
| **Cut**, **Copy** | Takes the pages out (Cut) or copies them, to paste somewhere else. |
| **Paste after** | Pastes the pages you cut or copied after this page. You can paste into another document too: open Organize pages in its tab, or right-click in its [Page thumbnails](page:organizing/thumbnails). |
| **Duplicate** | Puts a copy of the pages after the last of them. |
| **Move up**, **Move down** | Moves the page one place. |
| **Delete page** | Deletes the page (or the selected pages). |

The insert, replace, move and blank-page items work on one page at a time,
so they're greyed out while several pages are selected. On a touch screen the
menu is shorter: use the bar above the grid to turn and insert pages.

### Add pages by dropping files

Drop PDFs or pictures from your computer onto the grid. A line shows where
their pages will go. Pictures become pages.

### Keyboard

Click in the grid first, then:

| Keys | What they do |
|---|---|
| Arrow keys | Move to the next page (left, right) or row (up, down), selecting it. |
| {{kbd Shift}}+arrow keys | Select a run of pages. |
| {{kbd Ctrl}}+arrow keys, then {{kbd Ctrl+Space}} | Move without selecting, then add or remove the page. |
| {{kbd Home}}, {{kbd End}} | First or last page of the row. {{kbd Ctrl+Home}} and {{kbd Ctrl+End}}: first or last page. |
| {{kbd Space}} | Picks up the selected pages. Arrow keys choose where they go, {{kbd Space}} drops them, {{kbd Esc}} puts them back. |
| {{kbd R}}, {{kbd Shift+R}} | Rotate clockwise, counterclockwise. |
| {{kbd Ctrl+X}}, {{kbd Ctrl+C}}, {{kbd Ctrl+V}} | Cut, copy, paste (after the last page you clicked). |
| {{kbd Ctrl+D}} | Duplicate. (Outside the grid, {{key properties}} opens **Document properties**.) |
| {{kbd Delete}} or {{kbd Backspace}} | Delete the pages. |
| {{kbd Enter}} | Show the page in the document. |
| {{kbd Shift+F10}} or the menu key | Open the page menu. |
| {{kbd Esc}} | Clear the selection. |

### Zoom the grid

Make the pages bigger or smaller with the zoom controls you use for the
document: **Zoom in** and **Zoom out** on the right rail, {{key zoomIn}} and
{{key zoomOut}}, **Zoom to…** {{key zoomTo}}, or {{kbd Ctrl}}+mouse wheel (pinch
on a touchpad). Large sizes are handy for reading pages while you sort them.
Paperwing remembers the size for next time. The rail's page buttons scroll
the grid a row at a time.

Under each page you see its number (or its page label, such as "iv", if the
document has [page labels](glossary:page-label)) and its size.

### Pages of different sizes

If some pages are a different size from most, a note at the top of the
panel offers to make them match: click **Resize** to change them to the most
common size, or **Dismiss** to leave them. Their content is scaled to fit and
centred.

## Options

The left panel shows **View** and the **Tasks**. Click a task to open its
options, and {{icon arrowLeft}} **Back to tasks** to return. Each task changes
the open document as one Undo step, except **Extract pages** and **Split**,
which make new files.

| Option | Default | What it does |
|---|---|---|
| **View** | **Page grid** | **Page grid** shows the pages as a grid. **Document** shows the document as usual, at the page you were at, while the tool stays open. |

### Extract pages

Copies pages out of the document, as a PDF or as pictures. Your document
isn't changed, unless you choose **Delete the pages afterwards**.

| Option | Default | What it does |
|---|---|---|
| **Format** | **PDF** | **PDF** keeps the pages as PDF pages. **Images** saves each page as a PNG picture (at twice the page's size on screen, about 144 DPI). |
| **Pages** | All pages | The pages to extract, such as `1-3, 5`. Or select them in the grid. Blank means every page. |
| **Output** | **One PDF** | **One PDF** opens the pages in a new, unsaved tab. **One PDF per page** saves a ZIP file with a PDF for each page. Not used for **Images**: one page saves a PNG, several save a ZIP of PNGs. |
| **Delete the pages afterwards** | Off | Takes the pages out of this document once they're open in the new tab, or saved. If you cancel saving, they stay. It's one step you can undo. Greyed out when every page is chosen: a PDF needs at least one. |

The button reads **Extract**, and a line under the options says what you'll
get.

### Split

Cuts the document into several PDFs. One file opens in a new tab; several are
saved together in a ZIP file (Paperwing asks where).

| Option | Default | What it does |
|---|---|---|
| **Split by** | **Page ranges** | How to cut: **Page ranges** (the parts you type), **Odd and even pages** (two files), **Every page** (one file per page), **Bookmarks** (a file for each bookmark), **Every N pages**, or **File size** (files no bigger than a size). |
| **Page ranges** | Every page | The parts, separated by commas, such as `1-3, 4-8, 9-12`. Selecting pages in the grid fills it. Shown for **Page ranges**. |
| **Output** | **One PDF per range** | **One PDF per range** makes a file for each part. **All in one PDF** puts all the parts into a single file. Shown for **Page ranges**. |
| **Pages per file** | 5 | How many pages each file gets. The last file gets what's left. Shown for **Every N pages**. |
| **Bookmark depth** | **Top level** | Which bookmarks start a new file: only the top ones, or those up to **2 levels** or **3 levels** deep, or **All levels**. Shown for **Bookmarks**. |
| **Include pages before the first bookmark** | On | Keeps the pages before the first bookmark (a cover, say) as a file of their own. Off leaves them out. Shown for **Bookmarks**. |
| **Maximum size** | 5 MB | The largest each file may be, in **KB** or **MB**. If one page alone is bigger, nothing is split. Shown for **File size**. |

Paperwing remembers these settings, except the page ranges.

### Page size

Changes the size of pages, such as making every page A4. Each page's content
is scaled to fit the new size and centred, and its comments move with it.
While this task is open, the chosen pages show at their new size in the grid.

| Option | Default | What it does |
|---|---|---|
| **Current size** | (shown) | The size of the page you're looking at in the document. |
| **Paper size** | The current page's size | A standard size: Letter, Legal, Tabloid, Executive, A0 to A6, B4 or B5. **Custom** appears when you type your own size. |
| **Width**, **Height**, **Unit** | The current page's size, in mm | The size, in mm, in, cm, pt or picas. Paperwing remembers the unit. |
| **Orientation** | As the size | **Portrait** (tall) or **Landscape** (wide). Swaps the width and height. |
| **Pages** | All pages | The pages to resize. Or select them in the grid. |
| **Which pages** | **All** | Of those pages, resize **All**, only the **Odd** ones or only the **Even** ones. |

The button says how many pages it will change, such as "Apply to 12 pages".

### Page labels

Sets the page numbers a PDF app shows for pages, such as i, ii, iii for the
pages before chapter 1. See [Add page labels](tool:add-page-labels) for what
page labels are.

| Option | Default | What it does |
|---|---|---|
| **Style** | 1, 2, 3 | How the pages are numbered: 1, 2, 3; i, ii, iii; I, II, III; a, b, c; A, B, C; or **None** (the prefix alone, or no label). |
| **Prefix** | Empty | Text before each number, such as `A-` for A-1, A-2. |
| **Start at** | 1 | The number of the first page. A line under it shows how the first pages will be labelled. Hidden for **None**. |
| **Pages** | All pages | The pages to label, from the first to the last one chosen. Other pages keep their labels. |
| **Sample** | (shown) | The first few labels, as they'll be. |

### Alternate merge

Puts the pages of another PDF between the pages of this one: one page after
(or before) each page here. Useful for adding the backs of pages scanned
separately.

| Option | Default | What it does |
|---|---|---|
| **PDF to merge in** | None chosen | Click **Choose PDF** to pick the other file. |
| **Insert its pages** | **After each page** | **After each page** gives this page 1, its page 1, this page 2, its page 2… **Before each page** puts its pages first. Pages left over go at the end. |

The button reads **Merge**. A file with a password has to be unlocked first
with [](tool:unlock-pdf).

### Page order

Type the new order of all the pages, such as `3, 1, 2`. See
[Duplicate & organize](tool:organize-pdf).

| Option | Default | What it does |
|---|---|---|
| **Page order** | Empty | Every current page number once, separated by commas. A message under the box says what's wrong, such as a page that's missing or in the list twice. Press {{kbd Enter}} or click **Apply order**. |

### Reverse page order

Click it to put the last page first, and so on. It has no options.

## Limits

- A PDF needs at least one page: you can't delete or cut every page.
- **Insert pages from a file after…** and **Insert** take PDFs and pictures
  (JPG, PNG, HEIC, TIFF, WebP, SVG and other common formats). Other files are
  skipped with a message.
- **Replace with a page from a file…** uses only the first page of the PDF
  you choose.
- Pages of a password-protected PDF can't be changed here. Remove its
  password first with [](tool:unlock-pdf).
- Pages you cut or copy stay available to paste until you close Paperwing;
  they aren't put on your computer's clipboard for other apps.
- Very long documents take a moment to draw: pages appear as you scroll to
  them.

## Tips

- Every step is in the **Undo** button's list: right-click **Undo** to go
  back several steps at once.
- To copy pages between documents, drag them onto the other document's tab. Or
  select them, press {{kbd Ctrl+C}}, open Organize pages in the other tab and
  press {{kbd Ctrl+V}}.
- Zoom the grid in until you can read the pages when the order depends on
  what's on them.
- For a quick change while you read, you don't need this tool: right-click a
  page in [Page thumbnails](page:organizing/thumbnails).

## Related tools

- [Page thumbnails](page:organizing/thumbnails): move, turn and delete pages
  without leaving the document.
- [](tool:organize-pdf): the same grid, opened at the typed page order.
- [](tool:merge-pdf): join whole files into one.
- [](tool:split-pdf): more ways to split, with the options in their own panel.
- [](tool:remove-blank-pages): find and remove empty pages for you.
