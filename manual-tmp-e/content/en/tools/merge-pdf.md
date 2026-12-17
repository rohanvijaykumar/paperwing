---
title: "Combine files"
summary: "Join several PDFs into one, in the order you choose, using all their pages or just some, or put every page of every file in any order."
tools: [merge-pdf]
keywords: [merge, combine, join, append, put together, concatenate, combine pdfs, merge pdf, one file]
options:
  files: The PDFs to combine, in order. Drag a file by its handle or use the arrows to move it; each file has a **Pages to use** box. The open document is one of the files and can go anywhere in the list.
  mode: "**Files** combines the files one after another, each with the pages in its **Pages to use** box. **Pages** shows every page of every file in a grid, where you drag them into any order; the **Pages to use** boxes aren't used then."
  retainLabels: Off numbers the combined file's pages 1, 2, 3… straight through. On keeps each file's own [page labels](glossary:page-label), such as i, ii, iii for a preface, so some labels may repeat.
  removeDuplicateFonts: Stores a font that several files share only once, which can make the combined file smaller.
---

Combine files joins PDFs into one new document. You choose the files and their
order, and for each one either every page or only the pages you want. Or
switch to **Pages** mode to see every page of every file and put them in any
order. The combined file, merged.pdf, opens in a new tab; your files aren't
changed.

## When to use it

- You have a letter, a form and a few receipts as separate PDFs and need to
  send them as one file.
- You want the first two pages of one report followed by the appendix of
  another.
- Chapters were saved as separate files and you want one book.

## How to use it

1. Open the first PDF (or start with no document open).
2. Choose **Combine files** in **All tools**.
3. Click **Add files** and choose the other PDFs, or drop them on the list.
   The open document is already in the list.
4. Put the files in order: drag a file by its {{icon reorder}} handle, or use
   its {{icon chevronUp}} and {{icon chevronDown}} buttons.
5. To use only some pages of a file, type them in its **Pages to use** box,
   such as `1-3, 7`. Leave it blank to use every page.
6. Click **Combine**.
7. The combined file opens in a new tab. Check it, then save it with
   **Save as…** {{key saveAs}}.

{{shot merge-files | Combine files with three files listed, each with its own Pages to use box.}}

### Put pages in any order (Pages mode)

1. Add the files as above.
2. Set **Mode** to **Pages**. Every page of every file appears in a grid over
   the document, labelled with its file and page number.
3. Drag the pages into the order you want. With the keyboard: move to a page
   with the arrow keys, press {{kbd Space}} to pick it up, move it with the
   arrow keys, and press {{kbd Space}} to drop it ({{kbd Esc}} puts it back).
4. Click **Combine**. Every page in the grid goes into the file, in the
   grid's order.

### Files with a password

A file locked with a password shows **Needs a password** in the list. Click
**Unlock…** beside it, type the password and click **Unlock**. The file is
unlocked for combining only; the file on your disk isn't changed. A file that
can't be read at all says why; remove it with its {{icon close}} button.

## Options

The **Files** list and **Mode** are at the top. **More options** has the two
settings for the combined file.

{{options}}

Each file in the list also has these:

| Option | Default | What it does |
|---|---|---|
| **Pages to use** | All pages | The pages of that file to use, such as `1-3, 7`, `5-` (5 to the end) or `odd`, `even` and `end` (the last page). It says how many pages the file has. If the range is wrong, a message under the box says why. Only in **Files** mode. |
| {{icon chevronUp}} {{icon chevronDown}} | | Move the file up or down the list. |
| {{icon close}} | | Removes the file from the list (not from your disk). The open document can't be removed, only moved. |

**Clear all** (shown when you've added two or more files) removes every file
you added.

## Limits

- You need at least two files. **Combine** stays greyed out, and its tooltip
  says why, until every file has loaded, every locked file is unlocked, every
  unreadable file is removed and every **Pages to use** box is right.
- Only PDFs can be combined. To add pictures, Word files or other documents,
  make them into PDFs first with [Create a PDF](page:converting/index), or
  insert pictures as pages with [Organize pages](tool:pdf-multi-tool).
- In **Pages** mode every page of every file is used; you can't leave pages
  out there. Remove them afterwards in the combined file, or use **Files**
  mode with page ranges.
- Unsaved changes in the open document are included, as it is now.

## Tips

- To add pages to the open document instead of making a new file, use
  **Insert pages from a file…** in [Page thumbnails](page:organizing/thumbnails)
  or [Organize pages](tool:pdf-multi-tool).
- To take one page from each file in turns (fronts and backs of a scan), use
  [Alternate & mix pages](tool:alternate-merge).
- To combine whole folders of files, use [Batch actions](tool:pdf-workflow).

## Related tools

- [](tool:alternate-merge): mix files page by page.
- [](tool:split-pdf): the opposite, one file into several.
- [](tool:pdf-multi-tool): reorder the combined file's pages.
- [](tool:pdf-to-zip): pack PDFs into one ZIP file without joining them.
