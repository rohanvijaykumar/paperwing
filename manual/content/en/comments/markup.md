---
title: Markup tools
summary: Highlight, underline and cross out text, draw freehand, add shapes, text boxes and stamps, and change their colour, line width and font.
keywords: [markup, highlight, underline, strikethrough, strike out, squiggly, draw, pen, freehand, ink, shapes, rectangle, oval, circle, arrow, line, polygon, text box, callout, stamp, colour, opacity, line width, font]
---

Markups are the things you draw or write on top of a page: highlights, lines
under or through words, freehand drawing, shapes, text boxes and stamps. They
don't change the page's own text, so you can move, restyle or delete them at
any time. Each one can also carry a [comment](tool:comment).

The quickest way to them is the
[floating toolbar](page:getting-started/window-tour#the-floating-toolbar) over
the page, or their one-key shortcuts. For every tool in one place, open
[Annotate & draw](tool:edit-pdf).

{{shot quickbar | The floating toolbar, with its tools.}}

## The tools and their keys

| Tool | Floating toolbar | Key |
| --- | --- | --- |
| Sticky note | **Add a comment** | {{key toolNote}} |
| Highlight | **Highlight text** | {{key toolHighlight}} |
| Underline, strikethrough, squiggly underline | **Highlight text** ▸ arrow | {{key toolMarkup}} (each press picks the next one) |
| Highlighter pen (draw a highlight by hand) | **Highlight text** ▸ arrow | |
| Freehand drawing | **Draw freehand** | {{key toolDraw}} |
| Rectangle, oval, line, arrow, polygon | **Draw freehand** ▸ arrow | {{key toolShapes}} (each press picks the next one) |
| Text box | **Add text** | {{key toolText}} |
| Text callout (a text box with a pointer) | **Add text** ▸ arrow | |
| Stamp (your own picture) | **Add a comment** ▸ arrow | {{key toolStamp}} |
| Link | **More tools** {{icon more}} ▸ **Add a link** | {{key toolLink}} |

A button with a small arrow holds several tools: click the arrow,
right-click the button, or press and hold it, then pick one. The tool you
pick stays on the button until you pick another.

A tool stays on after you use it, so you can make several markups in a row.
Press {{kbd Esc}}, press the tool's button again, or press {{key toolSelect}}
to go back to **Select**.

The one-key shortcuts work when **Single-key accelerators** is on in
[Preferences](page:reference/preferences) and you aren't typing in a box.

## Mark up text

1. Press {{key toolHighlight}} (or pick **Underline text**, **Strikethrough text** or **Squiggly underline** from the **Highlight text** button).
2. Drag across the words. They're marked as soon as you let go.
3. Do it again for more text, or press {{kbd Esc}} when you're done.

You can also select text first with **Select**, then pick a markup from the
small menu over the selection: highlight, strikethrough, underline or
squiggly, as well as **Add comment**, add a link and redact.

**Highlighter pen** is different: it draws a see-through stroke wherever you
drag, like a real highlighter, so you can mark pictures or scans that have no
text.

## Draw freehand

1. Press {{key toolDraw}}, or click **Draw freehand**.
2. Drag on the page to draw. Let go and drag again to add more strokes.
3. Press {{kbd Esc}} when you're done.

## Shapes

1. Press {{key toolShapes}} until the shape you want is on the **Draw freehand** button (rectangle, oval, line, arrow, then polygon), or pick it
   from the button's arrow.
2. Drag on the page:
   - **Rectangle** and **Oval**: drag from one corner to the other.
   - **Line** and **Arrow**: drag from the start to the end.
   - **Polygon**: click each corner, then double-click (or click the first
     corner again) to close the shape.
3. The shape is selected when you finish, so you can restyle it straight away.

[Annotate & draw](tool:edit-pdf) also has **Polyline**: lines joined end to
end that don't close into a shape.

{{shot markup-menu | The Draw freehand button's menu of shapes.}}

## Text boxes and callouts

1. Press {{key toolText}}, or click **Add text**.
2. Click on the page where the text should start, and type.
3. Press {{kbd Esc}} or click outside the box when you're done.

A **Text callout** is a text box with a line pointing at something: pick it
from the **Add text** button's arrow, and drag from the point the line should
touch.

To change the words later, double-click the text box.

::: note Text boxes and Annotate & draw
After you've used [Annotate & draw](tool:edit-pdf) on a document, saving it
turns its text boxes (not callouts) into ordinary text on the page, the way
that tool saves. They then can't be edited as text boxes any more; use
[Edit text & images](tool:edit-pdf-text) to change them.
:::

## Stamps

The **Stamp** tool {{key toolStamp}} places a picture of your own on the page:

1. Press {{key toolStamp}}, or pick **Stamp** from the **Add a comment**
   button's arrow.
2. Click on the page where the stamp should go.
3. Choose a picture file (such as a PNG or JPG of a signature or a logo).

For ready-made stamps such as "Approved", "Draft" or "Confidential", or to
make your own text stamps, use [Add stamps](tool:add-stamps).

## Colour, line width, font and more

Select a markup (click it with **Select**), then click **Annotation style** on
the right rail, or **Annotation style** in the small menu beside the markup.
The panel shows the settings that kind of markup has:

| Setting | Which markups | What it does |
| --- | --- | --- |
| **Stroke colour** | Highlights and other text markups, drawings, shapes, lines | The colour of the mark or the outline. Pick one of the colours shown. |
| **Fill colour** | Rectangles, ovals, polygons | The colour inside the shape, or none. |
| **Opacity** | Most markups | How see-through it is, from 0% (invisible) to 100% (solid). |
| **Stroke width** | Drawings, shapes, lines | How thick the line is, in pixels. |
| **Border style** | Shapes | A solid or a dashed outline. |
| **Line start**, **Line end** | Lines and arrows | What each end looks like: plain, an arrowhead, a circle, a square and more. |
| **Font**, **Font size**, **Font colour**, **Text alignment** | Text boxes and callouts | How the text looks. |
| **Background colour** | Text boxes | The colour behind the text. |
| **Blend mode** | Highlights | How the colour mixes with the page. **Multiply** keeps the text underneath dark. |
| **Rotation** | Drawings, shapes, stamps | Turns the markup. |

Changes apply to the markup selected straight away, and each is a step you can
undo. With nothing selected, the panel says **Select an annotation to see styles**.

## Move, resize and delete markups

- *Select*: click a markup with **Select** {{key toolSelect}}. Hold {{kbd Ctrl}}
  and click to select several.
- *Move*: drag it.
- *Resize*: drag one of the handles round it.
- *Delete*: press {{kbd Delete}} or {{kbd Backspace}}, or use the delete button
  in the small menu beside it, or **More tools** {{icon more}} ▸ **Delete selected**. Deleting a commented markup deletes its comment and replies too.
- *Copy and paste*: select a note, text box, line, shape, drawing or stamp
  and press {{kbd Ctrl+C}}, then {{kbd Ctrl+V}} to paste it onto the page shown,
  in this document or another one open in Paperwing.
- *Duplicate*: click **Duplicate** in the small menu beside it, or press
  {{kbd Ctrl+D}}, to put a copy just beside it.
- *Copy its text*: a highlight's menu has **Copy text**, which copies the words
  it marks. Highlights, underlines and strikeouts themselves can't be copied:
  {{kbd Ctrl+C}} copies their text.

Every change is a step in [Undo](page:editing/undo): {{key undo}} takes it
back. See also [Working with objects](page:editing/objects).

## Limits

- Markups sit on top of the page. To change the page's own text or pictures,
  use [Edit text & images](tool:edit-pdf-text).
- Text markups (highlight, underline, strikethrough, squiggly) need real text
  under them. On a scanned page, run [OCR PDF](tool:ocr-pdf) first, or use
  **Highlighter pen** or a rectangle instead.
- The **Stamp** tool takes picture files only. Text stamps are made with
  [Add stamps](tool:add-stamps).
- A PDF whose security doesn't allow comments can't be marked up.

## Related pages

- [Add comments](tool:comment): notes and comments on words.
- [Links](page:comments/links): links to web addresses and other pages.
- [Managing comments](page:comments/manage): the list of every comment and markup.
- [](tool:edit-pdf): every markup tool in the left panel.
- [](tool:flatten-pdf): make markups a fixed part of the page.
