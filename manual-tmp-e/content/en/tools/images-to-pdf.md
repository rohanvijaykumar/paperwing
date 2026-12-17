---
title: "Images to PDF"
summary: "Turn photos, scans and other pictures into a PDF, one page per picture, in the order you choose."
tools: [image-to-pdf, jpg-to-pdf, png-to-pdf, webp-to-pdf, bmp-to-pdf, heic-to-pdf, tiff-to-pdf, svg-to-pdf, psd-to-pdf]
keywords: [photo to pdf, picture to pdf, jpeg, jpg, png, webp, bmp, gif, heic, heif, iphone photo, tiff, tif, svg, psd, photoshop, scan to pdf, combine images]
options:
  image-to-pdf:
    files: The pictures to put in the PDF. Each one becomes a page, in the order of the list. You can mix formats (JPG, PNG, HEIC, TIFF…).
    quality:
      text: "**High (original images)** puts each picture in as it is. **Medium (balanced)** saves pictures again as JPEG at a good quality and shrinks very large ones (over 2,500 pixels on the long side). **Low (smallest file)** compresses harder and shrinks pictures to 1,500 pixels."
      when: Shown once you've added a picture.
  jpg-to-pdf:
    files: The JPG (or JPEG 2000) pictures to put in the PDF, one page each, in the order of the list.
    quality:
      text: "**High (original images)** keeps each photo exactly as it is. **Medium (balanced)** saves photos again at a good quality and shrinks very large ones (over 2,500 pixels on the long side). **Low (smallest file)** compresses harder and shrinks them to 1,500 pixels."
      when: Shown once you've added a picture.
  png-to-pdf:
    files: The PNG pictures to put in the PDF, one page each. Page order follows the list.
    quality: "**High, larger file** keeps each picture exactly as it is, transparency included. **Medium, balanced** and **Low, smaller file** save pictures again as JPEG (smaller files) and shrink large ones, to 2,500 and 1,500 pixels on the long side."
  webp-to-pdf:
    files: The WebP pictures to put in the PDF, one page each, in the order of the list.
    quality: "**High (larger file)** keeps each picture as it is. **Medium (balanced)** and **Low (smaller file)** save pictures again as JPEG and shrink large ones, to 2,500 and 1,500 pixels on the long side."
  bmp-to-pdf:
    files: The BMP pictures to put in the PDF, one page per picture, in this order. Pictures are stored without loss.
  heic-to-pdf:
    files: The HEIC or HEIF pictures (the format iPhones and many phones use) to put in the PDF, one page each, in this order.
  tiff-to-pdf:
    files: The TIFF pictures to put in the PDF. Every page of a multi-page TIFF becomes a page of the PDF.
    quality: "**High (larger file)** stores every page without loss. **Medium (balanced)** and **Low (smaller file)** store pages as JPEG, which makes a much smaller file. TIFF pages aren't shrunk."
  svg-to-pdf:
    files: The SVG drawings to put in the PDF, one page each, in the order of the list.
    quality: "**High (larger file)** keeps the drawn picture without loss. **Medium (balanced)** and **Low (smaller file)** store it as JPEG and shrink large ones, to 2,500 and 1,500 pixels."
  psd-to-pdf:
    files: The Photoshop (PSD) files to put in the PDF, one page each, in this order.
---

These tools put pictures into a PDF, one picture per page. **Images to PDF**
takes almost any picture format, mixed in one list. The tools for one format
(JPG, PNG, WebP, BMP, HEIC, TIFF, SVG, PSD) do the same for that format, some
with their own small differences, described below.

## When to use it

- You photographed receipts or pages with your phone and want one PDF to send.
- A form asks for a PDF, but you have a picture of a document.
- You want to keep a set of scans or drawings together, in order.
- You have photos from an iPhone (HEIC) that someone else can't open.

## How to use it

1. Choose **Create ▸ From images** (or [](tool:image-to-pdf) in the
   **Convert** panel tab). For one format, pick its tool under **Create PDF from**
   instead. The tool opens in a new tab.
2. Click **Add files** and choose your pictures, or drag them onto the list.
3. Put them in order with **Move up** and **Move down**. The first picture
   becomes page 1.
4. Choose a **Quality** if the tool has one. **Medium** keeps files small and
   looks good on screen.
5. Click **Convert to PDF** (**Create PDF** in PNG to PDF).
6. The PDF opens in a new tab. Check it, then save it with **Save as…**
   {{key saveAs}}.

{{shot tool-image-to-pdf | Images to PDF with three photos in the list.}}

## Options

Each tool's options are in its section below. All of them have a list of
files; most have a **Quality** setting that decides how big the PDF gets.

### Images to PDF

{{tool-card image-to-pdf}}

Takes JPG, PNG, BMP, GIF, TIFF, PNM, PGM, PBM, PPM, PAM, JXR, JPX, JP2, PSD,
SVG, HEIC and WebP pictures, mixed in one list.

{{options image-to-pdf}}

### JPG to PDF

{{tool-card jpg-to-pdf}}

Also takes JPEG 2000 pictures (.jp2, .jpx).

{{options jpg-to-pdf}}

### PNG to PDF

{{tool-card png-to-pdf}}

{{options png-to-pdf}}

### WebP to PDF

{{tool-card webp-to-pdf}}

{{options webp-to-pdf}}

### BMP to PDF

{{tool-card bmp-to-pdf}}

{{options bmp-to-pdf}}

### HEIC to PDF

{{tool-card heic-to-pdf}}

{{options heic-to-pdf}}

### TIFF to PDF

{{tool-card tiff-to-pdf}}

{{options tiff-to-pdf}}

### SVG to PDF

{{tool-card svg-to-pdf}}

Transparent areas of a drawing become white.

{{options svg-to-pdf}}

### PSD to PDF

{{tool-card psd-to-pdf}}

Uses the picture Photoshop saved with the file: the layers come out merged,
as one picture.

{{options psd-to-pdf}}

## Limits

- Each page takes the size of its picture, not a paper size such as A4. A
  big phone photo makes a big page. It looks normal on screen, and your
  printer can scale it to the paper when you print.
- Pages are pictures: there's no text to search or copy. Use
  [OCR PDF](tool:ocr-pdf) on the result if you need that.
- SVG drawings are turned into pictures, so they no longer scale up sharply
  the way the SVG did.
- At **Medium** and **Low**, pictures are saved again as JPEG, which has no
  transparency. Transparent parts of PNG or WebP pictures may come out black:
  choose **High** for logos and pictures with transparent backgrounds.
- An animated GIF gives one page, its first picture.
- PSD files: only the merged picture is used. You can't choose layers.

## Tips

- Use the **Images to PDF** tool when your pictures are in different formats:
  it takes them all in one list.
- Photos taken sideways stay sideways. Turn them afterwards with
  [](tool:rotate-pdf), or turn the pages while you view with
  **Rotate view clockwise**.
- Scanned paper looks cleaner after [](tool:scanner-effect) or
  [](tool:enhance-scan), and smaller after [](tool:compress-pdf).
- To scan straight into a PDF, use **Create ▸ From scanner**.

## Related tools

- [](tool:pdf-to-jpg) and the other image exports: the opposite direction, pages to pictures.
- [](tool:ocr-pdf): makes the text in pictures searchable.
- [](tool:compress-pdf): makes the finished PDF smaller.
- [](tool:merge-pdf): adds the new pages to another PDF.
