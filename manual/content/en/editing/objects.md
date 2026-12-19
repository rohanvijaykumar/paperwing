---
title: Working with objects
summary: Select, move, resize, arrange, align, copy, duplicate and delete the things on a page, in Edit text & images, with markups and with form fields.
keywords: [select, move, resize, drag, arrange, bring to front, send to back, align, distribute, copy, paste, duplicate, delete, nudge, arrow keys, multiple selection, objects]
---

The things on a page that you can pick up and move are called *objects* here:
paragraphs and pictures in the page itself, markups such as highlights,
drawings, text boxes and stamps, and form fields. How you handle them depends
on the tool you're in, but the gestures are much the same everywhere.

## What you can do where

| | [Edit text & images](tool:edit-pdf-text) | Markups ([Annotate & draw](tool:edit-pdf), [Add stamps](tool:add-stamps)) | Form fields ([Prepare a form](tool:form-creator)) |
| --- | --- | --- | --- |
| Select one | Click it | Click it with **Select** {{key toolSelect}} | Click it |
| Select several | {{kbd Shift}}+click, or drag a box on an empty spot | {{kbd Ctrl}}+click | {{kbd Shift}}+click, or {{kbd Ctrl+A}} for the page's fields |
| Move | Drag, or the arrow keys | Drag | Drag, or the arrow keys |
| Resize | Drag a handle | Drag a handle | Drag a handle, or **Match size** |
| Rotate | Round handle, or **Rotate left** / **Rotate right** | — | — |
| Arrange in front or behind | **Bring to front** / **Send to back** (pictures and shapes) | — | — |
| Align and distribute | The menu above the selection | — | **Align**, **Centre** and **Distribute** in the **Form fields** panel |
| Copy and paste | {{kbd Ctrl+C}}, {{kbd Ctrl+X}}, {{kbd Ctrl+V}}, into another document too | {{kbd Ctrl+C}}, {{kbd Ctrl+V}}, into another document too | {{kbd Ctrl+C}}, {{kbd Ctrl+X}}, {{kbd Ctrl+V}} |
| Duplicate | **Duplicate** or {{kbd Ctrl+D}} | **Duplicate** in its menu, or {{kbd Ctrl+D}} | {{kbd Ctrl+D}} |
| Delete | **Delete**, {{kbd Delete}} or {{kbd Backspace}} | {{kbd Delete}}, {{kbd Backspace}}, or **More tools** ▸ **Delete selected** | {{kbd Delete}} or {{kbd Backspace}} |

On a Mac, use {{kbd Cmd}} where this page says {{kbd Ctrl}} (the keys shown
above change to match your computer).

Every change is a step in [Undo](page:editing/undo): {{key undo}} takes it back.

## Selecting

- *One object*: click it. A frame with handles shows round it, and a small
  menu of actions may appear beside it.
- *Several objects*: in Edit text & images and Prepare a form, hold
  {{kbd Shift}} and click each one; {{kbd Shift}}+click a selected one to take it
  out again. With markups, hold {{kbd Ctrl}} and click.
- *Everything in an area* (Edit text & images): drag across an empty part of
  the page. Everything the box touches is selected.
- *Clear the selection*: click an empty part of the page. In Prepare a form,
  {{kbd Esc}} does it too.

::: tip Stop picking the wrong thing
In Edit text & images, untick **Images** (or **Text**, or **Shapes**) under
**Clicking picks** in the left panel, so a background picture doesn't get
selected when you meant to click the text on it.
:::

## Moving and resizing

- *Drag* a selected object to move it. With several selected, they all move
  together.
- *Arrow keys* move the selection by 1 point (about a third of a
  millimetre); hold {{kbd Shift}} to move 10 points. This works in Edit text &
  images, in Prepare a form and for the crop box in
  [Crop PDF](tool:crop-pdf).
- *Handles*: drag a corner or side handle to resize. In Edit text & images, a
  paragraph's left and right handles change how wide it is, and the text wraps
  again to fit.

## Arranging

When objects overlap, the one in front hides the one behind. In Edit text &
images, select a picture or shape and use **Bring to front** {{icon bringFront}}
or **Send to back** {{icon sendBack}} in the menu above it.

## Aligning and distributing

Select two or more objects first.

- *Edit text & images*: the menu above the selection has **Align left edges**
 , **Align horizontal centres**, **Align right edges**, **Align tops**,
  **Align vertical centres** and **Align bottoms**. With three or more,
  **Distribute horizontally** and **Distribute vertically** space them evenly
  between the outermost two.
- *Prepare a form*: the **Form fields** panel shows **Align** (**Left**,
  **Right**, **Top**, **Bottom**), **Centre** (**Horizontally**,
  **Vertically**), **Distribute** and **Match size** (**Width**, **Height**,
  **Both**). Fields line up with the last one you selected. See
  [Field properties](page:forms/field-properties).

## Copying, pasting and duplicating

- *Edit text & images*: select paragraphs, pictures or shapes, one or
  several. **Duplicate** {{icon duplicate}} or {{kbd Ctrl+D}} puts a copy just
  beside it. {{kbd Ctrl+C}} copies the selection and
  {{kbd Ctrl+X}} cuts it; go to another page, or another document open in
  Paperwing, and press {{kbd Ctrl+V}}. On another page the copy lands where
  the original was; on the same page, a step off it, and each paste again
  steps further. What you pasted is selected, so you can drag it straight
  away. A shape keeps its outline, colours, line style and transparency. A
  shape that can't be made again exactly (part of it is cut off by a clip, or
  it's filled with a gradient) is copied as a picture of it, and a message
  says so. A picture you've copied in another app, such as
  a screenshot, pastes onto the page too.
- *Prepare a form*: {{kbd Ctrl+C}} copies the selected fields,
  {{kbd Ctrl+X}} cuts them, {{kbd Ctrl+V}} pastes them and {{kbd Ctrl+D}}
  duplicates them.
- *Markups*: select a note, text box, line, shape, drawing or stamp. Press
  {{kbd Ctrl+C}} to copy it, then {{kbd Ctrl+V}} to paste it onto the page
  shown, in this document or another one open in Paperwing. **Duplicate** in
  the menu beside it, or {{kbd Ctrl+D}}, puts a copy just beside it. Several
  pastes of the same copy step away from each other so they don't pile up.
  Highlights, underlines and strikeouts can't be copied: {{kbd Ctrl+C}} with
  one selected copies the text it marks.
- *Whole pages* are copied, cut and pasted in
  [Organize pages](tool:pdf-multi-tool).

## Deleting

Select the object and press {{kbd Delete}} or {{kbd Backspace}}. In Edit text &
images you can also click **Delete** {{icon trash}} in the menu above it; for
markups, **More tools** {{icon more}} ▸ **Delete selected** in the floating
toolbar does the same. While you're typing in a text box or field, these keys
delete letters instead.

## Related pages

- [](tool:edit-pdf-text): edit the page's own text and pictures.
- [Markups](page:comments/markup): highlights, drawings, shapes and text boxes.
- [](tool:form-creator): add and arrange form fields.
- [Undo and redo](page:editing/undo): take back any of these changes.
