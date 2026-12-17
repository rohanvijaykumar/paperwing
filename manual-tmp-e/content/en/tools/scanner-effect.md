---
title: "Scanner effect"
summary: "Make a PDF look as if it was printed and scanned, with a slight tilt, grain, blur and a yellowed tint, previewed on the page."
tools: [scanner-effect]
keywords: [scanner effect, scanned look, fake scan, look scanned, print and scan, noise, grain, tilt, photocopy, paper look]
options:
  greyscale: Turns the pages grey, like a black-and-white scan.
  border: Adds a dark edge round each page, like the shadow at the edge of a scanned sheet.
  tilt: Turns every page by this much, as if the paper went in slightly crooked. Negative values turn it the other way.
  tiltVariance: Adds a random extra tilt to each page, up to this much, so the pages aren't all crooked the same way. The preview shows only the fixed **Tilt**; the random part is different every time.
  brightness: Makes the pages lighter (above 0) or darker (below 0).
  contrast: Makes the difference between light and dark stronger (above 0) or softer (below 0).
  blur: Softens the pages slightly, as a scanner does. Small values look most real.
  noise: Adds grain, the speckles of a scanned page.
  yellowish: Gives the paper a yellowed, aged tint.
  resolution: How sharp the redrawn pages are. 150 DPI looks like a typical office scan; higher is sharper and makes a bigger file.
---

Scanner effect redraws every page as if it had been printed and scanned:
slightly crooked, a little grainy and soft, perhaps grey or yellowed. The page
shown previews the effect as you change the settings.

The result is made of pictures of the pages, so text can no longer be selected
or searched, just like a real scan.

## When to use it

- A form or office insists on a scanned document, and you want the look
  without printing and scanning.
- You need a realistic sample scan to test software or a workflow, such as
  [OCR](tool:ocr-pdf).
- You want an old-paper, photocopied look for a design.

## How to use it

1. Open the PDF.
2. Choose **Scanner effect** in **All tools** ▸ **Edit**.
3. Change the settings under **Scan settings**. The page shown updates as you
   go.
4. Click **Apply scanner effect**. Every page is redrawn, as one step that
   **Undo** {{key undo}} takes back.
5. Save the document with **Save as…** {{key saveAs}}, so you keep the
   original with its real text.

{{shot tool-scanner-effect | Scanner effect, with the page shown previewed tilted and grainy.}}

## Options

**Resolution** is under **More options**. **Reset to defaults** puts every
setting back.

{{options}}

## Limits

- Pages become pictures: text can't be selected, searched or copied
  afterwards, and links and form fields stop working.
- Every page gets the effect. There's no page range.
- Only the page shown is previewed, and without the random tilt.
- High resolutions make large files; the file is usually bigger than the
  original.

## Tips

- A little goes a long way: a tilt under 1°, some noise and a touch of blur
  look most like a real scan.
- Turn on **Greyscale** for the look of an office copier.
- Run [](tool:ocr-pdf) afterwards if the scan-look document should still be
  searchable.
- Keep the original file: use **Save as…** rather than **Save**.

## Related tools

- [](tool:adjust-colors): change brightness, contrast and colours without the scan look.
- [](tool:pdf-to-greyscale): remove colour only.
- [](tool:rasterize-pdf): turn pages into pictures without any effect.
- [](tool:ocr-pdf): make scanned pages searchable.
