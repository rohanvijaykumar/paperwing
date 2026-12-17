---
title: Export a PDF
summary: Save the open PDF as a Word, Excel, text, Markdown or JSON file, as pictures, or as a comic archive, from one place.
keywords: [export, save as, convert pdf, pdf to word, pdf to excel, pdf to image, pdf to text, change format, export to]
---

**Export a PDF** turns the open PDF into another kind of file. All the export
tools share one panel heading: an **Export to** list at the top, where you pick
the format. Change it, and the panel switches to that format's options at once.

## Export the open PDF

1. Open the PDF.
2. Choose **Export a PDF** in **All tools**, or a format in the **Convert**
   panel tab, under **Export PDF to**.
3. In **Export to**, pick the format you want.
4. Set the format's options, if it has any.
5. Click the button at the bottom of the panel (for example
   **Convert to Word**).
6. Paperwing asks where to save the file. Choose a folder and a name, and
   click Save.

{{shot tool-pdf-to-word | Export a PDF, with the Export to list at the top of the panel.}}

Paperwing remembers the format you used last. The next time you choose
**Export a PDF**, it opens with that format (Word the very first time).

::: note Exports are saved as files
An export doesn't change your PDF, and it doesn't open in a tab: the new
file is saved where you choose. (The one exception is **Greyscale PDF**, which
changes the open document, with Undo.) When an export makes several files (one picture
per page, for example), they come packed in one ZIP file. A ZIP with a single
file in it is saved as that file.
:::

## The formats

The **Export to** list groups the formats by kind.

### Documents

| In the list | Makes | See |
| --- | --- | --- |
| Word (.docx) | An editable Word document | [](tool:pdf-to-word) |
| Excel (.xlsx) | A workbook with the tables found in the PDF | [](tool:pdf-to-excel) |
| CSV (tables) | A CSV file with the tables found in the PDF | [](tool:pdf-to-csv) |
| Text (.txt) | The PDF's text as plain text | [](tool:pdf-to-text) |
| Markdown (.md) | The text, headings, lists and tables as Markdown | [](tool:pdf-to-markdown) |
| JSON | The PDF's full inner structure, as JSON | [](tool:pdf-to-json) |

### Images

| In the list | Makes | See |
| --- | --- | --- |
| JPG, PNG, WebP, BMP, TIFF | One picture per page, in that format | [PDF to images](page:tools/pdf-to-images) |
| SVG | One drawing per page, which scales without getting blurry | [](tool:pdf-to-svg) |
| Images in the PDF (extract) | The pictures inside the PDF, as they were put in | [](tool:extract-images) |

### Other

| In the list | Makes | See |
| --- | --- | --- |
| Comic book (.cbz) | A comic archive for comic-reader apps | [](tool:pdf-to-cbz) |
| Greyscale PDF | Turns the open PDF itself into shades of grey (you can Undo it) | [](tool:pdf-to-greyscale) |
| For AI tools (LlamaIndex JSON) | The text and details, ready for AI tools | [](tool:prepare-pdf-for-ai) |

## Several PDFs at once

Many export formats let you add more PDFs to the list at the top of the panel
(**PDFs to convert**, for example): each one is exported with the same
settings. To export whole folders, use [Batch actions](tool:pdf-workflow).

## Good to know

- Exports work on the document as it is now, with your unsaved changes.
- Exporting to Word, Excel, CSV, text or Markdown reads the PDF's text. A
  scanned page is a picture with no text: run [OCR PDF](tool:ocr-pdf) first.
- A PDF stores where each letter sits, not paragraphs and tables. Paperwing
  works the structure out again, so expect some tidying in Word and Excel.

## Related pages

- [Converting to and from PDF](page:converting/index): the whole chapter, and what conversions can't do.
- [](tool:pdf-to-word): the most used export, in detail.
- [PDF to images](page:tools/pdf-to-images): pages as pictures.
