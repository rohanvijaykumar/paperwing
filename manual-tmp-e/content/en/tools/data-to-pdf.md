---
title: "CSV, JSON and XML to PDF"
summary: "Turn CSV and XML data into readable tables in a PDF, and rebuild a PDF from a JSON file made by PDF to JSON."
tools: [csv-to-pdf, json-to-pdf, xml-to-pdf]
keywords: [csv, comma separated, spreadsheet data, table, json, xml, data to pdf, export data]
options:
  csv-to-pdf:
    files: The CSV files to convert. Each file becomes its own PDF, a table whose first row is the header.
  json-to-pdf:
    files: The JSON files to turn back into PDFs. Each file becomes its own PDF. Only files made by PDF to JSON work.
  xml-to-pdf:
    files: The XML files to convert. Each file becomes its own PDF, with the data laid out as tables.
---

These tools make PDFs from data files:

- **CSV to PDF** lays out a CSV file (rows of values separated by commas,
  semicolons or tabs) as a striped table, on landscape A4 pages.
- **XML to PDF** lays out an XML file as tables, one for each kind of repeated
  item, under a title taken from the file.
- **JSON to PDF** is different: it rebuilds a PDF from a JSON file that
  [](tool:pdf-to-json) made. It doesn't lay out other JSON data.

## When to use it

- You exported a list (contacts, orders, results) as CSV and want a PDF to
  print or send.
- You have an XML export and want a readable overview of it.
- You saved a PDF as JSON with PDF to JSON, changed it with a script, and want
  the PDF back.

## How to use it

1. Choose the tool in the **Convert** panel tab, under **Create PDF from**:
   [](tool:csv-to-pdf), [](tool:xml-to-pdf) or [](tool:json-to-pdf). It opens
   in a new tab.
2. Click **Add files** and choose your files, or drag them onto the list.
3. Click **Convert to PDF**.
4. Each file opens as a PDF in its own tab. Check it, then save it with
   **Save as…** {{key saveAs}}.

## Options

These tools have one option each: the files to convert. The look of the
tables is fixed.

### CSV to PDF

{{tool-card csv-to-pdf}}

Empty rows are left out. The table carries on over as many pages as it needs.

{{options csv-to-pdf}}

### JSON to PDF

{{tool-card json-to-pdf}}

{{options json-to-pdf}}

### XML to PDF

{{tool-card xml-to-pdf}}

The items directly inside the file's top element are grouped by name; each
group becomes a table, with a column for each value the items have. A file
with no repeated items is shown as a two-column table of names and values.

{{options xml-to-pdf}}

## Limits

- The tables use a standard PDF font, which has Western European letters only.
  Text in other alphabets (Greek, Cyrillic, Arabic, Chinese…) doesn't show
  correctly.
- CSV: each column is as wide as its longest value, so a file with many or
  very long columns can run off the right edge of the page. Open such files
  in [Excel to PDF](tool:excel-to-pdf), which follows spreadsheet page setup,
  or remove columns first.
- XML: attributes (values written inside a tag, like `id="7"`) aren't shown,
  and values nested deeper than one level are shown as text in one cell.
- JSON to PDF reads only JSON made by [](tool:pdf-to-json). Any other JSON
  file is refused with a message saying so.

## Tips

- To control fonts, page size and layout of a table, put the data in a
  spreadsheet program and save it as a PDF there, or use
  [Excel to PDF](tool:excel-to-pdf).
- For plain lists without a table, [](tool:txt-to-pdf) may be enough.

## Related tools

- [](tool:excel-to-pdf): CSV and spreadsheet files laid out as they'd print.
- [](tool:pdf-to-csv): the opposite direction, tables in a PDF to CSV.
- [](tool:pdf-to-json): saves a PDF as JSON, for JSON to PDF to read back.
- [](tool:txt-to-pdf): plain text to PDF.
