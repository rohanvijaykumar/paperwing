---
title: Compare files
summary: See every difference between two versions of a PDF, side by side or laid over each other, and export a report with the changes highlighted.
tools: [compare-pdfs]
keywords: [compare, compare PDFs, differences, diff, what changed, versions, changes, redline, track changes, overlay, side by side, document comparison, contract changes, revision]
---

**Compare files** shows you what changed between two versions of a PDF. It
reads both, pairs up their pages, and marks every word that was added,
removed, changed or moved, as well as changed pictures, comments,
formatting and backgrounds. You can look at the two side by side, or one laid
over the other, step through the changes one at a time, and export a PDF
report with them highlighted.

The open document is the **Original**. The file you choose to compare it with
is the **Changed** one.

## When to use it

- Someone sends back a contract or report and you want to know exactly what
  they changed.
- You have two versions of a document and don't know which is newer, or how
  they differ.
- You want to check that only the corrections you asked for were made.
- You need a record of the changes to send to someone.

## How to use it

1. Open the first version: this is the **Original**.
2. Choose **Compare files** in **All tools**, or search for "compare".
3. In the panel on the left, click **Choose PDF…** under **Changed** and pick
   the other version. You can also drag the file onto the panel.
4. Paperwing reads both files and pairs their pages. The **Compare** panel
   opens on the right, with the changes listed and marked on the pages.
5. Step through the changes with **Previous change** and **Next change**, or
   click one in the list to go to it on both sides.
6. To keep a record, choose a layout in **Export as** and click **Export**.
   The report opens in a new tab named "Original vs Changed.pdf"; save it with
   **Save as…** {{key saveAs}}. Neither of your files is changed.

{{shot compare | Two versions side by side, with the differences marked.}}

You can also start **Compare files** with no document open: choose the
**Original** and the **Changed** file in the panel.

### Side by side and overlay

Choose under **View** in the **Compare** panel:

- **Side by side** shows the original on the left and the changed file
  beside it. With **Sync scroll** on, both move together. Zooming with
  {{kbd Ctrl}} and the mouse wheel over the changed file zooms both.
- **Overlay** lays each changed page over its original page, half see-through,
  so moved or resized things stand out. Drag **Opacity** to see more of one
  or the other, or click **Flicker** to hide and show the changed file
  quickly. Under **Show**, **Content only** hides the changed page and
  formatting changes, leaving just the marks for content that changed.

### How changes are marked

| Colour | Means |
|---|---|
| Green | **Added**: in the changed file only. |
| Red | **Deleted**: in the original only. |
| Amber | **Modified**: replaced by something else. |
| Purple | **Moved**: the same words, somewhere else. |
| Blue | **Style changed**: the same words in another font or size. |

Hover over a mark to see what changed, such as Replaced "30 days" with
"14 days". Pages that only one file has are listed as **Page added** or
**Page removed**, and the other side shows "No matching page on this side."

### Find the changes you care about

- **Search changes** shows only changes that contain a word.
- The **Change type** buttons (**Deleted**, **Added**, **Modified**,
  **Moved**, **Style**) show one kind of change; click again to show all.
- The **Content** buttons choose what's compared: **Text**, **Images**,
  **Headers** (the top and bottom of each page, so footers too),
  **Annotations** (comments and markups), **Formatting** and
  **Backgrounds**.
- **Previous pair** and **Next pair** move between pairs of pages.

The filters also decide what goes in an exported report.

## Options

| Option | Default | What it does |
|---|---|---|
| **Changed** (**Choose PDF…**) | None | The PDF to compare the open document with. **Choose another PDF…** swaps it for another; the × removes it. |
| **Use OCR on scanned pages** | On | Reads scanned pages with [OCR](glossary:ocr) so they can be compared word by word, also scans with only a stamp or page number typed on them. English only. |
| **Export as** | **Side by side** | The layout of the report: **Side by side** (both pages on one page), **Overlay** (changed over original), **Alternating pages** (original page, then changed page), **Original only** or **Changed only** (one side with its marks). |
| **View** | **Side by side** | How you see the two files: **Side by side** or **Overlay**. |
| **Sync scroll** | On | Scrolls both files together. **Side by side** only. |
| **Show** | **All changes** | In **Overlay**: **All changes**, or **Content only**. |
| **Opacity** | 50% | In **Overlay**: how much of the changed file shows through. |
| **Search changes** | Empty | Lists only changes with these words. |
| **Change type** | All | Shows one kind of change. |
| **Content** | All on | What's compared and listed. |

## Limits

- The original is always the open document, as it is now, unsaved changes
  included. To swap the two round, open the other file and compare again.
- Changes that are only upper or lower case, or only spaces, aren't
  reported.
- Changes to drawings and lines (rather than text or pictures) aren't marked
  one by one: the page is marked once as "Page background or layout changed".
- OCR for scanned pages reads English only. Without it, scanned pages can
  only be compared by their pictures.
- **Previous change** and **Next change** stay on the current pair of pages;
  use **Next pair** to go on to the next page.
- Pages of different sizes are stretched to the original's size in an
  exported report.

## Tips

- Editing the open document starts the comparison again, so you can fix
  something and see the change list update.
- If the changed file has a password, Paperwing asks for it.
- To compare only the wording of a long document, turn off everything under
  **Content** except **Text**.

## Related tools

- [Comments](page:comments/index): add notes about the changes you find.
- [](tool:ocr-pdf): make scanned versions searchable before comparing.
- [](tool:merge-pdf): combine versions or pages into one file.
