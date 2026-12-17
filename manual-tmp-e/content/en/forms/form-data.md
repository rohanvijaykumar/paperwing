---
title: "Form data"
summary: "Fill in a form from a data file, save a form's answers in a file of their own, and collect many filled-in forms into one spreadsheet."
keywords: [form data, import data, export data, fdf, xfdf, xml, tab-delimited, csv, spreadsheet, merge forms, collect responses, prefill]
---

A form's answers can travel without the PDF: exported to a small data file,
imported into the same form (or another with the same field names), or
gathered from many filled-in forms into one spreadsheet.

You'll find these commands in two places:

- *Filling in*: the **Form fields** panel's **More** {{icon more}} menu (see
  [Fill a form](tool:form-filler)).
- *Preparing*: under **Form** in the left panel of
  [Prepare a form](tool:form-creator). There they work with the fields' default
  values.

## The file types

| Format | What it is |
| --- | --- |
| **FDF (.fdf)** | [FDF](glossary:fdf), the standard data file for PDF forms. Most form apps read and write it. |
| **XFDF (.xfdf)** | [XFDF](glossary:fdf), the same in XML. |
| **XML (.xml)** | Plain XML, one element per field. Handy for other programs. |
| **Text, tab-delimited (.txt)** | A row of field names, then a row of values, separated by tabs. Spreadsheets open it. A file can hold several rows: one per form. |

Fields are matched by their full name (for example `address.city`). A
checkbox's or choice button's value is its export value, such as "Yes" or
"Off" (see [Field properties](page:forms/field-properties#options)).

## Import data

1. Open the form, then choose **Import data…** (**Form fields** panel ▸
   **More** {{icon more}}).
2. Pick a data file: FDF, XFDF, XML or text.
3. A text file with several rows asks **Select a row**: pick the row whose
   values should fill in the form, and click **Import**.
4. The values go into the fields, and a message says how many were imported,
   and how many of the file's fields aren't in this form.

The whole import is one step in [Undo](page:editing/undo). A checkbox is
ticked only when the file's value is its export value; "No", "0", "Off" or
"false" leave it clear. Save the form to keep the values.

In **Prepare a form**, an import sets the fields' default values (what a field
holds when the form is new or reset). Click **Apply fields** to keep them.

## Export data

1. Choose **Export data…**.
2. Under **Format**, pick **FDF (.fdf)**, **XFDF (.xfdf)**, **XML (.xml)** or
   **Text, tab-delimited (.txt)**, and click **Export**.
3. Choose where to save the file. It's named after the document, such as
   `Client intake_data.fdf`.

Only fields with values are exported. If none have values, Paperwing says so.

## Merge data files into spreadsheet

Collect the answers of many forms into one table, one row per form:

1. Choose **Merge data files into spreadsheet…** (it doesn't need a form open
   in Prepare a form, and works from any form's **Form fields** panel).
2. Pick the files: filled-in PDF forms, and FDF, XFDF, XML or text data files,
   as many as you like. Hold {{kbd Ctrl}} (or {{kbd Shift}}) to pick several.
3. Choose where to save `Merged form data.csv`.

The spreadsheet has a column for each field (in the order they're first
found) and a row for each file. Open it in any spreadsheet app. Values that
start like a formula (with `=`, `+`, `-` or `@`) get a `'` in front, so a
spreadsheet shows them as text instead of running them.

## Limits

- Data is matched by field name. A field renamed since the data was exported
  isn't filled in.
- Comma-separated (.csv) files can be picked, but they're read as
  tab-delimited text, so a comma-separated file doesn't import as expected.
  Save it from your spreadsheet as tab-delimited text first.
- Files larger than 16 MB (256 MB for a PDF when merging), or with more than
  100,000 fields, aren't read.
- Signatures, pictures and buttons aren't part of the data.
- A document whose security doesn't allow filling in can't import data
  (exporting still works).

## Related pages

- [Fill a form](tool:form-filler): filling in, and the Form fields panel.
- [Prepare a form](tool:form-creator): default values, and field names.
- [Form field actions](page:forms/actions): a button that imports data or submits the form in other apps.
