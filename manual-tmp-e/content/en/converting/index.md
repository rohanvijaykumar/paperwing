---
title: "Converting to and from PDF"
summary: "Make PDFs from pictures, Office documents, e-books, text and email, and turn PDFs into Word, Excel, text or images."
keywords: [convert, conversion, create pdf, make a pdf, export, save as word, file formats, office documents, change format]
---

Paperwing converts files in both directions. It makes PDFs from pictures,
Office documents, e-books, plain text, Markdown, data files and emails, and it
exports PDFs to Word, Excel, text, Markdown, images and more. Everything
happens on your computer: your files are never uploaded anywhere.

## Make a PDF from another file

The quickest way is the **Create** button at the top of the window. Its menu
has the formats people use most:

- **From scanner** (when a scanner can be used: see [Scanning and OCR](page:scanning/index))
- **From images**, **From Word**, **From Excel**, **From PowerPoint**
- **From text**, **From Markdown**, **From email**
- **More formats…** opens **All tools** with every "to PDF" tool listed.

{{shot menu-create | The Create menu. More formats… lists every converter.}}

You can also open the Create menu with **Menu ▸ Create PDF** or {{key create}}.

1. Choose a format in the **Create** menu (or a tool in the **Convert** panel
   tab, under **Create PDF from**).
2. The converter opens in a new tab of its own. Click **Add files** and pick
   your files, or drag them onto the list.
3. Check the order of the files with **Move up** and **Move down** where it
   matters (for example, pictures that become pages).
4. Click the converter's button (usually **Convert to PDF**).
5. The new PDF opens in a new tab. It isn't saved yet: save it with
   **Save as…** {{key saveAs}}.

::: tip Drop a file on the window
Drag a file that isn't a PDF (a photo, a Word document, an email…) onto
Paperwing's window, and Paperwing opens the converter that reads it. Check
that your file is in the converter's list (add it with **Add files** if it
isn't), then convert. If you drop several files, the first one decides which
converter opens, so drop files of one kind at a time.
:::

When a converter makes several PDFs (for example, one per email), each one
opens in its own tab. After 12 tabs, the rest are saved as files instead.

## Turn a PDF into another format

Open the PDF, then choose a format in the **Convert** panel tab, under
**Export PDF to**, or choose **Export a PDF** in **All tools**. Every export
tool has an **Export to** list at the top of its panel, so you can switch
format without going back. Exports are saved as files: Paperwing asks where to
save each one. See [Export a PDF](page:converting/export) for the formats and
how they work.

{{shot convert-panel | The Convert panel tab: Export PDF to and Create PDF from.}}

## The Office conversion engine {#office-engine}

Word, Excel, PowerPoint, OpenDocument and RTF files are converted by an
open-source office engine that runs inside Paperwing. It's large (about
75 MB), so it isn't part of the installer:

- The first time you use one of these converters, Paperwing downloads the
  engine from Paperwing's releases on GitHub. A message at the bottom of the
  window shows "Downloading the Office conversion engine (one time)…" and how
  far it has got.
- The download is checked before it's used: a file that doesn't match exactly
  is thrown away.
- The engine is kept on your computer. After that, Office conversions work
  without an internet connection, and they start faster.
- It's downloaded again only when a Paperwing update brings a newer engine.
  Old copies are removed.

If the download fails, Paperwing says "Couldn't download the Office conversion
engine". Check your internet connection and try the tool again.

::: privacy Only the engine is downloaded
Your documents never leave your computer. The download only fetches the
engine's own files.
:::

## What conversions can and can't do

A PDF is a fixed picture of pages. Other formats flow, reflow or don't have
pages at all, so a conversion is never perfect in every detail. Good to know
before you start:

- *Layout.* Simple documents convert well. Complex layouts (text boxes,
  columns, unusual tables, SmartArt, charts) can move a little or look
  different. Always check the result.
- *Fonts.* The Office engine uses its own built-in fonts, not the fonts
  installed on your computer. A font it doesn't have is replaced with a
  similar one, which can change line breaks and the number of pages.
- *Exporting from PDF.* A PDF doesn't store paragraphs, columns or tables,
  only where each letter sits. Paperwing works out the structure again, so a
  Word or Excel file made from a PDF needs tidying more often than not.
- *Scanned pages* are pictures. Exporting them to Word, Excel or text gives
  you little or no text. Run [OCR PDF](tool:ocr-pdf) first.

Formats Paperwing can't convert (yet):

| Format | What happens |
| --- | --- |
| Visio (.vsd, .vsdx), WordPerfect (.wpd), Works (.wps), Publisher (.pub) | The converters are listed, but the Office engine has no reader for these formats yet. Paperwing says the file can't be converted. |
| Pages files from Pages 5 or later (2013 onwards) | Can't be read. Export them to PDF in Pages instead. Older Pages files convert. |
| Password-protected Office files | Can't be opened by the engine. Remove the password in the program that made the file first. |
| Word, Excel and PowerPoint variants such as .docm, .dotx, .xlsm, .xlsb, .pptm and .ppsx | The converters don't take them. Save the file as .docx, .xlsx or .pptx first. |
| E-books with copy protection (DRM) | Can't be read. |

Macros and scripts in documents never run. The PDF shows the document as it
was last saved.

## In this chapter

{{chapter-pages}}
