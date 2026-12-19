---
title: PDF to PDF/A
summary: Make an archive copy of a PDF in the PDF/A format, which is built to look the same in decades to come.
tools: [pdf-to-pdfa]
keywords: [pdf/a, pdfa, archive, archiving, long-term, iso 19005, pdf/a-1b, pdf/a-2b, pdf/a-3b, records, court filing, government submission]
options:
  files: The open document is always converted. Add more PDFs to convert them in the same run. Each one opens as PDF/A in its own tab.
  level: "Which version of PDF/A to make. **PDF/A-2b, recommended** suits almost everything. **PDF/A-1b, strict, no transparency** is the oldest version, for systems that ask for it; see-through parts are flattened. **PDF/A-3b, allows attachments** is like 2b but may carry attached files of any kind."
  flatten:
    text: Turns each page into a picture (at 300 DPI) before converting. Use it only when the normal conversion doesn't pass a PDF/A check. The text can no longer be selected or searched, and the file gets larger.
    when: Shown when no other PDFs are added to **PDFs to convert** (it applies to one file at a time).
---

PDF/A is a kind of PDF made for keeping documents for a long time. A PDF/A
file carries everything it needs to look right: all its fonts, and a
description of its colours. Anything that could change or stop working later
is left out: links to outside files, scripts, sound and video, and
encryption. Archives, courts and public offices often ask for PDF/A.

The "b" in the versions means *basic*: the pages are guaranteed to look the
same. PDF to PDF/A makes a PDF/A copy of the open document.

## When to use it

- An archive, a court or an authority asks for documents in PDF/A.
- You want to keep important records (contracts, theses, invoices) in a form
  that will still open in many years.
- You're filing documents for a company's records.

## How to use it

1. Open the PDF.
2. Choose **PDF to PDF/A** in **All tools**, under **Optimize & repair**.
3. Leave **PDF/A version** on **PDF/A-2b, recommended**, unless you've been
   told which version to use.
4. Click **Convert to PDF/A**.
5. The PDF/A copy opens in a new tab. Check it, then save it with
   **Save as…** {{key saveAs}}. Your original isn't changed.

## Options

**More options** has **Flatten first**, for files that won't convert cleanly.

{{options}}

## Limits

- Paperwing doesn't check the result against the PDF/A rules. If you need
  proof, check the file with a PDF/A validator.
- Colours are converted to standard screen colours (sRGB). Print colours
  (CMYK) can shift slightly, so this isn't the right step for files going to a
  print shop.
- Things PDF/A doesn't allow are removed: scripts, sound, video, links to
  other files, and passwords. Form fields and interactive features may stop
  working.
- Digital signatures don't survive: converting rewrites the file. Convert
  first, then sign the PDF/A copy.
- Editing the PDF/A copy and saving it in another app may break its PDF/A
  conformance. Make the archive copy last.

## Tips

- Name the copy clearly (for example "Contract – archive.pdf") so you keep
  the original for editing.
- If a validator rejects the file, try again with **Flatten first** on.

## Related tools

- [](tool:digital-sign-pdf): sign the PDF/A copy with a certificate.
- [](tool:timestamp-pdf): adds a trusted timestamp.
- [](tool:compress-pdf): its **Preserve PDF/A** option keeps the PDF/A label when you compress.
- [](tool:repair-pdf): fixes a damaged file before you convert it.
