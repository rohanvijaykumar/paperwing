---
title: Repair PDF
summary: Rebuild a damaged PDF's structure so it opens and works again, in Paperwing and in other apps.
tools: [repair-pdf]
keywords: [fix, damaged, corrupt, corrupted, broken pdf, won't open, recover, rebuild, error opening]
options:
  files: The open document is always repaired. Add more PDFs, including ones that won't open, to repair them in the same run. Each extra file opens repaired in its own tab.
---

Repair PDF rebuilds the inside of a PDF file: the table that tells apps where
each part of the file is, the lengths of its parts and the links between them.
Files that were cut short in a download, saved by a faulty program or damaged
on a disk often open again after a repair.

## When to use it

- A PDF opens in Paperwing but another app (or a printer, or a website)
  refuses it or says it's damaged.
- A file shows errors, missing pages or blank pages.
- A PDF won't open at all: add it to the list in Repair PDF and try.

## How to use it

1. Open the damaged PDF. If it doesn't open, open any other PDF: the tool
   needs an open document, and you add the damaged file in step 3.
2. Choose **Repair PDF** in **All tools**, under **Optimize & repair**.
3. To repair other files (or one that didn't open), click **Add files** under
   **PDFs to repair**.
4. Click **Repair**.
5. The open document is replaced by its repaired version: you can go back
   with **Undo** {{key undo}}. Other files open repaired in new tabs.
6. Save the result with **Save** {{key save}} or **Save as…** {{key saveAs}}.

## Options

{{options}}

## Limits

- Repair rebuilds the structure. It can't bring back content that's missing
  from the file: if half the file was never downloaded, those pages stay lost.
- A file that isn't really a PDF (a renamed Word file, an error page saved as
  .pdf) can't be repaired.
- Badly damaged pictures or fonts may still show wrong after a repair.

## Tips

- Paperwing already copes with many small faults when it opens a file. If a
  PDF looks fine in Paperwing, simply saving a copy with **Save as…** often
  fixes it for other apps too.
- If repair doesn't help, ask for the file again: it was probably damaged
  before it reached you.
- After repairing, [](tool:compress-pdf) can make the file smaller.

## Related tools

- [](tool:compress-pdf): tidies and shrinks the file.
- [](tool:pdf-to-pdfa): makes a sturdy archive copy.
- [](tool:rasterize-pdf): turns pages into pictures, if a page draws wrongly
  in other apps.
