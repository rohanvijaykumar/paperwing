---
title: Undo and redo
summary: Take back almost any change to a document, one step at a time or several at once from Undo's list, and bring it back with Redo.
keywords: [undo, redo, take back, revert, mistake, history, go back, ctrl z, steps, undo list]
help: [undo-history]
---

Paperwing keeps a list of the changes you make to each document, in the order
you made them. **Undo** takes back the latest one, and **Redo** brings it back.
It works the same whatever made the change: a text edit, a highlight, a form
entry, a page you deleted or a tool such as Add watermark.

## Undo and Redo

- *Undo*: click **Undo** {{icon undo}} beside **Save** at the top of the
  window, or press {{key undo}}.
- *Redo*: click **Redo** {{icon redo}}, or press {{key redo}}.

Point at either button to see what it would do, for example "Undo: Added
watermark". Each press takes back (or brings back) one step. Press again to go
further.

You'll also find **Undo** and **Redo** under **More tools** {{icon more}} in the
floating toolbar, and on a Mac in the menu bar's **Edit** menu.

::: note Redo's shortcut
Redo is {{key redo}}, in [Edit text & images](tool:edit-pdf-text) too.
{{kbd Ctrl+Y}} opens **Zoom to…** instead.
:::

## Go back several steps at once

1. Right-click **Undo**. A list of the steps you can undo opens, the latest at
   the top, each named by what it did ("Cropped 3 pages", "Added page
   numbers", "Edit comments and markup"…). The number beside each says how many
   steps it is from now.
2. Click the step you want to undo back to. That step, and everything you did
   after it, is undone.

Right-click **Redo** for the steps you can bring back, in the same way. The list
shows up to 25 steps; undo some to see older ones.

{{shot undo-history | Right-click Undo to see the steps you can go back to.}}

After a tool changes the document, its message at the bottom of the window has
an **Undo** button too. It takes back that tool's change, and anything you did
after it.

## What you can undo

| Change | One step is… |
| --- | --- |
| Text and pictures changed in [Edit text & images](tool:edit-pdf-text) | Each edit, once you finish it |
| Comments, highlights, drawings, text boxes, stamps, links, measurements | Each one added, moved, changed or deleted |
| Form fields filled in | Each field (typing in one field counts as one change) |
| Redactions | Each mark, and applying them (**Apply all** too) |
| Pages rotated, added, deleted, moved, extracted or replaced | Each change |
| Crops ([Crop PDF](tool:crop-pdf)) | Each time you click **Crop** |
| Tools that change the document (watermark, page numbers, colours, compress…) | Each time you run the tool |
| Bookmarks ([Edit bookmarks](tool:bookmark)) | Each change |

Some tools keep steps of their own while they're open, and {{key undo}} takes
those back first:

- In Edit text & images, while you're typing in a paragraph, {{key undo}}
  undoes your typing inside it.
- In Fill & Sign, a signature you've placed but not finished.
- In Prepare a form, the fields you're adding or arranging.

When you're typing in a box (a tool's text field, a comment, a form field),
{{key undo}} undoes your typing there, as in any app. In a dropdown, list or
checkbox it undoes the document's last step.

A choice that can't be taken back on its own (a radio button can't be
unchosen) is skipped, and the step before it is undone.

## One history per document

- Each tab has its own list. Switching tabs doesn't mix them up.
- The list carries on when pages are rotated, added or removed: you can still
  undo a highlight you made before deleting a page.
- *Saving keeps the list.* You can save, then undo; the document then has
  unsaved changes again.
- The list starts afresh when you close the tab, when you choose to load a new
  version of a file that changed on disk, and after signing with a certificate
  (the signed file is saved for you).

## Limits

- Paperwing keeps up to 400 steps per document. When the saved versions of a
  document would use too much memory, the oldest steps are dropped first.
- In very large documents (over about 160 MB), markups made between two page
  changes may be undone together.
- Undo and Redo wait while a dialog is open.
- A tool that fills the whole window has its own Undo while it's open.

## Related pages

- [Working with objects](page:editing/objects): moving, copying and deleting things on the page.
- [Opening and saving](page:getting-started/open-save): saving your changes, or a copy.
- [](tool:edit-pdf-text): editing the page's text and pictures.
