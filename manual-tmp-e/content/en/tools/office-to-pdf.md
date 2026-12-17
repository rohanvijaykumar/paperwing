---
title: "Office documents to PDF"
summary: "Turn Word, Excel, PowerPoint, OpenDocument and RTF files into PDFs, on your computer, with no Office program needed."
tools: [word-to-pdf, excel-to-pdf, powerpoint-to-pdf, odt-to-pdf, ods-to-pdf, odp-to-pdf, odg-to-pdf, rtf-to-pdf, pages-to-pdf, pub-to-pdf, vsd-to-pdf, wpd-to-pdf, wps-to-pdf]
keywords: [word, docx, doc, excel, xlsx, xls, spreadsheet, powerpoint, pptx, ppt, slides, presentation, opendocument, odt, ods, odp, odg, rtf, pages, publisher, visio, wordperfect, works, wps, office to pdf]
options:
  word-to-pdf:
    files: The documents to convert (DOCX, DOC, ODT or RTF). Each one becomes its own PDF.
  excel-to-pdf:
    files: The spreadsheets to convert (XLSX, XLS, ODS or CSV). Each one becomes its own PDF, with every sheet in it.
  powerpoint-to-pdf:
    files: The presentations to convert (PPTX, PPT or ODP). Each one becomes its own PDF, one page per slide.
  odt-to-pdf:
    files: The OpenDocument text files to convert. Each one becomes its own PDF.
  ods-to-pdf:
    files: The OpenDocument spreadsheets to convert. Each one becomes its own PDF.
  odp-to-pdf:
    files: The OpenDocument presentations to convert. Each one becomes its own PDF, one page per slide.
  odg-to-pdf:
    files: The OpenDocument drawings to convert. Each one becomes its own PDF.
  rtf-to-pdf:
    files: The RTF documents to convert. Each one becomes its own PDF.
  pages-to-pdf:
    files: The Pages documents to convert. Only files saved by Pages '09 or earlier can be converted (see Limits).
  pub-to-pdf:
    files: The Publisher files to convert. At present this always fails (see Limits).
  vsd-to-pdf:
    files: The Visio drawings to convert (VSD or VSDX). At present this always fails (see Limits).
  wpd-to-pdf:
    files: The WordPerfect documents to convert. At present this always fails (see Limits).
  wps-to-pdf:
    files: The Works documents (.wps) to convert. At present this always fails (see Limits).
---

These tools turn Office documents into PDFs: Word, Excel and PowerPoint files,
their OpenDocument cousins (ODT, ODS, ODP, ODG) and RTF. You don't need any
Office program installed. Paperwing converts the files itself, with its
[Office conversion engine](page:converting/index#office-engine), and your
files never leave your computer.

All these tools work the same way: add files, click **Convert to PDF**, and
each file comes back as a PDF in its own tab.

## When to use it

- You need to send a document as a PDF so it looks the same for everyone.
- A website or form only accepts PDFs, and you have a Word or Excel file.
- You want to read, comment on or sign a document someone sent you in an
  Office format.
- You have a folder of old documents to keep as PDFs (for many files, see
  [Batch actions](tool:pdf-workflow)).

## How to use it

1. Choose **Create ▸ From Word**, **From Excel** or **From PowerPoint**. For
   the other formats, choose the tool in the **Convert** panel tab, under
   **Create PDF from**. The tool opens in a new tab.
2. Click **Add files** and pick your documents, or drag them onto the list.
3. Click **Convert to PDF**.
4. The first time, Paperwing downloads the Office conversion engine (about
   75 MB, once). A message at the bottom of the window shows its progress.
5. Each document opens as a PDF in a new tab. Check it, then save it with
   **Save as…** {{key saveAs}}.

{{shot tool-word-to-pdf | Word to PDF with two documents in the list.}}

::: note The first conversion takes longer
The engine is downloaded once and then kept on your computer, so later
conversions start faster and work without an internet connection. Starting
the engine still takes a few seconds the first time you convert something
after opening Paperwing.
:::

## Options

These tools have one option each: the list of files to convert. Each tool's
section below says which file types it takes.

### Word to PDF

{{tool-card word-to-pdf}}

{{options word-to-pdf}}

### Excel to PDF

{{tool-card excel-to-pdf}}

Every sheet is converted, following the page setup saved in the workbook
(print area, orientation, scaling). A wide sheet with no page setup is split
across several pages.

{{options excel-to-pdf}}

### PowerPoint to PDF

{{tool-card powerpoint-to-pdf}}

{{options powerpoint-to-pdf}}

### ODT to PDF

{{tool-card odt-to-pdf}}

{{options odt-to-pdf}}

### ODS to PDF

{{tool-card ods-to-pdf}}

{{options ods-to-pdf}}

### ODP to PDF

{{tool-card odp-to-pdf}}

{{options odp-to-pdf}}

### ODG to PDF

{{tool-card odg-to-pdf}}

{{options odg-to-pdf}}

### RTF to PDF

{{tool-card rtf-to-pdf}}

{{options rtf-to-pdf}}

### Pages to PDF

{{tool-card pages-to-pdf}}

Files saved by Pages '09 and earlier carry a PDF of the document that Pages
made itself, and that's what you get. Files from Pages 5 or later (2013
onwards) can't be read: Paperwing says so, and you can export them to PDF in
Pages instead.

{{options pages-to-pdf}}

### PUB to PDF

{{tool-card pub-to-pdf}}

{{options pub-to-pdf}}

### VSD to PDF

{{tool-card vsd-to-pdf}}

{{options vsd-to-pdf}}

### WPD to PDF

{{tool-card wpd-to-pdf}}

{{options wpd-to-pdf}}

### WPS to PDF

{{tool-card wps-to-pdf}}

{{options wps-to-pdf}}

## Limits

- **PUB to PDF**, **VSD to PDF**, **WPD to PDF** and **WPS to PDF** can't
  convert anything yet. The Office engine Paperwing uses doesn't have readers
  for Publisher, Visio, WordPerfect or Works files, so Paperwing tells you the
  file can't be converted. Save the file as a PDF, or in a format listed
  above, in the program that made it.
- Pages files from Pages 5 or later can't be converted (see
  [Pages to PDF](#pages-to-pdf)).
- Password-protected documents can't be opened. Remove the password in the
  program that made the file first.
- The converters take the file types listed for each one. Macro-enabled and
  template files (.docm, .dotx, .xlsm, .xltx, .pptm, .potx), slide shows
  (.ppsx) and binary workbooks (.xlsb) aren't accepted: save them as a normal
  document first.
- The engine has its own fonts and doesn't use the fonts installed on your
  computer. A missing font is replaced with a similar one, so lines and pages
  can break in different places.
- Complex layouts (text boxes, SmartArt, some charts, unusual tables) may look
  a little different from the original. Always check the result.
- Macros never run.

## Tips

- If the layout matters (a CV, a brochure), compare the PDF with the original
  before you send it.
- For a CSV file, [CSV to PDF](tool:csv-to-pdf) makes a quick, tidy table,
  while **Excel to PDF** lays it out as a spreadsheet would print.
- To convert many documents at once, or a whole folder, use
  [Batch actions](tool:pdf-workflow).
- To join the converted PDFs into one, use [](tool:merge-pdf).

## Related tools

- [](tool:pdf-to-word): the opposite direction, PDF to an editable Word file.
- [](tool:pdf-to-excel): tables in a PDF to an Excel workbook.
- [](tool:merge-pdf): combines the converted PDFs.
- [](tool:pdf-to-pdfa): makes an archive copy of the converted PDF.
