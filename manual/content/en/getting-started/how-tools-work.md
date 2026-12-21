---
title: How tools work
summary: What every tool's panel has, how options work, and where a tool's result goes, so you can use any tool with confidence.
keywords: [tool panel, options, more options, reset to defaults, run a tool, result, new tab, undo, save result, back to tools, stop, taking longer, workspace, several files, batch]
---

Almost every tool in Paperwing works the same way: you open it, choose its
options, and click its button. Once you know this page, you can use any tool.

{{diagram how-tools-work | Open a tool, choose its options, click its button. Then save, if the result is in a tab or in your document.}}

## Open a tool

Open the document you want to work on, then pick the tool: from the tools
panel, a panel tab, **Find text or tools**, or a recommended tool on Home.
[Finding tools](page:getting-started/finding-tools) shows every way.

The tool opens in the left panel, beside your document. A few tools work right
over the pages instead, such as [Edit text & images](tool:edit-pdf-text),
[Organize pages](tool:pdf-multi-tool) and [](tool:form-creator); their pages
in this manual explain them.

## The tool's panel

At the top of the panel:

- **Back to tools** {{icon arrowLeft}} goes back to the list of tools.
- The tool's name.
<!-- in-app help -->
- **Help for this tool** {{icon help}} opens this manual at the tool's page.
<!-- /in-app help -->
- **Open in full view** {{icon expand}}, if the tool has it, shows the tool
  over the whole document area.
- In a small window, **Close panel** {{icon close}} puts the panel away so you
  can see the page. The tool keeps its settings; click the panel tab above to
  bring it back.

Under that are the tool's options and, at the bottom, its button. The tools
that export a PDF to another format also have **Export to** at the top, to
switch format without going back.

{{shot tool-compress-pdf | A tool's panel: its options, More options, and its button at the bottom.}}

## Options

The options shown first are the ones most people need. The defaults are
chosen to work well, so you can often just click the button.

- **More options** {{icon chevronRight}} opens the rest of the tool's
  settings.
- Some options only appear when another option needs them. For example,
  [](tool:compress-pdf) shows **Size** only when **Target size** is
  **Custom**.
- A short note under an option explains it, or tells you about the document
  (such as how many pages it has).
- Tools that work on some pages let you type the pages, such as `1-3, 5`. Pages
  you select in the **Page thumbnails** panel fill this in for you.
- Many tools that change how pages look, such as watermarks, page numbers or
  stamps, show a live preview on the page as you change the options.

Paperwing remembers each tool's options, so the tool opens next time the way
you left it. **Reset to defaults** at the bottom of the panel puts every
option back as it was at first.

## Click the button

The button at the bottom of the panel says what the tool does, such as
**Compress** or **Split**. While the tool works, the button shows its progress
("Compressing…", with a percentage when the tool can tell).

If a tool takes much longer than usual, a note says "This is taking longer
than usual." with **Stop**. Paperwing never stops a tool by itself: a very large
file may simply need the time. **Stop** ends the run, and nothing changes.

If something goes wrong, a message says what happened. When it may be a
problem in Paperwing, the message has **Report**, so you can
[tell us about it](page:help/report-problem).

## Where the result goes

Each tool's page in this manual says which of these its result does; the tool
card at the top of the page shows it too.

| Result | What happens | What you do next |
| --- | --- | --- |
| Opens in a new tab | The result opens as a new document in its own tab, not saved yet. A message says so, with **Save**. | Check it, then save it with **Save** {{key save}}. If you close it without saving, Paperwing asks first. |
| Changes the document | The open document changes in place. A message says what was done, with **Undo**. | Keep it by saving with {{key save}}, or take it back with **Undo** {{key undo}}. |
| Saved to a folder | Files that aren't PDFs, such as Word files or pictures, are saved straight away. Paperwing asks where to save each one. | Nothing: the files are saved. A message says "Saved" with each file's name. |
| Shown in the panel | The tool shows what it found in its panel, such as page sizes or whether signatures are valid. | Nothing: the document isn't changed. |

A tool that makes many PDFs at once (such as [](tool:split-pdf)) opens up to 12
of them as tabs; any more are saved as files.

Some tools also show something beside their result. [](tool:ocr-pdf), for
example, shows the text it recognized, with **Copy** and **Save as…**.

## Your original file is safe

A tool never changes the file on your computer. A result in a new tab is a
separate, unsaved document. A tool that changes the document changes it only
in Paperwing, and the change becomes part of your file only when you save.

To keep your original as it is and save the changed version separately, use
**Save as…** {{key saveAs}} or **Save a copy…**. See
[Opening and saving](page:getting-started/open-save).

## Tools with no document open

You can open a tool from Home or the **Create** menu before opening a
document. It then opens in a tab of its own:

- Tools that make a PDF from other files ([Images to PDF](page:tools/images-to-pdf),
  [Office files to PDF](page:tools/office-to-pdf) and the rest), and tools that
  start from several files, such as [](tool:merge-pdf), open ready for you to
  add files.
- Other tools ask you to pick a PDF first, then open it and the tool together.
  Pick several PDFs for a tool that can handle many, such as
  [](tool:compress-pdf), and it works on all of them in one go.

To run the same steps on whole folders of files, use [](tool:pdf-workflow).

## Leaving a tool

- **Back to tools** {{icon arrowLeft}} closes the tool. Changes it already made
  to the document stay (and can be undone).
- Opening another tool takes the open tool's place.
- A tool with work you haven't applied yet, such as
  [Edit text & images](tool:edit-pdf-text), asks before it closes: **Keep working**, or **Discard changes**.
