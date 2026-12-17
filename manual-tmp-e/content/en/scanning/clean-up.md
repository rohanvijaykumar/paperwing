---
title: "Cleaning up scans"
summary: "What each clean-up setting in the scan window does: straighten, crop, whiten the paper, remove specks, shadows and blank pages, sharpen text and turn pages."
keywords: [clean up scan, straighten, deskew, crooked scan, auto crop, crop to paper, remove background, whiten paper, grey background, despeckle, dust, specks, remove blank pages, blank page, edge shadow, book scan, descreen, moiré, sharpen text, auto rotate, upside down]
---

Paperwing cleans up each page as it comes off the scanner, before you see it
under **Pages**. The settings are in the **Clean-up** group of the
[scan window](tool:scanner): click **Clean-up** to open it. They're saved
with the [preset](page:tools/scanner#presets) you're using.

Clean-up only changes the scanned pictures, never your paper or anything
else in a PDF. To clean up a PDF scanned earlier, use
[Enhance scanned pages](tool:enhance-scan), which has most of the same
settings.

## The settings

### Deskew (straighten crooked pages)

*On to start with.* Pages that went in at a slight angle come out level.
Paperwing looks for the lines of text, works out how far they slope (up to
15° either way) and turns the page once to straighten them. The corners this
uncovers are filled with the colour of the paper. Pages without clear lines
of text, such as photos, are left as they are. If your scanner can straighten
pages itself, Paperwing asks it to instead.

### Auto-crop to the page edges

Cuts away the dark or grey border around the paper: the scanner's lid or the
feeder's background. Use it for paper smaller than the glass, such as
receipts and cards. It's switched on by itself when you choose
**Auto-detect** paper size and the scanner can't find the paper's edges on
its own.

### Background removal

Makes the paper white and evens it out, so pages scanned from yellowed,
grey or recycled paper look clean and the file gets smaller.

| Level | What it does |
|---|---|
| **Off** | The paper stays as it was scanned. |
| **Low** | Lightens the whole page evenly so the paper is white. |
| **Medium** | Whitens each part of the page on its own, for paper that's uneven, creased or darker at one end. |
| **High** | Like **Medium**, stronger: faint marks go too, and dark text gets darker. |

### Descreen (printed photos, magazines)

Pictures in magazines, newspapers and brochures are printed as a fine
pattern of dots, which can show as ripples or a checked pattern in a scan.
**Descreen** blurs that pattern away very slightly. Leave it off for text
documents: it softens fine print.

### Text sharpening

Makes the edges of letters crisper, without making the paper grainy:
**Low**, **Medium** or **High**. Useful for faint or blurry print and for
scans that will be read with [OCR](glossary:ocr).

### Despeckle (remove stray dots)

Removes tiny specks of dust, dirt and noise. Only specks with nothing else
nearby go, so the dots on i's and full stops stay. It's on in the
**Black and white document** preset, where specks show most.

### Remove blank pages

Leaves blank pages out of the PDF: the empty backs of pages scanned with
**Both sides**, or separator sheets. Blank pages aren't deleted, only marked
**Blank** under **Pages**, so you can click **Keep** on any you want after
all. Paperwing ignores a narrow margin around the edge of each page when it
decides, so punched holes and edge shadows don't count as content.

**Sensitivity** (from 0 to 100, 50 to start with) sets how little may be on
a page for it to count as blank. At 50, a page with a few words on it is
kept. Turn it up to also leave out pages with just a line or two, or down if
pages with faint writing are being left out.

If your network scanner can skip blank pages itself, Paperwing asks it to as
well. Pages the scanner skips never reach Paperwing, so they can't be kept.

### Remove edge shadows

Whitens the dark bands along the edges of a page: the shadow of a book's
spine, or of a lid that didn't close over thick paper.

### Auto-rotate pages (finds upside-down text)

Turns pages that went in upside down or sideways. Paperwing reads each page
the four ways round and keeps the way the text reads best. It reads English
text, so pages in other scripts may not be turned.

### Rotate all pages

Turns every page by the same amount: **90° clockwise**, **180°** or
**90° counterclockwise**. Use it when a whole stack went in sideways. It's
done after everything else.

## Settings in the Image group that change the picture

These are in **Image**, but Paperwing applies them after the scan, along with
the clean-up:

- **Brightness** and **Contrast**: lighter or darker, more or less contrast.
  You see the change on the preview at once.
- **Colour mode**: with **Autodetect**, Paperwing scans in colour, then keeps
  each page in colour only if it has colour on it. A page of text becomes
  black and white, a page with grey pictures becomes greyscale. With
  **Black and white**, **Threshold** sets how dark a dot has to be to become
  black.

## In what order

Paperwing cleans up each page in this order: brightness and contrast, edge
shadows, blank page check, descreen, deskew, auto-crop, colour, background
removal, text sharpening, despeckle, black and white, then flipping backs,
auto-rotate and **Rotate all pages**.

## Tips

- For most documents, the defaults are enough: **Deskew (straighten crooked
  pages)** on and nothing else.
- Old or yellowed paper: **Background removal** at **Medium**.
- Book pages: **Remove edge shadows**, plus **Background removal**.
- A stack with blank backs: scan with **Both sides** and tick **Remove blank
  pages**.
- A setting made things worse? Change it and use the page's rescan button to
  try again on just that page.

## Related pages

- [](tool:scanner): the scan window in full.
- [](tool:enhance-scan): the same clean-up for a PDF scanned earlier.
- [](tool:deskew-pdf): straighten the pages of any PDF.
- [](tool:remove-blank-pages): remove blank pages from any PDF.
