---
title: "Forms"
summary: "Fill in PDF forms right on the page, and make your own fillable forms with text fields, checkboxes, lists, calculations and buttons."
keywords: [forms, fillable, fill in, form fields, interactive form, create form, make form, fields, questionnaire, application form]
---

A fillable PDF form has [form fields](glossary:form-field): boxes you type
in, checkboxes, choice buttons, drop-down lists and more. Paperwing does both
sides of forms:

- *Filling in* a form someone sent you, right on the page, with every field
  also listed in the **Form fields** panel.
- *Preparing* a form of your own: placing fields on a document (or a blank
  page), naming them, choosing how they look, and making them format, check and
  add up what's typed.

{{shot form-fill | A form being filled in, the Form fields panel open on the right.}}

## Filling in

Open a form and click a field: you can type straight away. Paperwing tells you
when a document has fields ("… has form fields: click one to fill it in").
{{kbd Tab}} goes from field to field. Save with **Save** {{key save}}, and the
answers are kept in the fields, which stay fillable.

See [Fill a form](tool:form-filler). To bring answers in from a data file, or
take them out, see [Form data](page:forms/form-data).

To sign a form, use [Fill & Sign](tool:sign-pdf) (a drawn, typed or picture
signature) or [Use a certificate](tool:digital-sign-pdf) (a digital
signature).

## Preparing a form

[Prepare a form](tool:form-creator) turns any PDF into a fillable form: pick a
field type, click or drag on the page, and set the field's properties. Ten
field types are offered, from text fields to barcodes.

Fields can do more than hold an answer:

- [Field properties](page:forms/field-properties): names, tooltips, borders,
  fonts, default values, list choices and more.
- [Formats, checks and calculations](page:forms/calculations): show numbers as
  amounts or dates, refuse values outside a range, and work out totals.
- [Actions](page:forms/actions): what happens when a field or button is
  clicked, and the order {{kbd Tab}} goes through the fields.

## Form scripts

Many forms carry small programs, [form scripts](glossary:form-script), that
add up totals, format what you type or check it. Paperwing runs them in a
sealed-off sandbox: they can't reach your files or the internet. They're on
unless you turn off **Run form scripts** in
[Preferences](page:reference/preferences).

## Making answers permanent

Filled-in fields stay editable. To make the answers a fixed part of the pages
(for example before sending a final copy), use
[Flatten PDF](tool:flatten-pdf).

## Pages in this chapter

{{chapter-pages}}
