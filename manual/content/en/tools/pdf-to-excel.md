---
title: PDF tables to Excel or CSV
summary: Find the tables in a PDF and save them as an Excel workbook, a CSV file, or separate CSV, JSON or Markdown files.
tools: [pdf-to-excel, pdf-to-csv, extract-tables]
keywords: [tables, pdf to xlsx, pdf to xls, spreadsheet, extract table, table data, csv, json, markdown table, bank statement, invoice]
options:
  extract-tables:
    format: "The kind of file each table is saved as. **CSV** opens in any spreadsheet program. **JSON** gives each table as a list of rows, for programs and scripts. **Markdown** gives tables you can paste into Markdown documents."
---

These tools look for tables on every page of the open PDF and save what they
find:

- **PDF to Excel** puts every table in one Excel workbook (.xlsx), each on its
  own sheet.
- **PDF to CSV** puts all the tables, one after another, in one CSV file.
- **Extract PDF tables** saves each table as its own file: CSV, JSON or
  Markdown.

Only the tables are saved. Text outside tables is left out.

## When to use it

- You want to work with the numbers in a report, a price list or a statement.
- You need the rows of a table in a spreadsheet without typing them again.
- You're feeding tables from PDFs into a script or another program.

## How to use it

1. Open the PDF.
2. Choose **PDF to Excel** or **PDF to CSV** in the **Convert** panel tab,
   under **Export PDF to** (or pick **Excel (.xlsx)** or **CSV (tables)** in
   **Export to**). For separate files, choose **Extract PDF tables** in
   **All tools**, under **Organize & manage**, and choose a **Format**.
3. Click the button: **Convert to Excel**, **Convert to CSV** or
   **Extract tables**.
4. Paperwing asks where to save the file. Choose a folder and a name.

If no tables are found, Paperwing says so and saves nothing.

## Options

PDF to Excel and PDF to CSV have no options. Extract PDF tables lets you
choose the format of its files.

### PDF to Excel

{{tool-card pdf-to-excel}}

With one table, the workbook has one sheet called Table. With several, each
sheet is named after its table and page, such as "Table 2 (Page 1)".

{{options pdf-to-excel}}

### PDF to CSV

{{tool-card pdf-to-csv}}

All tables go into one file, in page order. Each table's rows follow the
previous table's.

{{options pdf-to-csv}}

### Extract PDF tables

{{tool-card extract-tables}}

One table is saved as one file (named after the PDF, ending in "_table").
Several tables come in one ZIP file, one file per table, named by page and
table number.

{{options extract-tables}}

## Limits

- Tables are found from the lines and the way text lines up on the page.
  Tables without lines, or with merged cells, may be split, joined or missed.
- Everything comes out as text: numbers and dates aren't recognized as
  numbers, and no formulas or formatting are kept. Set the column types in
  your spreadsheet program afterwards.
- A table that runs over several pages comes out as one table per page.
- Scanned pages have no text, so no tables are found. Run
  [OCR PDF](tool:ocr-pdf) first.
- Only the open document is read: these tools don't take extra PDFs.

## Tips

- If the tables come out messy, try [](tool:pdf-to-word): Word keeps table
  layouts differently, and you can copy a table from there.
- For a CSV file of one table per file, use **Extract PDF tables**; for a
  single file to open in a spreadsheet, **PDF to CSV**.

## Related tools

- [](tool:pdf-to-word): the whole document, tables included, as Word.
- [](tool:pdf-to-markdown): text and tables as Markdown.
- [](tool:excel-to-pdf): the opposite direction.
- [](tool:csv-to-pdf): a CSV file as a table in a PDF.
