---
title: Prepare a form
summary: "Turn a PDF (or a blank page) into a fillable form: place text fields, checkboxes, lists, buttons and more, set their properties, and apply them to the document."
tools: [form-creator]
keywords: [create form, make form, fillable, add fields, form designer, form builder, text field, checkbox, radio button, dropdown, list box, signature field, date field, barcode, qr code, edit form]
---

Prepare a form adds [form fields](glossary:form-field) to the open document:
you pick a field type, click or drag on the page, and set the field's name,
look and behaviour in the **Form fields** panel on the right. Nothing changes
in the document until you click **Apply fields**; then the fields go in as one
step you can undo.

It also edits a form that already has fields, including forms made in other
apps: their fonts, colours, settings, scripts and actions are kept.

## When to use it

- You have a document (a letter, a questionnaire, a scanned paper form) and
  want people to fill it in on screen.
- You want a form that adds up totals or checks dates by itself.
- A form has a mistake: a field in the wrong place, a missing choice, a wrong
  tab order.
- You want to start a form from a blank page.

## How to use it

1. Open the PDF. (With nothing open, Prepare a form offers a blank form: pick a
   **Page size** and click **Create blank page**. The blank page opens in a new
   tab, ready for fields.)
2. Choose **Prepare a form** in **All tools**, or in the **E-Sign** panel tab.
3. Pick a field type: in the left panel under **Field types**, or on the
   floating toolbar (**Text field**, **Checkbox**, **Dropdown** and
   **Signature** are there).
4. Click on the page to place the field at its usual size, or drag to draw it
   at the size you want. The field is selected, and its properties show in
   **Form fields** on the right.
5. Give it a clear **Name** and set what else it needs (see
   [Field properties](page:forms/field-properties)).
6. Repeat for the other fields. Drag fields to move them, and drag their
   handles to resize them.
7. Click **Apply fields**. The fields go into the document as one step in
   [Undo](page:editing/undo) ({{key undo}} takes them all out again).
8. Save the document with **Save** {{key save}} or **Save as…** {{key saveAs}}.

{{shot form-creator | Prepare a form: fields on the page, a field's properties on the right.}}

### Select, move and arrange fields

- *Select*: click a field on the page, or its name in the list in **Form fields**. {{kbd Shift}}+click (or {{kbd Ctrl}}+click) adds a field to the
  selection or takes it out; {{kbd Ctrl+A}} selects the fields on the page.
  {{kbd Esc}} clears the selection.
- *Move*: drag it, or use the arrow keys (1 point at a time, 10 with
  {{kbd Shift}}). **Position (points)** in the properties sets **Left**,
  **Top**, **Width** and **Height** exactly.
- *Grid*: while you move a field a grid shows, and its edges snap to the grid's
  lines (see **More options** in the left panel).
- *Line up several*: select them, and the properties show **Align** (**Left**,
  **Right**, **Top**, **Bottom**), **Centre** (**Horizontally**,
  **Vertically**), **Distribute** (even gaps across or down) and **Match size**
  (**Width**, **Height**, **Both**). They line up with the field you selected
  last.
- *Copy*: {{kbd Ctrl+C}}, {{kbd Ctrl+X}} and {{kbd Ctrl+V}} copy, cut and paste
  fields (also into another document); {{kbd Ctrl+D}} duplicates them.
- *Delete*: {{kbd Delete}} or {{kbd Backspace}}, or **Delete field** in the
  properties. With several fields selected, the properties panel has a button
  to delete them all.

Each change is a step of Prepare a form's own Undo: {{key undo}} and
{{key redo}} step through them until you apply. **Clear all fields** (after asking)
removes the fields you've added since the last apply and puts the document's
own fields back as they were; **Undo** in its message brings everything back.

### Radio buttons

Choice buttons work in groups: only one of a group can be on. Every **Radio**
with the same **Group name** belongs to one group. Place the first one, then
for each next one either type the same **Group name** or pick it under **Join group**. Give each button of a group its own **Value**: that's what the form's
data says when it's chosen.

### Tab order

The order {{kbd Tab}} goes through the fields is set at the top of **Form fields**, under **Tab order**:

| Choice | Order |
| --- | --- |
| **Unspecified** | As the document lists the fields. |
| **By row** | Left to right, then top to bottom. |
| **By column** | Top to bottom, then left to right. |
| **By structure** | By the document's tagged structure. |
| **Manually** | The order of the list. Select a field and use the up and down buttons, or {{kbd Alt+Up}} / {{kbd Alt+Down}} in the list. |

Moving a field up or down switches to **Manually**. **Show tab numbers** shows
each field's place in the order on the page. The order is set for each page;
**Differs by page** means the pages have different orders.

### Change an existing form

Open the form and Prepare a form: its fields are read in and listed, ready to
change, move or delete. Actions and scripts Paperwing can't edit are kept as
they were (listed under **Other actions** on a field's **Actions** tab).

## Options

The left panel:

| Option | Default | What it does |
| --- | --- | --- |
| **Page size** (blank form, with nothing open) | **Letter (8.5 × 11 in)** | The size of the blank page: Letter, A4, A5, Legal, Tabloid, A3, or **Custom**. |
| **Width (pt)**, **Height (pt)** | 612 × 792 | The blank page's size, in points (1 inch = 72 points), with **Custom**. |
| **Clear all fields** | | Removes the fields added since the last apply, and undoes changes to the document's own fields. |
| **Field types** | | **Text field**, **Checkbox**, **Radio**, **Dropdown**, **List**, **Button**, **Signature**, **Date**, **Image**, **Barcode**. Pick one, then click or drag on the page. |
| **Form** | | **Calculation order…** (see [Calculations](page:forms/calculations#calculation-order)), **Import data…**, **Export data…** and **Merge data files into spreadsheet…** (see [Form data](page:forms/form-data)). |
| **Grid** (**More options**) | On | Shows a grid while you move a field; edges snap to its lines. |
| **Always show the grid** | Off | Keeps the grid in view all the time. |
| **Columns**, **Rows** | 2, 2 | How many columns and rows the grid divides each page into (2 to 14). |
| **Apply fields** | | Writes the fields into the document. |

The **Form fields** panel on the right: the number of fields, **Tab order**,
**Show tab numbers**, the list of fields in tab order (with their page), and
the selected field's properties on tabs: **General**, **Appearance**,
**Options**, **Format**, **Validate**, **Calculate** and **Actions**. Every
property is described in [Field properties](page:forms/field-properties).

### The field types

| Type | What it's for |
| --- | --- |
| **Text field** | Typed answers: names, addresses, amounts, paragraphs. |
| **Checkbox** | Yes or no; several can be ticked. |
| **Radio** | One choice from a group. |
| **Dropdown** | One choice from a list that drops down; can allow typing your own. |
| **List** | A list that shows several choices at once; can allow picking several. |
| **Button** | Does something when clicked: see [Actions](page:forms/actions). |
| **Signature** | Marks where someone signs with a digital signature. |
| **Date** | A text field that takes a date in the format you choose. |
| **Image** | A button meant to hold a picture the person filling in chooses. |
| **Barcode** | A QR code or barcode drawn on the page, with the value you type (not a field people fill in). |

## Limits

- A password-protected PDF's form can't be changed: remove its password first
  ([Unlock PDF](tool:unlock-pdf)).
- Fields can't be found automatically: each one is placed by hand.
- **Image** fields can't take a picture when the form is filled in in
  Paperwing; other form apps may let people pick one.
- **Barcode** draws its code into the page when you apply; it can't be changed
  afterwards with Prepare a form.
- Fields use the 12 standard fonts (Helvetica, Times and Courier styles). Text
  in other scripts may not show in every app.
- XFA forms can't be prepared or changed.
- Closing the tool with fields not applied asks first: **Discard** or **Keep editing**.

## Tips

- Name fields so you'll recognize them in data files and calculations, such
  as `Quantity1`, `Price1`, `Total`. Names can't repeat (except for radio
  buttons of one group).
- Draw one field, set it up, then {{kbd Ctrl+D}} to duplicate it for the rest
  of a row.
- Set **Tab order** to **By row** for most forms, then check it with **Show tab numbers**.
- Test the form after applying: close the tool and fill it in, or open
  [Fill a form](tool:form-filler).

## Related tools

- [](tool:request-signature): email the PDF to someone to sign. **Request signature…** in the panel takes your fields along.
- [Field properties](page:forms/field-properties): every setting of a field.
- [Formats, checks and calculations](page:forms/calculations): amounts, dates, ranges and totals.
- [Actions](page:forms/actions): buttons and what fields do when clicked.
- [](tool:form-filler): fill in the form.
- [](tool:flatten-pdf): make a filled-in form part of the page.
