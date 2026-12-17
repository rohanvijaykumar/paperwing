---
title: "Sanitize PDF"
summary: "Remove hidden data from a PDF before you share it, such as metadata, comments, attachments, scripts, links and layers."
tools: [sanitize-pdf]
keywords: [sanitize, clean, remove metadata, hidden data, remove javascript, remove attachments, remove comments, scrub, privacy, strip, remove links, remove layers]
options:
  flattenForms: Turns form fields into plain text on the page, so their contents can't be changed and no hidden field data is left behind.
  metadata: Removes the document's [metadata](glossary:metadata), such as its author, title, subject, keywords, the software that made it and when.
  annotations: Removes comments, highlights, stamps and other markups.
  javascript: Removes scripts, and actions that run something when the document opens or a button is clicked.
  embeddedFiles: Removes files attached to the PDF.
  layers: Removes content in layers that are switched off (hidden), and makes the rest ordinary page content.
  links: Removes links to websites and to other places. Their text stays.
  structureTree: Removes the tags that screen readers use to read the document in order. Untick it if anyone may use a screen reader.
  markInfo: Removes the note saying the document is tagged for accessibility. It goes with **Structure tree**.
  fonts: Removes the fonts stored in the PDF. Text may then show in a different font, or not at all, in other apps. Only for documents whose look doesn't matter.
---

Sanitize PDF removes the things a PDF can carry that you don't see on the
page: its metadata, comments, attachments, scripts, links, hidden layers and
form fields. Clean a document this way before you send it to people outside
your organization, or publish it.

## When to use it

- You're publishing a document and don't want your name, your company's
  software or old comments in it.
- A PDF came from somewhere you don't trust, and you want its scripts and
  attachments gone.
- You've redacted a document and want nothing hidden left behind (Redact a
  PDF can do this as it applies the marks).

## How to use it

1. Open the PDF.
2. Choose **Sanitize PDF** in **All tools ▸ Protect**.
3. Untick anything you want to keep. Everything in the first list is on at
   first. **More options** has three more.
4. Click **Sanitize**. {{key undo}} brings everything back.
5. Save the cleaned copy with **Save as…** {{key saveAs}}, so you keep the
   original.

## Options

{{options}}

## Limits

- Once you save, what was removed is gone for good from that file.
- Some options change how pages look: flattened forms can't be filled in any
  more, and **Embedded fonts** can make text look different or disappear.
- Sanitizing doesn't remove text you can see on the page. To take out names
  or numbers, use [](tool:redact).
- A password-protected PDF may not sanitize. If it fails, remove the
  password with [](tool:unlock-pdf) first, then protect it again afterwards.
- Sanitizing a digitally signed document changes it, so its signatures are
  no longer valid.

## Tips

- Check what a PDF carries before and after in **Document properties**
  {{key properties}}.
- Untick **Structure tree** and **MarkInfo** (under **More options**) for
  documents people may read with a screen reader: removing them makes the
  document much harder to use.
- If you redact, turn on **Sanitize and remove hidden information** when you
  apply the marks: it sanitizes in the same step.

## Related tools

- [](tool:redact): remove visible text and pictures.
- [](tool:edit-metadata): see and edit metadata instead of removing it all.
- [](tool:remove-annotations): remove only the comments.
- [](tool:flatten-pdf): make forms and comments part of the page.
