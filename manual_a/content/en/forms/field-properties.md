---
title: Field properties
summary: "Every setting of a form field in Prepare a form, tab by tab: name, tooltip, visibility, position, border and fill, font, default value, choices and more."
keywords: [field properties, field name, tooltip, required, read only, hidden field, border, fill colour, font size, default value, max length, comb, multi-line, password, export value, dropdown options, list choices, check box style, button label]
---

In [Prepare a form](tool:form-creator), select a field and its properties
show under the list in the **Form fields** panel, on tabs. Which tabs a field
has depends on its type:

| Tab | Field types |
| --- | --- |
| **General**, **Appearance**, **Options**, **Actions** | Every type but **Barcode** (a signature's **Options** has only a note) |
| **Format**, **Validate**, **Calculate** | **Text field**, **Date**, **Dropdown** |

A **Barcode** has no tabs: just its name, format, value and position.

The tab you pick stays picked when you select another field that has it.
Every change shows on the page at once, is a step you can undo, and goes into
the document when you click **Apply fields**.

{{shot form-creator | A field's properties in the Form fields panel.}}

## General {#general}

| Property | What it does |
| --- | --- |
| **Name** | The field's name, used in data files, calculations and actions. Each field needs its own name; Paperwing says when one is already taken ("There's already a field called …"). For a **Radio**, this is **Group name**: radio buttons with the same group name work together. |
| **Join group** | Radio buttons only: puts this button in a group that already exists. |
| **Tooltip** | Text shown when the pointer is over the field, and read out by screen readers. Write a short question, such as "Your email address". |
| **Visibility** | **Visible**; **Hidden**; **Visible but doesn't print** (for instructions on screen); or **Hidden but printable**. |
| **Orientation** | Turns the field's text by **0**, **90**, **180** or **270 degrees**. A field placed on a turned page is turned to match. |
| **Read only** | People can't change the field's value (a script still can). |
| **Required** | The field must be filled in. Paperwing marks it **(required)** in the Form fields panel; apps that submit forms refuse to send it empty. |
| **Position (points)** | **Left** and **Top** (from the page's top-left corner), **Width** and **Height**, in points (72 points = 1 inch). |
| **Delete field** | Removes the field. |

**Read only** and **Required** are there for text, date, checkbox, radio,
dropdown, list and signature fields.

### Several fields selected

With several fields selected ({{kbd Shift}}+click), the panel shows how to
arrange them instead: **Align** (**Left**, **Right**, **Top**, **Bottom**),
**Centre** (**Horizontally**, **Vertically**), **Distribute** (**Horizontally**,
**Vertically**: even gaps) and **Match size** (**Width**, **Height**, **Both**),
all against the field selected last, and a button to delete them all.

## Appearance {#appearance}

Under **Border and fill**:

| Property | What it does |
| --- | --- |
| **Border colour** | The colour of the field's outline. |
| **Hide border** | No outline at all. |
| **Line thickness** | **Thin**, **Medium** or **Thick**. |
| **Line style** | **Solid**, **Dashed**, **Beveled**, **Inset**, or **Underline** (a line under the field only). |
| **Fill colour** | The colour inside the field. Each type has its own usual fill (white for most, light grey for buttons, signatures and images). |
| **Transparent background** | No fill, so the page shows through. |

Under **Text** (fields with text: text, date, dropdown, list, button, checkbox
and radio):

| Property | What it does |
| --- | --- |
| **Font** | One of the 12 standard fonts: Helvetica, Times Roman and Courier, each plain, bold, italic (oblique) and bold italic. Not for checkboxes and radio buttons. |
| **Font size** | From 4 to 144 points. **Auto** fits the text to the field (for a checkbox or radio button, the mark to its box). |
| **Text colour** | The colour of what's typed (or of the mark). |

## Options {#options}

What the **Options** tab has depends on the field type.

### Text field

| Property | What it does |
| --- | --- |
| **Default value** | What the field holds when the form is new or reset. |
| **Alignment** | **Left**, **Centre** or **Right**. |
| **Max length** | The most characters it takes. **0** = no limit. |
| **Boxes** | Gives each character its own box (a comb field), for codes and account numbers: the number of boxes. **0** = off. It also sets **Max length**. |
| **Multi-line** | Lets people type several lines, for comments and addresses. |
| **Scroll long text** | Lets text go on past the field's edge, scrolling. Off: typing stops when the field is full. |
| **Check spelling** | Lets apps check spelling as people type. |
| **Password** | Shows dots instead of what's typed. |
| **Field is used for file selection** | The field holds a file's path, for forms that submit a file (in apps that support it). |

**Boxes** can't go with **Multi-line**, **Password** or file selection, and a
password field can't be multi-line or spell-checked: the boxes that don't fit
are greyed out.

### Checkbox

| Property | What it does |
| --- | --- |
| **Check box style** | The mark: **Check**, **Circle**, **Cross**, **Diamond**, **Square** or **Star**. |
| **Export value** | What the form's data says when the box is ticked (**Yes** unless you change it). |
| **Checked** | Ticked when the form is new. |

### Radio

| Property | What it does |
| --- | --- |
| **Button style** | The mark: the same choices as a checkbox (**Circle** at first). |
| **Value** | What the form's data says when this button is chosen. Give each button of a group a different value, such as "Small", "Medium", "Large". |
| **Checked** | Chosen when the form is new. Only one button of a group can be. |

### Dropdown and List

| Property | What it does |
| --- | --- |
| **Options** | The choices, one per line. |
| **Export values** | Optional: what the form's data says for each choice, on the same line as its option. Empty lines use the choice itself. |
| **Selected option** | The choice made when the form is new (**None** for none). A list with **Multiple selection** has **Selected options**: {{kbd Ctrl}}+click to choose more than one. |
| **Sort items** | Puts the choices in alphabetical order. |
| **Allow custom text** | Dropdown only: people can type a value that isn't in the list. **Check spelling** then applies to it. |
| **Multiple selection** | List only: people can pick several choices. |
| **Commit selected value immediately** | The choice counts as soon as it's picked, so calculations and actions follow straight away, rather than when the person leaves the field. |

### Button

| Property | What it does |
| --- | --- |
| **Label** | The words on the button. |
| **Behaviour** | How it looks while it's clicked: **None**, **Invert**, **Outline** or **Push**. What it *does* is set on the **Actions** tab. |

### Signature, Date, Image and Barcode

- **Signature**: no settings; it marks where someone signs with a digital
  signature. Some PDF apps don't show signature fields.
- **Date**: **Default value** (typed as the date format shows it) and
  **Alignment**. The date's format is on the **Format** tab: **Date format**
  offers formats such as `mm/dd/yyyy`, `dd.mm.yyyy` or `mmmm d, yyyy`, or
  **Custom** for your own (`d`, `m` and `y` for the date; `H` or `h`, `MM` and
  `ss` for the time; `tt` for am or pm), with an **Example** of today's date.
- **Image**: **Prompt**, the words shown in the empty field (**Click to Upload
  Image** at first).
- **Barcode**: **Format** (**QR Code**, **Code 128**, **Code 39**, **EAN-13**,
  **UPC-A**, **DataMatrix** or **PDF417**) and **Value**, with a hint of what
  each format accepts (for example, EAN-13 takes exactly 12 or 13 digits),
  besides its name and position. A barcode is drawn into the page when you
  apply.

## Format, Validate and Calculate

Text fields, date fields and dropdowns can show values formatted (amounts,
percentages, dates, phone numbers), refuse values that don't fit, and work out
their value from other fields. See
[Formats, checks and calculations](page:forms/calculations).

## Actions

Every field can do things when it's clicked, entered or left: go to a page,
open a web address, reset the form, show or hide fields, run a script. See
[Form field actions](page:forms/actions).

## Related pages

- [Prepare a form](tool:form-creator): placing and arranging fields.
- [Formats, checks and calculations](page:forms/calculations).
- [Form field actions](page:forms/actions).
- [Fill a form](tool:form-filler): how the fields behave when filled in.
