---
title: "Adjust colours"
summary: "Change the brightness, contrast, saturation, hue, warmth and more of every page, watching the result on the pages as you move the sliders."
tools: [adjust-colors]
keywords: [adjust colours, adjust colors, brightness, contrast, saturation, hue, temperature, warmth, tint, gamma, sepia, lighten, darken, faded scan, colour correction]
options:
  brightness: Makes the pages lighter (above 0) or darker (below 0).
  contrast: Makes the difference between light and dark stronger (above 0) or softer (below 0). Raising it helps faded text stand out.
  saturation: Makes colours stronger (above 0) or duller (below 0). −100 removes colour completely.
  hue: Shifts every colour round the colour wheel by this many degrees, so red becomes orange, then yellow, and so on. 0 and 360 leave colours as they are.
  temperature: Makes the pages warmer, more orange (above 0), or cooler, more blue (below 0).
  tint: Moves colours towards magenta (above 0) or green (below 0), to correct a colour cast.
  gamma: Lightens (above 1) or darkens (below 1) the middle tones while leaving pure black and white alone.
  sepia: Gives the pages a brown, old-photo look. 100 is full sepia.
---

Adjust colours works like the colour controls of a photo app, for whole PDF
pages. Move a slider and the pages update straight away, so you can see the
result before you apply it. It's useful for brightening a dark scan, making
faded text stand out, or correcting a colour cast.

To change the colours, Paperwing redraws each page as a picture: text can no
longer be selected or searched afterwards.

## When to use it

- A scanned or photographed document is too dark, too light or washed out.
- A scan has a yellow or blue cast you want to remove.
- Faded text needs more contrast to be readable or to print well.
- You want a sepia or muted look for a design.

## How to use it

1. Open the PDF.
2. Choose **Adjust colours** in **All tools** ▸ **Edit**.
3. Move the sliders. The pages shown update as you go.
4. Not happy? Click **Reset to defaults** to start again.
5. Click **Adjust colours**. Every page is redrawn with the new colours, as one
   step that **Undo** {{key undo}} takes back.
6. Save the document with **Save as…** {{key saveAs}}, so you keep the
   original with its real text.

{{shot tool-adjust-colors | Adjust colours, with the sliders on the left and the pages previewed.}}

## Options

All sliders start at no change: 0, or 1 for **Gamma**.

{{options}}

## Limits

- Pages become pictures: text can't be selected, searched or copied
  afterwards, and links and form fields stop working. Run [](tool:ocr-pdf)
  afterwards if you need searchable text.
- Every page gets the same adjustment. There's no page range.
- The file may get bigger, and text may look less sharp when you zoom in a long
  way.

## Tips

- Change one slider at a time: **Contrast** first for faded scans, then
  **Brightness**.
- A small **Gamma** change (0.8 to 1.2) often fixes a page that looks too dark
  or too light without losing detail.
- For scans, [](tool:enhance-scan) cleans them up
  (straightening, removing the background) and keeps the text recognizable.
- Keep the original file: use **Save as…** rather than **Save**.

## Related tools

- [](tool:pdf-to-greyscale): remove all colour.
- [](tool:invert-colors): swap light and dark.
- [](tool:scanner-effect): make a PDF look scanned.
- [](tool:text-color): recolour the text.
