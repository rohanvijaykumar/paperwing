---
title: "Fill a form"
summary: "Type into a PDF form's fields right on the page, tick its boxes and pick from its lists, with every field also listed in the Form fields panel."
tools: [form-filler]
help: [form-fields]
keywords: [fill in, fill out, form, fillable, form fields, complete form, application, checkbox, drop-down, xfa, type on pdf]
---

Paperwing fills in forms right where they are: open a form, click a field and
type. Every field is also listed in the **Form fields** panel on the right,
with its page, so you can fill in a long form from the list. Fill a form opens
that panel and tells you what the form has.

It also fills in [XFA forms](glossary:xfa), an older kind of form some
government and business forms still use.

## When to use it

- Someone sent you a fillable PDF: an application, a tax form, an order form.
- You want to see every field of a long form at a glance, and which are
  required.
- The form is an XFA form, which Paperwing points you to Fill a form for.

You don't have to open Fill a form to fill in an ordinary form: clicking a
field on the page works as soon as the document is open.

## How to use it

1. Open the form. Paperwing says when a document has fields: "… has form fields:
   click one to fill it in", with **Show fields** to open the list.
2. Choose **Fill a form** in the **E-Sign** panel tab or **All tools ▸ Edit**
   (optional). The left panel says what the form has (for example "6 text
   fields, 3 checkboxes"), with buttons to go to each page that has fields,
   and the **Form fields** panel opens on the right.
3. Click a field on the page and type, or fill it in in the **Form fields**
   panel. {{kbd Tab}} goes to the next field and {{kbd Shift+Tab}} to the
   previous one, in the page's order, then on to the next page.
4. Tick checkboxes, pick one of a set of choice buttons, and choose from lists
   and drop-down lists.
5. Save with **Save** {{key save}}. The answers are kept in the fields, which
   stay fillable for you or anyone else.

{{shot form-fill | Filling in a form: the fields on the page and in the Form fields panel.}}

### The Form fields panel

Click **Form fields** {{icon form}} on the right rail (it's there whenever the
document has a form) to open it.

- Every field is listed with its name (or its tooltip), and **(required)** or
  **(read-only)** where that applies. Filling in a field here fills it on the
  page too, and the other way round.
- The page button (such as **p. 1**) beside a field goes to its page.
- **Highlight fields on the page** tints the fields so they're easy to spot.
- **More** {{icon more}} has **Import data…**, **Export data…** and **Merge data
  files into spreadsheet…**: see [Form data](page:forms/form-data).

### Kinds of fields

| Field | How you fill it in |
| --- | --- |
| Text field | Click and type. Some take several lines; some take only so many characters, or one character per box. |
| Checkbox | Click to tick it, click again to clear it. |
| Choice buttons (radio buttons) | Click one; the others in its group are cleared. |
| Drop-down list | Click and pick a choice. Some let you type your own. |
| List | Click a choice. Some let you pick several with {{kbd Ctrl}}+click. |
| Date or number field | Type the value; a form with scripts may show it formatted, such as a date as 03/14/2027 or an amount as $1,234.50. |
| Signature field | Click it: Paperwing offers to sign with [Fill & Sign](tool:sign-pdf) (**Sign with Fill & Sign**). For a digital signature, use [Use a certificate](tool:digital-sign-pdf). |
| Button | Click it to do what the form's author set: go to a page, reset the form, open a web address (Paperwing shows where first), print, show or hide fields. |

### Undo

Each field you fill in is a step in [Undo](page:editing/undo), named after the
field ("Fill in “Email”"). More typing in the same field is the same step.
An import of form data is one step.

### Forms that calculate and check

Many forms have [form scripts](glossary:form-script): they add up totals,
format amounts and dates, check what you type and show messages. Paperwing
runs them in a sandbox that can't reach your files or the internet. A message
from the form shows as a small dialog with **OK**.

If **Run form scripts** is off in [Preferences](page:reference/preferences), a
bar over the document says "This document has scripts, and form scripts are
turned off.", with **Turn on**. The form can still be filled in, but nothing
is worked out or checked.

### XFA forms

When you open an XFA form, Paperwing says "… is an XFA form: fill it in with
Fill a form", with a button. Fill a form then shows the form in the document
area, where you fill it in on the page. **Save** {{key save}} keeps what you
entered, and **Undo** {{key undo}} works as usual.

## Options

Fill a form has no settings of its own; its left panel shows what the form has.

| Option | Default | What it does |
| --- | --- | --- |
| **This form has** | | How many fields of each kind the form has. |
| **Go to** | | A button for each page with fields (shown when more than one page has them). |
| **Show Form fields** | | Opens the **Form fields** panel on the right. |
| **Highlight fields on the page** (Form fields panel) | On | Tints every field so it stands out. Untick it to see the form as it prints. |
| **Run form scripts** ([Preferences](page:reference/preferences)) | On | Lets the form's own scripts work out totals, format and check values, and show messages, sealed off from your files and the internet. |

## Limits

- Submitting a form over the internet isn't done: a form's submit button
  does nothing in Paperwing. Save the PDF and send it, or export its data
  ([Form data](page:forms/form-data)).
- A form's scripts can't open files, send email or reach the internet in
  Paperwing, so forms that depend on that won't work fully.
- An image field ("Click to Upload Image") can't take a picture in Paperwing.
- A document whose security doesn't allow filling in shows "This document
  doesn't allow its form to be filled in.", and its fields can't be changed.
- An XFA form is shown as its own view: comments, Edit text & images and other
  page tools don't work on it, and Paperwing can't change its design.
- A form that only *looks* like a form (lines and boxes printed on the page)
  has no fields. Add fields with [Prepare a form](tool:form-creator), or type
  on it with [Fill & Sign](tool:sign-pdf).

## Tips

- Save often on long forms: what you type is in the document straight away,
  but on disk only after **Save**.
- To send a copy whose answers can't be changed, run
  [Flatten PDF](tool:flatten-pdf) after filling in, and save it with **Save
  as…** {{key saveAs}}.
- What's filled in always prints. See [Printing](page:getting-started/print#comments-forms).

## Related tools

- [Form data](page:forms/form-data): import and export a form's answers.
- [](tool:sign-pdf): sign a form, or type on one that has no fields.
- [](tool:form-creator): add fields to a document, or change a form.
- [](tool:flatten-pdf): make the answers part of the page.
