---
title: "Rotate pages"
summary: "Turn pages that are sideways or upside down, a quarter or half turn at a time, or straighten them by any angle."
tools: [rotate-pdf, rotate-custom]
keywords: [rotate, turn, turn pages, sideways, upside down, landscape, portrait, flip page, straighten, angle, degrees, tilt]
options:
  rotate-pdf:
    pages: "The pages to turn, such as `1, 3-5`. Leave it blank to turn every page. Selecting pages in Page thumbnails fills it."
    direction: "How far to turn: **90° left** (a quarter turn anticlockwise), **90° right** (a quarter turn clockwise) or **180°** (upside down)."
  rotate-custom:
    pages: "The pages to turn, such as `2, 6`. Leave it blank to turn every page. Selecting pages in Page thumbnails fills it."
    angle: "How many degrees to turn, from −360 to 360, in steps as small as 0.1. Positive numbers turn clockwise, negative numbers anticlockwise."
---

Two tools turn pages. **Rotate PDF** turns pages a quarter or half turn, for
pages scanned sideways or upside down. **Rotate by custom degrees** turns
pages by any angle, such as 1.5° to straighten a slightly crooked scan. Both
change the open document; take it back with **Undo** {{key undo}}.

## When to use it

- A landscape table was scanned sideways and you have to tilt your head to
  read it.
- Every other page of a scan is upside down.
- A page was scanned a little crooked and you want it straight.
- You want a page permanently turned, so it's the right way up in any app,
  not just on your screen.

## How to use it

1. Open the PDF.
2. Choose **Rotate PDF** (or **Rotate by custom degrees**) in
   **All tools ▸ Organize & manage**, or search for "rotate".
3. Type the pages to turn in **Pages**, or select them in
   [Page thumbnails](page:organizing/thumbnails). Leave it blank for every
   page.
4. Choose the turn: **90° left**, **90° right** or **180°** for Rotate PDF,
   or type an **Angle** for Rotate by custom degrees.
5. Click **Rotate**. The pages turn in the document.
6. Save the document with **Save** {{key save}}.

::: tip For a page or two, right-click
To turn just one page, or a few you've selected, right-click it in
[Page thumbnails](page:organizing/thumbnails) and choose **Rotate clockwise**
or **Rotate counterclockwise**. In [Organize pages](tool:pdf-multi-tool),
select pages and press {{kbd R}}.
:::

::: note Turning the view isn't the same
**Rotate view clockwise** {{key rotateCw}} and **Rotate view counterclockwise**
{{key rotateCcw}} only turn the pages on your screen, for reading. The file
isn't changed. These tools change the file.
:::

## Options

Each tool has a page range and how far to turn. See
[Rotate PDF](#rotate-pdf) and [Rotate by custom degrees](#rotate-custom) below.

### Rotate PDF

{{tool-card rotate-pdf}}

{{options rotate-pdf}}

### Rotate by custom degrees

{{tool-card rotate-custom}}

{{options rotate-custom}}

An angle that isn't a quarter turn (90°, 180°, 270°) makes each page bigger:
the turned page is drawn on a new page large enough to hold it, so the
corners aren't cut off.

## Limits

- Both tools build the document again from its pages. Bookmarks, the
  document's properties (such as its title and author) and fillable form
  fields may not survive. To turn pages without that, use **Rotate clockwise**
  or **Rotate counterclockwise** in
  [Page thumbnails](page:organizing/thumbnails) or
  [Organize pages](tool:pdf-multi-tool).
- With an angle that isn't a quarter turn, the page's content becomes a
  drawing on a new page: its links, comments and form fields aren't kept,
  though text can still be searched and copied.
- Rotate by custom degrees turns all the chosen pages by the same angle. Run
  it again for pages that need a different angle.
- A crooked scan can also be straightened automatically: see
  [Deskew](tool:deskew-pdf).

## Tips

- Not sure which way? Try **90° right**; if it's wrong, press **Undo** and
  try **90° left**.
- To straighten a scan, try small angles such as `1` or `-1.5`, and zoom in to
  check that lines of text are level.
- To turn every even page, type the even page numbers, or select them in Page
  thumbnails with {{kbd Ctrl}}+click.

## Related tools

- [Page thumbnails](page:organizing/thumbnails): turn a page with a right-click.
- [](tool:pdf-multi-tool): turn pages in the page grid.
- [](tool:deskew-pdf): straighten crooked scans automatically.
- [](tool:fix-page-size): make every page the same size and orientation.
