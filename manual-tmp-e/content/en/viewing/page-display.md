---
title: "Page display"
summary: "Show pages one at a time or in a long column, one or two side by side, open a second view below, and turn the view."
keywords: [page layout, single page, continuous, scrolling, two pages, side by side, facing pages, book, spread, cover page, split view, split screen, rotate view, turn view, rulers]
help: [page-display]
---

Page display sets how a document's pages are laid out on screen: one at a
time or in a long column, one or two side by side. It changes only what you
see. The file stays as it is.

## Choose a layout

1. Click {{icon pageDisplay}} **Page display** on the right rail, or choose
   **Menu ▸ Page display…**.
2. Choose a layout. The one in use is ticked.

{{shot page-display | The Page display menu, opened from the right rail.}}

| Layout | What you see |
|---|---|
| **Single page view** | One page at a time, with nothing of the others in view. The mouse wheel, the arrow keys, Page Up and Page Down, and Space turn the page. A page taller than the window scrolls first, then turns. |
| **Enable scrolling** | All the pages in one long column that you scroll through. This is how most documents open. |
| **Two-page view** | Two pages side by side, one pair at a time, as an open book. Turns a pair at a time, as **Single page view** does. |
| **Two-page scrolling** | Pairs of pages side by side, in one long column. |

You can also type “page display” in the
[command search](page:reference/command-search) and pick a layout there.

### The cover page

Books and magazines start with a cover on its own, then pairs of pages. Turn
on **Show cover page in two-page view** to do the same: the first page shows
alone (on the right, as a book's cover), then pages 2 and 3, 4 and 5, and so
on. It applies in **Two-page view** and **Two-page scrolling**.

## How documents open

A PDF can store the layout it should open in. Paperwing follows it, unless you
choose otherwise in **Menu ▸ Preferences…** ▸ **Page layout**:

- **Automatic** (the default): the layout the document asks for, or **Enable
  scrolling** if it doesn't ask.
- One of the four layouts: every new document opens that way.

With **Reopen documents where I left off** on, a document you've opened before
comes back in the layout you left it in, cover page included.

## Split view

Split view shows the same document a second time, below the first. Each part
scrolls and zooms on its own, so you can read one part while you work on
another: a contract's definitions while you read its clauses, or a table while
you write about it.

1. Open the {{icon pageDisplay}} **Page display** menu and choose **Split
   view**. (Or type “split” in the command search.)
2. The lower view opens with its own bar: the page it shows (such as “Page 3
   of 12”), {{icon zoomOut}} **Zoom out**, its zoom level, and {{icon zoomIn}}
   **Zoom in**.
3. Scroll the lower view to the part you want to keep in sight. Hold Ctrl (⌘
   on a Mac) and turn the mouse wheel over it to zoom it.
4. Work in the upper view as usual.
5. To close it, click {{icon close}} **Close split view**, or choose **Split
   view** in the menu again.

- Drag the line between the two views to give one more room. You can also
  click the line and press the up and down arrow keys. Paperwing remembers
  the size for next time.
- Click the lower view's zoom level to fit the page's width again.
- The lower view shows the document as it is now: your edits and comments
  appear in it a moment after you make them.
- The lower view is for reading. You can't select, comment or edit in it.
- Split view is for each document: turn it on for one, and the others stay as
  they were.

## Rotate the view

If a page is sideways on screen, turn the view:

- Click {{icon rotate}} **Rotate view** on the right rail to turn it a quarter
  turn clockwise.
- Press {{key rotateCw}} to turn it clockwise, or {{key rotateCcw}} to turn it
  counterclockwise.

This only turns what you see; the pages in the file aren't turned. To turn
pages for good, right-click a page in the page thumbnails and choose
**Rotate clockwise** or **Rotate counterclockwise**, or use
[Rotate PDF](tool:rotate-pdf). Then save.

## Rulers

**Rulers** in the same menu shows rulers along the top and side of the page,
in the units of the page's measuring scale. They help you see sizes on
drawings and plans. See [Measuring and scale](page:workflows/measure-scale).

## Limits

- The layout isn't saved in the file. Paperwing remembers it for you, but
  other PDF apps open the document in their own way.
- When a tool shows its own view of the pages, such as the page grid of
  [Organize pages](tool:pdf-multi-tool), the **Rotate view** and **Page
  display** buttons aren't on the rail.
- The lower part of split view can't be used to edit, comment or select text.

## Tips

- **Two-page view** with the cover page on is the best way to check a booklet
  or a magazine before printing.
- On a small screen, **Single page view** with **Fit page** zoom shows each
  page whole, as slides.
- For one page at a time on the whole screen, use
  [Full screen](page:viewing/read-mode#full-screen).
