---
title: Redact a PDF
summary: Remove private text, pictures and whole pages from a PDF for good, so nobody can read or recover them.
tools: [redact]
keywords: [redact, redaction, black out, blackout, censor, hide text, remove text, remove sensitive information, privacy, gdpr, foia, cover text, mark for redaction]
---

Redact a PDF takes information out of a document for good. You mark what has
to go (text, an area of the page, or whole pages), check your marks, then
apply them. Applying removes the text, pictures and drawings under each mark
from the file, and covers the place with a black box (or a colour, or
words such as "Redacted").

Marking is safe: nothing is removed until you apply the marks. To find every
name, number or email address for you, use
[Find text & redact](page:security/find-redact), in the same panel.

::: warning Covering isn't redacting
A black rectangle drawn with a shape, or a dark highlight, only hides text:
it's still in the file, and anyone can copy it. Use Redact a PDF to remove it.
:::

## When to use it

- You're sending a document that contains other people's names, addresses,
  account numbers or health details they shouldn't see.
- A request for information needs some passages withheld, marked with the
  reason (a redaction code).
- A page of a report, or a signature, must not leave the organization.

## How to use it

1. Open the PDF.
2. Choose **Redact a PDF** in **All tools** or the **Edit** panel tab, or
   press {{key toolRedact}}. The Redact panel opens on the left and the
   **Redactions** panel on the right, and marking is on.
3. Mark what to remove:
   - *Text*: drag over it, as if you were selecting it.
   - *An area* (a photo, a signature, a drawing): drag a box around it.
     Where there's no text under the drag, an area is marked. To mark an area
     even over text, set **Drag to mark** to **Area**.
   - *Whole pages*: click **Mark pages**, type the pages (such as
     `2, 5-7`) and click **Mark**.
   - *Words found for you*: use **Find text & redact** below (see
     [Find text & redact](page:security/find-redact)).
4. Check your marks. Each is outlined on the page and listed in the
   **Redactions** panel; click one there to go to it. Point at a mark to see
   how it will look once applied.
5. Click **Apply** (it shows how many marks there are).
6. In **Apply redactions?**, turn on **Sanitize and remove hidden information** if you're sharing the document, and click **Apply**.
7. Look through the pages. {{key undo}} brings everything back if something
   went wrong.
8. Save the redacted copy with **Save as…** {{key saveAs}}, so you keep the
   original. Once saved, what was removed is gone for good from that file.

Until marks are applied, the text under them is still in the file. If you save,
share or export the document, or save it as a PDF from **Print**, Paperwing asks
to apply them first. It also asks before a tool that would take the marks off and
leave the text, such as [](tool:flatten-pdf) or [](tool:sanitize-pdf). Printing on
paper doesn't ask.

{{shot redact-marks | Redaction marks on a page, outlined in red, before they're applied. The Redactions panel lists them.}}

### The Redactions panel

The panel on the right lists every mark waiting to be applied, page by page,
with the text it covers (or "Area"). For each mark you can:

- click it to show it on the page;
- **Apply this mark** on its own;
- **Remove this mark**, if you marked something by mistake;
- **Mark every instance**: for a text mark, find the same words everywhere
  else in the document and mark them too.

**Apply all** applies every mark (after asking, as above). **Clear all**
removes every mark without applying any.

### Sanitize and remove hidden information

When you apply, this option also removes what isn't on the page but is in the
file: metadata, comments, attachments, scripts, links, layers and form fields,
as [](tool:sanitize-pdf) does. It also clears the redacted words from the
document's other data. Turn it on whenever the document leaves your hands;
Paperwing remembers your choice.

## Options

The **Redaction properties** (open them at the bottom of the Redact panel)
set how marks and applied redactions look. New marks get them, and so does
the mark selected on the page; **Use for all marks** gives every existing mark
the current properties. Paperwing remembers them for next time.

| Option | Default | What it does |
| --- | --- | --- |
| **Redact text & images** | On while the tool is open | Turns marking with the mouse on or off. |
| **Drag to mark** | Text | **Text**: a drag marks the text it passes over (or an area where there's no text). **Area**: a drag always marks a box, and everything under it goes: text, pictures and drawings. |
| **Mark pages** | | Marks whole pages, typed as **Pages to mark** (such as `1, 3-5`). |
| **Fill colour** | Black | The colour of the box left where content was removed. |
| **No fill colour** | Off | Leaves the removed area blank instead of filling it. |
| **Use overlay text** | Off | Writes words on each redaction. |
| **Overlay text** | Custom text | **Custom text**: your own words, such as "Redacted". **Redaction code**: a code giving the legal reason. |
| **Code set**, **Code** | U.S. FOIA, (b)(6) | The list of codes (**U.S. FOIA** or **U.S. Privacy Act**) and the code to use. |
| **Font** | Helvetica | The overlay text's font: Helvetica, Times or Courier. |
| **Auto-size text** | On | Fits the overlay text to each redaction. Off, use **Font size**. |
| **Font size** | 10 | The overlay text's size, when **Auto-size text** is off. |
| **Font colour** | White | The overlay text's colour. |
| **Repeat overlay text** | Off | Fills each redaction with the words, over and over. |
| **Alignment** | Centre | Where the words sit: **Left**, **Centre** or **Right**. |
| **Outline colour** | Red | The outline of marks waiting to be applied (only while you work; it isn't part of the result). |
| **Sanitize and remove hidden information** (Apply redactions?) | Off (remembered) | Also removes hidden data when the marks are applied. |

## Limits

- Scanned pages are pictures, with no text to select or find. Mark them as
  areas, or run [OCR PDF](tool:ocr-pdf) first so their text can be found.
  The search says when it met such pages, including scans with only a stamp
  or a page number typed on them.
- Redaction can't be undone after you save and close the document. Keep the
  original.
- A document whose permissions don't allow changes can't be redacted; the
  panel says so. If you're allowed to change it, use
  [](tool:remove-restrictions) first.
- A password-protected document can be redacted, but **Sanitize and remove hidden information** can't run on it. Remove the password with
  [](tool:unlock-pdf) first if you need both, then protect it again.
- Redacting a digitally signed document changes it, so its signatures are no
  longer valid.
- Text drawn as outlines or pictures (some logos, some designed headings) is
  removed only when you mark it as an area.

## Tips

- Press {{key toolRedact}} from anywhere in a document to start redacting.
- Before you apply, use **Find text & redact** to catch names that appear
  more often than you'd think, and **Mark every instance** on a text mark.
- After applying, try [Find text](page:viewing/find) {{key find}} for a word
  you redacted: it shouldn't be found any more.
- Use a redaction code when a law asks you to give the reason for each
  passage you withhold.

## Related tools

- [Find text & redact](page:security/find-redact): find words, lists and patterns to redact.
- [](tool:sanitize-pdf): remove hidden data without redacting.
- [](tool:protect-pdf): add a password before you send it.
- [](tool:delete-pages): take whole pages out instead.
