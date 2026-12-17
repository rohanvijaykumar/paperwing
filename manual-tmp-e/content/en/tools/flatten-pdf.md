---
title: "Flatten PDF"
summary: "Make form fields and comments a fixed part of the page, so they look the same everywhere and can't be changed."
tools: [flatten-pdf]
keywords: [flatten, flatten form, flatten annotations, make permanent, lock form, non-editable, merge comments, burn in]
options:
  files: More PDFs to flatten in the same run. The open document is always flattened; each added PDF opens in its own tab, flattened.
---

Flatten PDF turns everything interactive in the open document (filled-in form
fields, comments, highlights, stamps, drawings and signatures placed with Fill
& Sign) into plain page content. The document looks just the same, but
nothing can be typed into, moved, edited or deleted any more, and it shows
the same in every PDF app and when printed.

## When to use it

- You filled in a form and want to send it so nobody can change your answers.
- Comments and markups must stay exactly where they are, and show in every
  app (some apps hide comments or show them differently).
- A form looks wrong or empty in another app or on a phone: flattened, its
  answers are part of the page.

## How to use it

1. Open the PDF. Fill in its form and add your comments first.
2. Choose **Flatten PDF** in **All tools ▸ Protect**.
3. To flatten other PDFs at the same time, add them to **PDFs to flatten**.
4. Click **Flatten**. The open document is flattened; {{key undo}} takes it
   back. Other PDFs you added open in new tabs.
5. Save with **Save as…** {{key saveAs}}, so you keep a copy whose form can
   still be filled in.

## Options

Forms and comments are always flattened together.

{{options}}

## Limits

- After you save, form fields can't be filled in and comments can't be
  edited, replied to or removed. Keep the original.
- You can't flatten only the form or only the comments here. To flatten just
  your Fill & Sign items, turn on **Flatten when done** in
  [](tool:sign-pdf). To remove comments instead, use
  [](tool:remove-annotations).
- Flattened text is no longer a form field, so screen readers and form tools
  can't tell what each answer was for.
- Flattening a digitally signed document changes it, so its signatures are
  no longer valid.

## Tips

- Flatten the copy you send, and keep the fillable original for next time.
- For a document that must also hide hidden data, use [](tool:sanitize-pdf),
  which can flatten forms as well.

## Related tools

- [](tool:form-filler): fill in a form before flattening it.
- [](tool:sign-pdf): sign, with **Flatten when done**.
- [](tool:sanitize-pdf): remove hidden data.
- [](tool:remove-annotations): remove comments instead of flattening them.
