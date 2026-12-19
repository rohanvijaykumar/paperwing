---
title: Opening and saving
summary: Every way to open a file, how saving works, and how Paperwing keeps your work safe when you close, crash or another app changes the file.
keywords: [open, open file, save, save as, save a copy, unsaved changes, close, drag and drop, double-click, password protected, recover, crash, restore session, reopen, file changed, reload, overwrite, other formats]
---

## Open a PDF

There are several ways to open a PDF. Each one opens it in a new
[tab](page:getting-started/tabs).

- **Menu ▸ Open…** {{key open}}, or **Select a file** on Home. Choose one PDF,
  or several at once. The dialog starts in the folder you last opened or saved
  a PDF in.
- **Drag and drop**: drag PDFs from File Explorer, Finder or your file manager
  and drop them anywhere on the Paperwing window.
- **From your computer**: double-click a PDF if Paperwing is your default PDF
  app, or right-click it and choose **Open with ▸ Paperwing**. If Paperwing is
  already running, the PDF opens as a new tab in the same window.
- **Recent files** on [Home](page:getting-started/home), or in the list you get
  by right-clicking Paperwing in the Windows taskbar or the Mac Dock.
- **Menu ▸ Reopen closed document** {{key reopen}} opens the document you
  closed last. Press it again for the one before.

If the PDF is already open, Paperwing switches to its tab instead of opening
it twice.

::: tip Drop onto the page thumbnails to insert
Dropping a PDF onto the **Page thumbnails** panel adds its pages to the open
document, where you drop it, instead of opening it. See
[Page thumbnails](page:organizing/thumbnails).
:::

### Password-protected PDFs

If a PDF needs a password to open, Paperwing asks for it. Type it and click
**Open**. If it's wrong, Paperwing says so and lets you try again. To remove
the password for good, use [Unlock PDF](tool:unlock-pdf).

### Other kinds of files

Drop a file that isn't a PDF onto the window, and Paperwing opens the tool
that turns it into one, in a new tab, with the file already added:

| Files | Opens |
| --- | --- |
| Pictures: JPG, PNG, WebP, SVG, BMP, HEIC, TIFF | The matching picture-to-PDF tool. See [Images to PDF](page:tools/images-to-pdf). |
| Word, Excel, PowerPoint, RTF, ODT | The matching Office tool. See [Office files to PDF](page:tools/office-to-pdf). |
| Text, Markdown, JSON, CSV, XML | The matching tool. See [Text to PDF](page:tools/txt-to-pdf), [Markdown to PDF](tool:markdown-to-pdf) and [Data to PDF](page:tools/data-to-pdf). |
| EPUB, XPS | [E-books to PDF](page:tools/ebooks-to-pdf), [XPS to PDF](page:tools/xps-to-pdf). |
| Emails (EML, MSG) | [Email to PDF](page:tools/email-to-pdf). |

If you drop several different kinds of files at once, they all go to the tool
for the first one. The **Open…** dialog only shows PDFs; to convert other files
that way, use **Create** (see [Finding tools](page:getting-started/finding-tools#the-create-menu)).

## Save your changes

A dot in place of a tab's close button {{icon close}} means the document has
changes you haven't saved. Point at the tab to see "(unsaved changes)", or "(not
saved yet)" for a new document that has no file yet.

| Command | What it does |
| --- | --- |
| **Save** {{key save}} | Saves the document over its file. A new document (one a tool made, or a scan) has no file yet, so Paperwing asks where to save it. |
| **Save as…** {{key saveAs}} | Saves the document under a new name or in another folder. The tab then shows the new file; the old file stays as it was when you last saved it. The dialog starts in the document's own folder. |
| **Save a copy…** | Saves a copy somewhere else. The tab stays on the original file, and its unsaved changes stay unsaved. Use it to keep a version as it is now, while you go on working. |

**Save** is also the {{icon save}} button above the document, and **Save a copy** the {{icon download}} button beside **Share**. **Save as…** and **Save a copy…** are in **Menu**.

After saving, a message says "Saved" with the file's name.

### Questions Paperwing may ask when you save

- “A newer version of *file name* is on disk”: another app saved the same file after
  you opened it. **Replace it** saves your version over it. **Save as a copy…**
  keeps both. **Cancel** saves nothing.
- **Save changes to a signed document?**: the document has a digital
  signature, and saving your changes makes that signature no longer valid.
  **Save as a copy…** keeps the signed original as it is. **Save anyway**
  saves over it.
- **Apply redactions?**: you marked text or areas to redact but haven't
  applied the marks. Saving applies them first, so the content underneath is
  really removed. See [Redact](tool:redact).

### When the file can't be saved

Sometimes the file can't be replaced: another app has it open (common on
Windows, for example a file open in another PDF app or being synced), it's
read-only, its folder can't be written to, the folder is gone, or the disk is
full. On Windows, Paperwing keeps trying for a few seconds first, in case the
other app lets go.

If it still can't, a message says why, for example "Couldn't save
*file name*: another app is using it." Click **Save a copy…** in the message to
save your changes under another name or in another folder. The document stays
open with its changes unsaved, and the file on disk is left exactly as it was:
Paperwing never writes over part of a file.

Closing such a document asks “Couldn't save *file name*” with **Save a copy…**,
**Don't save** or **Cancel**.

## Closing documents with unsaved changes

When you close a tab with unsaved changes, Paperwing asks “Save changes to *file name*?”:

- **Save** saves it (asking where, if it's new), then closes it.
- **Don't save** closes it and loses the changes.
- **Cancel** keeps it open.

When you close several tabs at once, or quit Paperwing, it asks once about all
of them: **Save all**, **Don't save** or **Cancel**. A tool with work you
haven't applied yet, such as [Edit text & images](tool:edit-pdf-text), asks
about that first.

## Reopening your documents next time

When Paperwing starts, it reopens the tabs you had open when you last closed
it. Only the tab in front loads straight away; the others load when you click
them, so Paperwing starts quickly however many you had.

Each document also opens at the page and zoom you left it at, even if you
closed it long ago.

To change either, choose **Menu ▸ Preferences…** {{key prefs}} and, under
**Startup**, turn off **Reopen documents from last session** or **Reopen documents where I left off**.

Documents that were never saved aren't reopened this way. (If Paperwing
closed unexpectedly, they come back as described next.)

## If Paperwing closes unexpectedly

A few seconds after each change, Paperwing keeps a copy of every document with
unsaved changes in its settings folder. If Paperwing or your computer stops
unexpectedly, the next time Paperwing starts it reopens those documents, still
unsaved, and says "Recovered 1 document with unsaved changes" (or how many).

- A document that has a file on disk comes back named "… (Recovered).pdf", so
  it can't be mistaken for the original. Save it under the original name if you
  want to replace the original.
- A new document comes back under its own name.

Copies are deleted when you save the document, or close it and choose **Don't save**. Paperwing may also offer to [report the crash](page:help/report-problem#a-crash).

## When another app changes an open file

If another app saves a file you have open in Paperwing, a bar over the document
says "… was changed by another app.":

- **Reload** shows the new version. If you have unsaved changes, Paperwing
  asks first: **Load new version** loses your changes; **Keep my version**
  keeps them.
- **Dismiss** {{icon close}} hides the bar and keeps what you see.

Opening the same file again (from File Explorer, Finder, **Open…** or Recent)
also loads the new version: straight away if you have no unsaved changes,
otherwise after asking.

After reloading, Undo starts afresh, as the document now matches the file.
