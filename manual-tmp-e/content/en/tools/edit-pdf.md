---
title: "Annotate & draw"
summary: "Every markup tool in one place: highlight, draw, add shapes, text boxes, notes, stamps, links and redaction marks, with their style beside the document."
tools: [edit-pdf]
keywords: [annotate, draw, markup, pen, highlight, shapes, polyline, insert text, replace text, caret, proofreading marks, callout, stamp, redact, sketch]
---

Annotate & draw gathers every markup tool in the left panel, grouped by kind,
and puts its groups on the floating toolbar. It works right on the open
document: markups go in as you make them, and **Annotation style** opens on the
right so you can set their colour, line width or font.

It has everything the floating toolbar has, plus tools it doesn't:
**Polyline**, **Insert text** and **Replace text** (proofreading marks),
**Redact**, and the measuring tools.

## When to use it

- You're marking up a document heavily and want every tool in view.
- You're proofreading and want to show where text should be added or replaced.
- You need a tool the floating toolbar doesn't have, such as **Polyline**.
- You want to draw, comment and redact in one session.

## How to use it

1. Open the PDF.
2. Choose **Annotate & draw** in **All tools ▸ Edit**, or in the **Edit**
   panel tab.
3. Pick a tool in the left panel, or from a group's menu on the floating
   toolbar (**Markup**, **Draw**, **Text**, **Comment**).
4. Use it on the page, as you would from the floating toolbar (see
   [Markup tools](page:comments/markup)). The tool stays picked until you press
   {{kbd Esc}} or pick **Select**.
5. Select a markup to change it in **Annotation style** on the right.
6. Close the tool with the close button on the floating toolbar (or by picking
   another tool), and save the document with **Save** {{key save}}. Each
   markup is a step you can take back with **Undo** {{key undo}}.

### Proofreading marks

- **Insert text**: drag across the place where text is missing. A caret mark
  shows where it goes; add a comment saying what to insert.
- **Replace text**: drag across the words to replace. They're struck through
  with a caret; add a comment with the new words.

### Redaction marks

**Redact** marks text or areas to be removed, and opens the **Redactions**
panel. Nothing is removed until the marks are applied. If you save with marks
not yet applied, Paperwing asks to apply them first. For searching and
redacting, use [Redact a PDF](tool:redact).

## Options

The left panel lists the tools by group, then a few measuring settings:

| Option | Default | What it does |
| --- | --- | --- |
| **Pointer**: **Select**, **Hand** | **Select** | **Select** clicks markups to select them and selects text; **Hand** drags the page around. |
| **Markup**: **Highlight**, **Strikethrough**, **Underline**, **Squiggly** | | Mark text: drag across words. |
| **Draw**: **Freehand**, **Highlighter pen**, **Rectangle**, **Oval**, **Line**, **Arrow**, **Polygon**, **Polyline** | | Draw on the page. **Polyline** is lines joined end to end, finished with a double-click. |
| **Text**: **Add text**, **Callout** | | A text box, or a text box with a pointer line. |
| **Comment**: **Note**, **Stamp** | | A sticky note with a comment, or a picture of your own as a stamp. |
| **More**: **Insert text**, **Replace text**, **Link**, **Redact** | | Proofreading marks, a link (see [Links](page:comments/links)), and redaction marks. |
| **Measure**: **Calibrate**, **Set scale**, **Scale area**, **Distance**, **Perimeter**, **Area** | | Measure lengths and areas on drawings. See [Measure](tool:measure). |
| **Snap** | On | Measurements snap to lines in the drawing. |
| **Snap to paths**, **Snap to endpoints**, **Snap to midpoints**, **Snap to intersections** | On | What **Snap** snaps to. Shown when **Snap** is on. |
| **Magnifier** | On | A close-up beside the pointer while you measure. |

The floating toolbar keeps **Select**, **Hand** and the **Markup**, **Draw**,
**Text** and **Comment** groups; each group's button shows the tool you used
last, and its small arrow opens the group's menu. **More** and **Measure** are
in the left panel.

Scale, calibration and export of measurements are in
[Measure](tool:measure).

## Limits

- Saving a document you've used Annotate & draw on turns its text boxes (not
  callouts) into ordinary text on the page, with their fonts embedded, the way
  this tool has always saved. They look the same but can no longer be moved
  or edited as text boxes; use [Edit text & images](tool:edit-pdf-text) to
  change them. This happens to every text box in that tab, including ones made
  before you opened the tool, until you close the tab.
- Saving also removes text you redacted from the document's properties,
  bookmarks and attachments. For an encrypted file, Paperwing asks first,
  because it can't clean those.
- Markups sit on top of the page; to change the page's own text, use
  [Edit text & images](tool:edit-pdf-text).
- The **Stamp** tool takes picture files only; for text stamps use
  [Add stamps](tool:add-stamps).

## Tips

- For quick notes and highlights you don't need this tool at all: the
  floating toolbar and the one-key shortcuts ({{key toolHighlight}},
  {{key toolDraw}}, {{key toolText}}…) do the same.
- Open **Comments** on the right rail to see every markup listed by page.

## Related tools

- [Markup tools](page:comments/markup): the same tools from the floating toolbar, and their styles.
- [](tool:comment): notes and comments with the Comments panel.
- [](tool:redact): find and redact text, then apply the marks.
- [](tool:measure): distances and areas with a scale.
- [](tool:edit-pdf-text): change the page's own text and pictures.
