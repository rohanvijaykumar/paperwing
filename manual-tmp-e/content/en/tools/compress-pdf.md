---
title: "Compress a PDF"
summary: "Make a PDF smaller so it's easier to email, upload or store, while text, links and forms keep working."
tools: [compress-pdf]
keywords: [shrink, smaller, file size, reduce size, email attachment, optimize, downsample images]
options:
  files: Add more PDFs to compress them in the same run. The open document is always compressed first.
  target: Pick the largest size the result may be. Paperwing tries qualities until the file fits, and keeps the best one that does. **None** just uses the **Level** below.
  size: The size the result has to fit in, when **Target size** is **Custom**.
  unit: Whether **Size** is in kilobytes (**KB**) or megabytes (**MB**).
  level: How hard to compress. **Medium** suits most documents. **Low** keeps images sharper, **High** makes the smallest file, and **Lossless** never changes how anything looks. Changing any option under **More options** moves this to **Custom**.
  override: Lets the tool compress a PDF that has a digital signature (the signature is removed, because the file changes) and lets **Rasterize pages** turn pages with text into pictures.
  imageQuality: How much detail photos keep when they're saved again, from 20 (smallest) to 100 (best).
  maxDpi: Pictures sharper than this are made smaller. 150 DPI looks fine on screen; choose 300 DPI if the PDF will be printed.
  forceDownsample: Resamples every picture to the maximum resolution, even when that saves little.
  grayscale: Turns colour pictures into shades of grey, which saves space.
  reduceColor: Stores pictures with only a few colours (charts, logos) in a simpler way.
  clipImages: Removes the parts of pictures that are cropped out of view on the page.
  removeAlternates: Removes the extra versions of pictures some PDFs keep for printing.
  flattenIcc: Replaces large colour profiles with simple ones. Colours may shift very slightly.
  preferJpx: Uses JPEG 2000 for photos where it gives a smaller file.
  lossless: Keeps every picture exactly as it is. Only the PDF's structure is tidied, so the saving is smaller.
  subsetFonts: Keeps only the letters each font actually uses.
  mergeFonts: Stores a font that's embedded several times only once.
  removeStandardFonts: Leaves out common fonts (such as Helvetica and Times) that every PDF app already has.
  unembedAliasedFonts: Leaves out fonts that look the same as a standard font.
  removeAnnots: Turns comments and markups into part of the page, so they can't be changed any more.
  flattenForms: Turns form fields into plain text on the page. They can't be filled in afterwards.
  flattenLinks: Removes links. Their text stays.
  removeThumbnails: Removes the small page pictures some PDFs store. Paperwing makes its own.
  removeAppData: Removes private data other programs saved in the file.
  removeThreads: Removes article threads (the reading order some magazines use).
  removeSpiderInfo: Removes what a web browser saved when it captured a page as PDF.
  removeStructTree: Removes the tags that screen readers use to read the document in order. Leave it off if anyone may use a screen reader.
  removeOutputIntents: Removes the printing colour settings. Leave it off for PDFs sent to a print shop.
  rasterizePages: Turns each page into a picture. Use it for scans; pages with real text are left alone unless **Override content protection** is on.
  rasterizeDpi: How sharp the page pictures are.
  rasterizeQuality: How much detail the page pictures keep.
  preserveConformance: Keeps the PDF/A label on archive PDFs, so they still pass PDF/A checks.
  brotli: Uses a newer, stronger compression. Older PDF readers can't open the result, so only use it when you know who will read it.
---

Compress a PDF makes the open document smaller. It saves photos again at a
sensible quality, keeps only the parts of fonts the document uses, and removes
data nobody sees. Text stays text: you can still search, copy and fill it in.

## When to use it

- An email or website won't take the file because it's too big.
- A scanned document is many megabytes and you want to keep it smaller.
- You need the file to be under a set size, such as 2 MB for an online form.

## How to use it

1. Open the PDF you want to make smaller.
2. Choose **Compress a PDF** in **All tools**, or search for "compress".
3. Leave **Level** on **Medium (recommended)**, or choose a **Target size** if
   the file has to fit a limit.
4. Click **Compress**.
5. The smaller copy opens in a new tab. Check that it looks right, then save it
   with **Save as…** {{key saveAs}}. Your original file isn't changed.

{{shot tool-compress | Compress a PDF beside the document. More options shows every setting.}}

::: tip Compress several files at once
Use **PDFs to compress** to add more files. Each one is compressed with the same
settings and opens in its own tab. To compress whole folders, use
[Batch actions](tool:pdf-workflow).
:::

## Options

The first options are all most people need. **More options** opens every
setting the levels use; changing one switches **Level** to **Custom**.

{{options}}

## Limits

- A PDF that's mostly text is often already small, and may shrink only a
  little.
- A PDF with a digital signature is skipped unless **Override content
  protection** is on, because compressing changes the file and breaks the
  signature.
- A **Target size** that's too small for the content can't be reached. The
  tool then gives you the smallest file it could make.
- Files compressed with **Brotli (PDF 2.0)** open only in newer PDF apps.

## Tips

- Compare the size before and after in the tab's tooltip, or with
  **Document properties** {{key properties}}.
- For scans, run [OCR PDF](tool:ocr-pdf) first if you want searchable text,
  then compress.
- If pictures look blurry, try **Low (best quality)** or set **Maximum
  resolution** to **300 DPI**.

## Related tools

- [Optimizing and repairing](page:optimize/index): the other tools for file size and damaged files.
- [](tool:rasterize-pdf): turns pages into pictures.
- [](tool:pdf-to-greyscale): removes colour from the whole document.
- [](tool:linearize-pdf): makes large PDFs open faster on the web.
