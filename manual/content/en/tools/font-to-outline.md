---
title: Font to outline
summary: Turn all the text in a PDF into shapes, so it looks exactly the same on every computer and printer, with no fonts needed.
tools: [font-to-outline]
keywords: [outline fonts, convert text to curves, text to shapes, vector text, missing fonts, embed fonts, print shop, press ready, font problems]
options:
  files: The open document is always converted. Add more PDFs to convert them in the same run. Each one opens converted in its own tab.
---

Font to outline redraws every letter in the document as a shape instead of
text. The pages look exactly the same, but they no longer depend on any font,
so they show and print the same everywhere. The trade-off: the text stops
being text, so it can't be selected, searched, copied or edited afterwards.

## When to use it

- A print shop asks for a file with "outlined fonts" or "text converted to
  curves".
- Letters show up wrong, as boxes or in the wrong font, on another computer
  or printer.
- You want to send a design whose lettering must look exactly as you made it.

## How to use it

1. Open the PDF.
2. Choose **Font to outline** in **All tools**, under **Optimize & repair**.
3. To convert other files too, click **Add files** under **PDFs to convert**.
4. Click **Convert to outlines**. The open document is converted in place,
   as one step that **Undo** {{key undo}} takes back. Other files you added
   open converted in their own tabs.
5. Save the result with **Save as…** {{key saveAs}}, so you keep the original
   with its real text.

## Options

{{options}}

## Limits

- Text becomes shapes: it can't be selected, searched, copied, read aloud or
  edited afterwards. Run [](tool:ocr-pdf) on the result if you need
  searchable text again, but keep the original for editing.
- The whole file is rewritten: digital signatures stop being valid, and form
  fields may stop working. Fill and sign after converting, not before.
- Colours are converted to screen colours (RGB). If your print shop needs
  CMYK colours, check with them first.
- Documents with a lot of text can get bigger, since every letter becomes a
  shape of its own.

## Tips

- Make all your text changes first, then convert as the very last step.
- Keep the original: use **Save as…** rather than **Save**.
- If the only problem is that the file is large, [](tool:compress-pdf) is the
  better choice: it keeps text as text.

## Related tools

- [](tool:rasterize-pdf): turns whole pages into pictures, not just the text.
- [](tool:pdf-to-pdfa): makes an archive copy with all fonts embedded, keeping
  real text.
- [](tool:compress-pdf): makes the file smaller and keeps the text.
- [Optimizing and repairing](page:optimize/index): the other tools in this chapter.
