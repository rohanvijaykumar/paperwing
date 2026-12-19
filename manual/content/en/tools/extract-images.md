---
title: Extract images
summary: Save the photos, logos and other pictures inside a PDF as separate image files, at the quality they were put in.
tools: [extract-images]
keywords: [save pictures, get images, export photos, images from pdf, logo, pull images, image gallery]
options:
  files: The open document is always searched. Add more PDFs to take their pictures too. Locked PDFs ask for their password first; skipped ones are named in the result.
---

Extract images finds every picture stored inside the open PDF (and any other
PDFs you add) and lets you save them as files. Unlike
[PDF to images](page:tools/pdf-to-images), it doesn't take a picture of whole
pages: it gives you each photo or logo itself, in the format and size it was
stored in.

## When to use it

- You want a photo from a brochure or report, at its full quality.
- You need a logo or an illustration from a PDF for another document.
- You want all the pictures of a document in a folder.

## How to use it

1. Open the PDF.
2. Choose **Extract images** in the **Convert** panel tab, under
   **Export PDF to** (or **Images in the PDF (extract)** in **Export to**).
3. To take pictures from other PDFs too, click **Add files**.
4. Click **Extract images**.
5. The panel says how many pictures it found. Click **Show images** to see
   them all in a gallery over the document.
6. In the gallery, save one picture with the save button on its card, or all
   of them with **Download all (ZIP)**. Paperwing asks where to save.
7. Close the gallery to go back to the document.

{{shot tool-extract-images | The Extracted images gallery, with a save button on each picture.}}

## Options

{{options}}

## Limits

- Pictures are saved in the format the PDF stores them in (often JPG or PNG,
  sometimes JPEG 2000 or other formats). A few formats can't be previewed in
  the gallery and show "No preview", but they're still saved.
- Things drawn with lines and shapes (charts, many logos) aren't pictures, so
  they aren't found. Use [](tool:pdf-to-svg) or [](tool:pdf-to-png) for those.
- Scanned pages are one big picture each: you get the whole scanned page.
- A picture used on several pages may be saved more than once, and pictures
  are named by number (image_1, image_2…), not by what they show.
- Transparency stored beside a picture (a soft edge, a cut-out) isn't
  applied: the picture may come out with a plain background.

## Tips

- If a picture is cropped on the page, the extracted file is the whole
  picture as it was put in, often bigger than what you see.
- To save just one area of a page as a picture, use [](tool:pdf-to-png) on a
  copy of the page made with [](tool:extract-pages), then crop it in an image
  program.

## Related tools

- [](tool:pdf-to-jpg): whole pages as pictures.
- [](tool:pdf-to-svg): pages as sharp drawings, charts and logos included.
- [](tool:image-to-pdf): the opposite direction.
- [](tool:compress-pdf): makes the pictures inside the PDF smaller.
