---
title: Edit bookmarks
summary: Add, rename, nest, reorder, colour and delete a PDF's bookmarks, and import or export them as a CSV or JSON file.
tools: [bookmark]
keywords: [bookmarks, outline, table of contents, chapters, navigation, nest bookmarks, reorder bookmarks, import bookmarks, export bookmarks, csv, json]
---

[Bookmarks](glossary:bookmark) are the clickable list of chapters and sections
that shows in the **Bookmarks** panel, so readers can jump straight to a part of
the document. Edit bookmarks lets you build and tidy that list: add bookmarks,
rename them, put them in order, nest them under one another, give them colours,
and choose exactly where each one goes.

## When to use it

- A long PDF has no bookmarks and you want to make it easy to find your way
  round.
- The bookmarks are in the wrong order, badly named or out of date after pages
  were moved.
- You want the same bookmarks in several versions of a document: export them
  once and import them into each.
- You're about to add a [table of contents](tool:table-of-contents), which is
  made from the bookmarks.

## How to use it

1. Open the PDF.
2. Choose **Edit bookmarks** in the **Edit** panel tab, or in **All tools** ▸
   **Edit**. The **Bookmarks** panel opens on the right, ready for editing.
3. Go to the page a new bookmark should open, type its name in the
   **Bookmark title** box at the top of the panel, and click **Add** (or press
   {{kbd Enter}}). It's added at the end of the list.
4. Drag bookmarks up or down to reorder them. Drop one onto another to nest it
   inside.
5. Click a bookmark to go to its page and show its settings under the list.
6. Each change goes into the document as you make it, as one step that
   **Undo** {{key undo}} takes back. There's no separate save button for the
   bookmarks: save the document with **Save** {{key save}}.

{{shot tool-bookmark | Edit bookmarks: the tree in the Bookmarks panel, with the selected bookmark's settings below it.}}

### Rename, nest and delete

Point at a bookmark to see its buttons:

- **Add child** adds a bookmark inside it.
- **Edit** lets you rename it. Press {{kbd Enter}} to keep the new name or
  {{kbd Esc}} to cancel.
- **Delete** removes it, and the bookmarks inside it.

### Work on several bookmarks at once

Hold {{kbd Ctrl}} or {{kbd Shift}} and click to select several. A bar shows how
many are selected, with **Select all**, **Deselect all**, **Colour**, **Style**
and **Delete**.

### Keyboard

With the list focused:

| Key | What it does |
| --- | --- |
| {{kbd Up}} / {{kbd Down}} | Move between bookmarks |
| {{kbd Shift+Up}} / {{kbd Shift+Down}} | Select several |
| {{kbd Right}} / {{kbd Left}} | Open or close a bookmark's children |
| {{kbd Alt+Up}} / {{kbd Alt+Down}} | Move the bookmark above or below the one next to it |
| {{kbd Alt+Right}} | Nest it inside the bookmark above |
| {{kbd Alt+Left}} | Take it out one level |
| {{kbd Enter}} | Go to its page |
| {{kbd F2}} | Rename it |
| {{kbd +}} | Add a bookmark inside it |
| {{kbd Delete}} | Delete it (or all the selected ones) |
| {{kbd Ctrl+A}} | Select all |

### Make a bookmark open at an exact spot

Normally a bookmark opens its page and leaves the zoom as it is. To make it open
at a particular place and zoom:

1. Select the bookmark.
2. Tick **Go to a set spot**.
3. Set the **Page** and **Zoom**, and the **X / Y** position, or click
   **Pick on page** and click the spot on the page.

A marker on the page shows the spot.

### Import and export

- *Export* saves the bookmarks as a CSV file (a spreadsheet with a title, page
  and level for each) or a JSON file (which also keeps colours, styles and
  spots).
- *Import* reads a CSV or JSON file. Imported bookmarks *replace* the ones the
  document has, so Paperwing asks first.

Both are in the left panel, under **Import** and **Export**, and in the
**More** {{icon more}} menu at the top of the **Bookmarks** panel
(**Import CSV…**, **Import JSON…**, **Export CSV…**, **Export JSON…**).

## Options

The left panel has **Show the Bookmarks panel** (when it's closed),
**Import**, **Export** and, under **All bookmarks**, **Expand all**,
**Collapse all** and **Delete all…**. The selected bookmark's settings are
under the list in the **Bookmarks** panel:

| Option | Default | What it does |
| --- | --- | --- |
| **Search bookmarks** | Empty | Shows only the bookmarks whose names contain the words you type. |
| **Bookmark title** | Empty | The name of a new bookmark. **Add** puts it at the end of the list, going to the page shown. |
| **Title** | — | The selected bookmark's name, as readers see it. |
| **Colour** | **None** | The colour of its name: **Red**, **Blue**, **Green**, **Yellow**, **Purple**, or **Custom…** for any colour. |
| **Style** | **Normal** | **Normal**, **Bold**, **Italic** or **Bold & italic**. |
| **Go to a set spot** | Off | Makes the bookmark open at the page, zoom and position below, instead of just the page. |
| **Page** | The bookmark's page | The page it goes to. |
| **Zoom** | **Inherit** | **Inherit** keeps the reader's zoom; **Fit page** shows the whole page; or a set zoom from 50% to 200%. |
| **X / Y** | Empty | Where on the page it opens, in points from the bottom left of the page. Empty keeps the view where it is. |
| **Pick on page** | — | Click the page to set **X / Y** (and **Page**) from where you click. |
| **Delete all…** | — | Removes every bookmark, after asking. **Undo** brings them back. |

## Limits

- Bookmarks of a password-protected PDF can't be changed here. Remove its
  password first with [](tool:unlock-pdf).
- A bookmark that opens a web link or runs a script keeps doing so. Paperwing
  shows what it does but can't change it.
- Bookmark colours and styles show only in PDF apps that support them.
- A CSV file must have a heading line, then a title, page and level on each
  line, in that order, as an exported file does. A JSON file must be one
  exported by Paperwing.
- Bookmarks to pages you later delete stay in the list but no longer go
  anywhere.

## Tips

- Export the bookmarks before big page changes; if something goes wrong, import
  them again.
- Make a CSV in a spreadsheet (columns title, page, level, with 0 for the top
  level) to create many bookmarks at once.
- Once the bookmarks are right, add a contents page with
  [](tool:table-of-contents).

## Related tools

- [](tool:table-of-contents): a printed contents page made from the bookmarks.
- [](tool:add-page-labels): page numbers such as i, ii, iii in the page box.
- [](tool:organize-pdf): move pages; bookmarks follow their pages.
- [Navigating a document](page:viewing/navigate): using bookmarks to get around.
