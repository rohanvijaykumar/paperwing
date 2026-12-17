---
title: "Change text colour"
summary: "Turn the black or dark text of every page into another colour, such as dark blue, by redrawing the pages as pictures."
tools: [text-color]
keywords: [text colour, text color, font colour, recolour text, blue text, change ink colour]
options:
  color: The colour dark text becomes. Everything darker than a mid-grey takes this colour, including dark parts of pictures and lines.
---

Change text colour recolours the dark parts of every page, which on most pages
means the text. Black text becomes dark blue, for example. The page shown
previews the result while the tool is open.

To do this, Paperwing redraws each page as a picture. The text then looks right
but can no longer be selected, searched or copied.

## When to use it

- A copy should look different from the original at a glance, for example
  blue text for a signed copy.
- You want printed text in a colour other than black.
- A document's grey text is too faint and you want it darker or more
  colourful (pick a dark colour).

## How to use it

1. Open the PDF.
2. Choose **Change text colour** in the **Edit** panel tab, or in **All
   tools** ▸ **Edit**.
3. Pick a **Colour**. The page shown changes to preview it.
4. Click **Change text colour**. Every page is redrawn with the new colour, as
   one step that **Undo** {{key undo}} takes back.
5. Save the document with **Save as…** {{key saveAs}}, so you keep the
   original with its real text.

{{shot tool-text-color | Change text colour, with the page shown previewed in blue.}}

## Options

{{options}}

## Limits

- Pages become pictures: text can't be selected, searched or copied
  afterwards, and links and form fields stop working. Run
  [](tool:ocr-pdf) afterwards if you need searchable text.
- It changes everything dark, not only text: dark lines, borders and the dark
  parts of photos change colour too.
- Coloured or light text isn't changed.
- The file is often bigger, and text may look less sharp when you zoom in a
  long way.
- Only the page shown is previewed; flip through after applying to check the
  rest.

## Tips

- Dark colours (navy, dark green, dark red) keep text easy to read.
- To change the colour of a few words only, use [](tool:edit-pdf-text)
  instead: it keeps the text as text.
- Keep the original file: use **Save as…** rather than **Save**.

## Related tools

- [](tool:edit-pdf-text): change the colour of chosen words, keeping real text.
- [](tool:background-color): colour behind the page.
- [](tool:adjust-colors): brightness, contrast, saturation and more.
- [](tool:pdf-to-greyscale): remove colour instead.
