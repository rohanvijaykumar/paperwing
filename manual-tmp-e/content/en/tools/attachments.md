---
title: "Attachments"
summary: "Attach files of any kind to a PDF, see and save the files a PDF carries, and remove the ones you don't want."
tools: [add-attachments, extract-attachments, edit-attachments]
keywords: [attachments, attach file, embedded files, embed, paperclip, extract attachments, save attachment, remove attachment, file inside pdf, portfolio]
options:
  add-attachments:
    attachments: "The files to attach: any kind, such as a spreadsheet, a picture or another PDF. Once you've added one, the other options appear."
    level: "**Document** attaches the files to the PDF as a whole. **Pages** attaches them to particular pages, where they show as a paperclip icon you can click."
    pages: "The pages to attach the files to, such as `1` or `2, 5`. Each file is attached to every page you list. Shown when **Attach to** is **Pages**."
  extract-attachments:
    files: "The PDFs whose attachments to save. The open document is listed first; add more PDFs to save theirs in the same ZIP file."
---

A PDF can carry other files inside it, called
[attachments](glossary:attachment): a spreadsheet with the figures behind a
report, the original Word file, or photos that go with a claim. They travel
with the PDF wherever it goes. Three tools work with them:

- **Add attachments** puts files into the open document.
- **Extract attachments** saves every attached file out of one or more PDFs.
- **Edit attachments** lists the files a document carries in an Attachments
  panel, where you save or remove each one, or add more.

## When to use it

- You're sending a report and want the data spreadsheet to go with it, in the
  same file.
- Someone sent a PDF with files attached and you want to save them.
- A PDF carries old or private attachments that shouldn't go any further.
- You want to see whether a PDF has anything attached at all.

## How to use it

### See, save and remove attachments

1. Open the PDF.
2. Choose **Edit attachments** in **All tools ▸ Organize & manage**, or search
   for "attachments". The **Attachments** panel opens on the right, listing
   every attached file and whether it's on the **Document** or on a page.
3. To save a file, click {{icon download}} beside it; Paperwing asks where.
   To save them all at once, click **Save all as ZIP…** in the left panel (or
   **Save all…** in the Attachments panel).
4. To remove a file, click {{icon trash}} beside it (or press
   {{kbd Delete}} on it). **Remove all** removes every attachment. Removing happens
   at once: **Undo** {{key undo}} brings it back.
5. Click a page attachment's name to go to its page.
6. Save the document with **Save** {{key save}} to keep the changes.

### Attach files

1. Open the PDF.
2. Choose **Add attachments** in **All tools ▸ Organize & manage**.
3. Add the files under **Files to attach**.
4. Leave **Attach to** on **Document**, or choose **Pages** and type the pages.
5. Click **Add attachments**. The files are now in the document.
6. Save the document with **Save** {{key save}}.

In **Edit attachments**, **Attach files…** (left panel) or **Add files…**
(Attachments panel) attaches files to the document straight away, the same as
Add attachments with **Document**.

### Save every attachment from several PDFs

1. Open one of the PDFs.
2. Choose **Extract attachments** in **All tools ▸ Organize & manage**.
3. Add any other PDFs under **Files**.
4. Click **Extract attachments**. Paperwing asks where to save
   extracted-attachments.zip, which holds every attached file. (A single
   attachment is saved as itself, not in a ZIP.)

## Options

Add attachments and Extract attachments have the options below. Edit
attachments has buttons rather than settings.

### Add attachments

{{tool-card add-attachments}}

{{options add-attachments}}

### Extract attachments

{{tool-card extract-attachments}}

{{options extract-attachments}}

### Edit attachments

{{tool-card edit-attachments}}

| Option | Default | What it does |
|---|---|---|
| **Show the Attachments panel** | | Opens the Attachments panel again if you closed it. |
| **Attach files…** | | Attaches the files you choose to the document, at once. |
| **Save all as ZIP…** | | Saves every attachment in one ZIP file, named after the document. |
| **Remove all** | | Removes every attachment from the document (Undo brings them back). |
| {{icon download}} beside a file | | Saves that file. |
| {{icon trash}} beside a file | | Removes that file. |

The left panel also says how many files are attached, and how many of them
are on pages.

## Limits

- Attachments of a password-protected PDF can't be read or changed here.
  Remove the password first with [](tool:unlock-pdf).
- Paperwing doesn't open attachments itself. Save one, then open it from your
  file manager with the app it belongs to. Be careful with files you didn't
  expect, as with any email attachment.
- Attached files make the PDF bigger by their own size.
- Some tools that build a document anew (such as converting it to images) drop
  its attachments.

## Tips

- [Sanitize PDF](tool:sanitize-pdf) can remove attachments along with other
  hidden content before you share a file.
- To see attachments while you read, keep Edit attachments open: its panel
  updates after every change.

## Related tools

- [](tool:sanitize-pdf): remove hidden content, attachments included.
- [Metadata](page:tools/metadata): the document's other hidden information.
- [](tool:pdf-to-zip): pack PDFs into a ZIP file instead of attaching them.
