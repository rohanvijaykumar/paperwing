---
title: "Batch actions"
summary: "Save a list of steps, such as straighten, recognize text and compress, and run it on many files at once, from open documents, chosen files or a whole folder."
tools: [pdf-workflow]
keywords: [batch, batch processing, bulk, many files, automate, automation, action, actions, workflow, folder, process folder, repeat, macro, steps, run on all files, action wizard]
---

**Batch actions** does the same job to many files in one go. An *action* is a
saved list of steps, each one a Paperwing tool with its options: for example
"straighten the pages, recognize the text, then make the file smaller". You
pick the files (the documents you have open, files you choose, or a whole
folder) and press **Start**. Each file goes through the steps in order, and
the results open in tabs or are saved in a folder.

Paperwing comes with [ten built-in actions](page:workflows/built-in-actions)
for common jobs, and you can make your own.

{{diagram batch-flow | A batch action takes each file through its steps in order, then opens or saves the results.}}

## When to use it

- You have a folder of scans to straighten, make searchable and compress.
- Every document you send out needs the same watermark, page numbers and
  password.
- You prepare documents for court, archiving or publishing the same way
  every time.
- You want to convert a pile of Word documents and pictures to PDF.

## How to use it

1. Choose **Batch actions** in **All tools** (under **Organize & manage**).
   It opens in a tab of its own, with the list of actions on the left.
2. Click an action under **Built-in actions** or **My actions**. Its steps
   and where it saves show on the right.
3. Under **Files to process**, add the files: **Add files…**, **Add folder…**
   or **Add open files**.
4. Click **Start**. If a step asks for something, such as a password or the
   text of a watermark, answer it and click **Continue**.
5. Each file shows its progress. When it's done, open or show the results;
   **Run again** runs the action again, **Done** goes back to the list.

{{shot batch-actions | Batch actions: the list of actions, and the steps of the one selected.}}

### Choose the files

- **Add files…** picks files. Besides PDFs, you can add Word, Excel and
  PowerPoint files, pictures, text, e-books and other files Paperwing
  converts: they're made into PDFs before the first step that needs one.
- **Add folder…** adds every file in a folder. Paperwing asks whether to
  **Include subfolders** too. Hidden files are skipped.
- **Add open files** adds the documents open in tabs, as they are now,
  unsaved changes included.
- **Clear** empties the list; the × on a file removes it.

If the list is empty when you press **Start**, Paperwing asks you to pick
files then.

### Make your own action

1. Click **New action**.
2. Type a **Name** and, if you like, a **Description**.
3. Click **Add a step** and pick a tool: type in **Find a step** to search.
   The step's options open; set them as you would in the tool's own panel.
4. Add more steps. They run in the order shown: use the arrows to move a step
   up or down, and the bin to remove it.
5. Tick **Prompt user** on a step to be asked for its options each time the
   action starts, for example the text of a watermark.
6. Choose under **Files to process** and **Save to** (see
   [Options](#options)).
7. Click **Save action**. It's listed under **My actions**.

To change one of your actions, click it and click **Edit**, or use the ⋯
menu. Built-in actions can't be changed: click **Copy to change it** to make
your own copy, then edit that.

**Add an instruction** adds a note between steps, shown to whoever runs the
action, such as "Check the page numbers before you send these". With **Wait
until Continue is pressed**, the run pauses there until they click
**Continue**.

### Steps you can add

Almost every Paperwing tool can be a step. The step picker groups them:

| Group | Steps |
|---|---|
| **Create a PDF** | Every converter to PDF (Word, Excel, PowerPoint, pictures, text, e-books and more), plus **Convert to PDF**, which converts whatever each file is and lets PDFs pass. |
| **Organize pages** | Combine files, split, extract, delete, rotate, reverse, add or remove blank pages, N-up, booklet, page labels, table of contents, metadata, attachments, crop margins and more. |
| **Edit** | Watermark, header and footer, page numbers, Bates numbering, colours, greyscale, remove annotations. |
| **Optimize & repair** | Compress, OCR, deskew, PDF/A, fast web view, rasterize, repair. |
| **Protect** | Remove metadata, sanitize, flatten, unlock, remove restrictions, protect with a password, change permissions, sign with an ID file, add a timestamp, redact text or an area. |
| **Export a PDF** | Every converter from PDF (Word, Excel, text, pictures and more), extracting images, tables and attachments. These must be the last step. |

Some steps work on all the files together: **Combine files** and **Alternate
& mix pages** make one PDF of them all, and **Bates numbering** numbers the
pages on from one file to the next. Each file goes through the steps before
them on its own; the combined result then goes through the steps after them.

A few steps must come last, and Paperwing tells you if they don't:
protecting with a password, changing permissions, adding a timestamp, and
exporting to another format. Only **Add a timestamp** may follow **Sign
with an ID file**, since any other change would break the signature.

### Manage actions

The ⋯ menu beside each action has:

- **Edit**: change your action.
- **Copy**: make a copy under **My actions** ("Copy of …").
- **Rename…**: give your action a new name.
- **Export…**: save the action as a `.pwaction` file, to share it or keep a
  backup. Passwords, files and folders aren't included.
- **Delete**: delete your action, after asking. Files it made stay as they
  are.

**Import…** at the top of the list adds an action from a `.pwaction` file.
Built-in actions can only be copied and exported.

## Options

These are the settings of an action, in the editor. Each step's own options
are those of its tool: see the tool's page.

| Option | Default | What it does |
|---|---|---|
| **Name** | New action | The action's name, up to 80 characters. Each action needs its own. |
| **Description** | Empty | What the action does, shown above its steps. |
| **Documents open in Paperwing** | Off | Adds every document open in a tab to **Files to process** when you choose the action. |
| **Ask for files when it starts** | On | Lets you add files in the left panel, or pick them when you press **Start**. |
| **Files and folders processed every time** | None | Files and folders that are always processed, with **Add files…** and **Add folder…**; each folder has **Include subfolders**. |
| Steps | None | The steps, in order, each with its options and **Prompt user**. An action can have up to 60. |
| **Save to** | **The same folder as the original files** | Where the results go: **The same folder as the original files**, **A folder I choose when it starts**, **A specific folder** (choose it with **Choose…**), or **Open them in Paperwing (don't save)**, which opens each result in a new tab, not saved yet. |
| **Add before the name** / **Add after the name** | Empty | Text added before or after each file's name, such as "_compressed". The line under them shows an example. |
| **Replace files that have the same name** | Off | Saves over files with the same name, after asking once. Off: a number is added instead, such as "Report (2).pdf". |
| **Put all the files in one ZIP file** | Off | Puts every result in one ZIP file named after the action. |

## Limits

- Passwords and files that steps need (a watermark picture, an ID file) are
  never saved in an action: they're asked for each time it starts.
- A locked PDF is asked about when its turn comes: type its password, or skip
  it (or all locked files). Results are saved without the password unless the
  action ends with **Protect PDF**.
- A step that's left with nothing to do for a file is skipped for that file,
  for example a PDF that no step changed is left as it is and not saved
  again.
- One ZIP file can hold up to 4 GB.
- If a step makes no progress for two minutes, you can stop just that step:
  that file fails and the rest go on.
- Actions are kept in Paperwing on this computer: export them to move them
  to another.

## Tips

- Try a new action on a copy of a few files before running it on a whole
  folder.
- Use **Open them in Paperwing (don't save)** while you're testing an action:
  nothing is saved until you choose to.
- Add a suffix in **Add after the name**, such as "_final", so results never
  get mixed up with the originals.
- To keep an action safe, or share it with colleagues, use **Export…**; they
  can add it with **Import…**.

## Related tools

- [Built-in actions](page:workflows/built-in-actions): the ten ready-made actions.
- [](tool:compress-pdf): compress several files with one tool.
- [](tool:ocr-pdf): make scans searchable.
- [](tool:merge-pdf): combine files into one.
