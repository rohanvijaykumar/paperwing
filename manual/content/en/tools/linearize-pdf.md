---
title: Linearize PDF
summary: Save a copy of a PDF arranged for the web, so its first page shows while the rest is still loading (Fast Web View).
tools: [linearize-pdf]
keywords: [fast web view, web optimized, optimize for web, linearized, streaming, quick open, website pdf, byte serving]
options:
  files: The open document is always linearized. Add more PDFs to linearize them in the same run. One PDF is saved as a PDF; several come packed in one ZIP file.
---

Linearize PDF saves a copy of the PDF with its parts in page order, plus a
small guide at the start of the file. A web browser or app that downloads
the PDF from a website can then show the first page straight away, and fetch
other pages as you go to them, instead of waiting for the whole file. This is
also called Fast Web View. The document itself doesn't change at all.

## When to use it

- You're putting a large PDF (a catalogue, a report, a manual) on a website.
- People open the PDF from a link and complain that it's slow to appear.
- A publishing system asks for linearized or "web-optimized" PDFs.

## How to use it

1. Open the PDF.
2. Choose **Linearize PDF** in **All tools**, under **Optimize & repair**.
3. To linearize other files too, click **Add files** under
   **PDFs to linearize**.
4. Click **Linearize**.
5. Paperwing asks where to save the linearized copy. Choose a folder and a
   name. Upload that file to your website.

## Options

{{options}}

## Limits

- The copy is saved as a file, not opened in Paperwing. If you open it and
  save it again in Paperwing (or edit it in another app), it stops being
  linearized: linearize again after any change.
- It makes no difference to files opened from your own computer, and only
  helps where the website lets browsers fetch parts of a file (most do).
- It doesn't make the file smaller. Compress it first with
  [](tool:compress-pdf), then linearize.

## Tips

- Do it as the very last step, after all edits and compression.
- Linearizing rewrites the whole file, which breaks digital signatures. If a
  document has to be signed, sign it last and don't linearize it.

## Related tools

- [](tool:compress-pdf): makes the file smaller before you linearize it.
- [](tool:repair-pdf): fixes a damaged structure.
- [Optimizing and repairing](page:optimize/index): the other tools in this chapter.
