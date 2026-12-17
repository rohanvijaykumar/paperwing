---
title: "Move around a document"
summary: "Scroll, turn pages, jump to a page, and use page thumbnails, bookmarks and links to get where you want in a document."
keywords: [navigate, scroll, next page, previous page, go to page, page number, jump, thumbnails, bookmarks, outline, links, hand tool, pan, first page, last page]
---

There are many ways to move through a document: the mouse wheel, the keyboard,
the page box on the right rail, the page thumbnails, the document's bookmarks
and its links. Use whichever suits you.

## Scroll

- Turn the mouse wheel, or swipe with two fingers on a trackpad.
- Drag the scroll bar at the right of the pages.
- Press Page Up, Page Down or Space (Shift+Space goes back), or the up and
  down arrow keys.

How far a scroll goes depends on the page layout. In **Enable scrolling**
(the usual layout) the pages run in one long column. In **Single page view**
the wheel and the keys turn one page at a time. See
[Page display](page:viewing/page-display).

## Turn pages

| To go to | Press | Or |
|---|---|---|
| The next page | {{key nextPage}} | {{icon chevronDown}} **Next page** on the right rail |
| The previous page | {{key prevPage}} | {{icon chevronUp}} **Previous page** on the right rail |
| The first page | {{key firstPage}} | |
| The last page | {{key lastPage}} | |

The keys don't turn pages while you're typing in a field, a form field or a
text box: there they move the cursor as usual.

## Go to a page {#go-to-page}

1. Click the page box near the bottom of the right rail, or press
   {{key goToPage}}. The number in it is selected.
2. Type the page number. The number under the box is how many pages the
   document has.
3. Press Enter. Paperwing jumps to that page.

Pages are counted from 1, the first page of the file, even if the document
prints other numbers on its pages (such as i, ii, iii for an introduction).

## The right rail

The strip of buttons on the right of the document is the right rail. From the
top:

- {{icon panelClose}} **Hide panel** closes the panel that's open beside the
  document. With no panel open it's **Show panel**, which opens the last one
  again (the page thumbnails, the first time).
- {{icon comments}} **Comments**: every comment in the document. See
  [Comments and markup](page:comments/index).
- {{icon bookmark}} **Bookmarks**: the document's own table of contents.
- {{icon thumbnails}} **Page thumbnails**: a small picture of every page.
- {{icon style}} **Annotation style**: the colour, line and text settings of
  the selected comment or drawing.
- {{icon search}} **Find text**: search the document. See
  [Find text](page:viewing/find).
- {{icon form}} **Form fields**, when the document has a form. See
  [Fill a form](tool:form-filler).
- Buttons for some tools' own panels, while those tools are open.

Press a panel's button again to close it.

At the bottom:

- The page box and the number of pages (see [Go to a page](#go-to-page)).
- {{icon chevronUp}} **Previous page** and {{icon chevronDown}} **Next page**.
- {{icon rotate}} **Rotate view**: turns the pages a quarter turn, on screen
  only. See [Rotate the view](page:viewing/page-display#rotate-the-view).
- {{icon pageDisplay}} **Page display**: page layouts, split view and rulers.
- {{icon zoomIn}} **Zoom in**, the zoom level, and {{icon zoomOut}}
  **Zoom out**. Click the zoom level for more choices. See
  [Zoom](page:viewing/zoom).

{{shot right-rail | The right rail: panels at the top, the page and zoom at the bottom.}}

When a tool shows its own view of the pages, such as the page grid of
[Organize pages](tool:pdf-multi-tool), the buttons that would open panels
behind it go, and the page buttons move through the tool's view instead
(**Previous pages**, **Next pages**).

## Page thumbnails

The **Page thumbnails** panel shows a small picture of every page. Open it
with {{icon thumbnails}} on the right rail, or press {{key navPane}} (press it
again to close it).

- Click a page to go to it. The page you're on is marked.
- Ctrl-click (⌘-click on a Mac) pages to select several, or Shift-click to
  select a run of pages.
- Drag a page, or the selected pages, to move them. A line shows where they'll
  go.
- Right-click a page for more: rotate, insert pages, extract, move or delete.

::: note These change the document
Unlike the rest of this page, moving, rotating, inserting or deleting pages in
the thumbnails changes the document. Each change is a step you can undo with
**Undo** {{key undo}}, and you save it as usual. See
[Page thumbnails](page:organizing/thumbnails) for everything you can do there.
:::

## Bookmarks

Many PDFs have bookmarks: a table of contents that goes to each chapter or
section. Open them with {{icon bookmark}} **Bookmarks** on the right rail.

- Click a bookmark to go to its place in the document.
- Click the arrow beside a bookmark to show or hide the bookmarks inside it.

If the button shows an empty panel, the document has no bookmarks. To add or
change bookmarks, use [Edit bookmarks](tool:bookmark). While it's open, its
own panel takes the place of **Bookmarks** on the rail.

## Links

A link in a document doesn't open straight away. When you click it, Paperwing
first shows where it goes, so a link can't take you somewhere you didn't
expect:

- A web link shows its address, with the website's name in bold. Click
  {{icon externalLink}} **Open link** to open it in your web browser, or
  {{icon copy}} **Copy link** to copy the address.
- An email link shows the address, with **Send email** (it starts an email
  in your email app) and **Copy address**.
- A phone link shows the number, with **Call** (or **Send text**) and
  **Copy number**.
- A link to another page of the same document goes there at once.

Press Enter to open the link that's shown, or Esc to close it. For a link you
added yourself, there's also {{icon trash}} **Remove link**.

::: privacy Some links are never followed
Links that would open a file on your computer, another PDF, or an address of
another kind say **Not opened**. Paperwing doesn't follow them; you can still
copy them.
:::

## The hand tool

With the hand, you drag the pages around instead of selecting text. It's handy
on a zoomed-in page.

1. Press {{key toolHand}}, or click the arrow on the first button of the
   floating toolbar and choose **Hand**.
2. Drag the page in any direction.
3. Press {{key toolSelect}} (or choose **Select**) to go back to selecting.

## Tips

- Paperwing remembers where you were in each document. With **Reopen
  documents where I left off** on in [Preferences](page:reference/preferences),
  a document opens again at the page and zoom you left it at.
- To read one part of a document while you work on another, open
  [Split view](page:viewing/page-display#split-view).
- There's no Back button after following a link to another page. Note the page
  number in the page box first, if you want to come back to it.
- To move between open documents, press {{key nextTab}} and {{key prevTab}}.
  See [Tabs](page:getting-started/tabs).
