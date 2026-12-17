---
title: Built-in actions
summary: The ten ready-made batch actions that come with Paperwing, what each one does, its steps, and when to use it.
keywords: [built-in actions, ready-made, batch, combine, searchable, confidential, draft, court, Bates, distribution, archive, PDF/A, scanned, web, mobile, sensitive, publish]
---

[Batch actions](tool:pdf-workflow) comes with ten actions for jobs people do
often. They're listed under **Built-in actions**. Each one saves its results
in the same folder as the original files, with a few letters added to the
name (such as "_draft") so your originals stay as they were. Each asks for
files when you press **Start**, if you haven't added any.

Built-in actions can't be changed or deleted. To change one, for example to
save somewhere else or use other options, click it, then
**Copy to change it**, and edit your copy under **My actions**.

## Combine files into one numbered PDF {#combine-files-into-one-numbered-pdf}

Puts all the files into one PDF, in the order they're listed, numbers its
pages "1 / 12", then makes it smaller. Word, Excel, pictures and other files
are converted to PDF first.

**Steps:** Combine files ▸ Page numbers (as "1 / 5, 2 / 5") ▸ Compress a PDF.
**Result:** one file, Combined.pdf.

*Use it* to send a set of documents as one tidy file: the papers for a
meeting, an application with its attachments, receipts for an expense claim.

## Combine scans into one searchable PDF {#combine-scans-into-one-searchable-pdf}

Puts scanned pages or photos of pages into one PDF, in the order they're
listed, straightens them, recognizes their text so it can be searched and
copied, then makes the file smaller.

**Steps:** Combine files ▸ Deskew PDF ▸ OCR PDF (English) ▸ Compress a PDF.
**Result:** one file, Combined.pdf.

*Use it* for pages you scanned or photographed one at a time, such as phone
photos of a contract. For text in another language, copy the action and
choose the language in its OCR step.

## Send a confidential copy {#send-a-confidential-copy}

Puts CONFIDENTIAL across every page, makes form fields and comments part of
the page so they can't be changed, then protects each file with a password.
It asks for the words of the watermark and the password when it starts.

**Steps:** Add watermark ("CONFIDENTIAL", asked each time) ▸ Flatten PDF ▸
Protect PDF. **Result:** each file with "_confidential" added to its name.

*Use it* before you email documents that only the person you send them to
should read. Send them the password some other way, such as by phone.

## Mark as draft for review {#mark-as-draft-for-review}

Puts DRAFT across every page and "Page 1 of 12" at the foot of each, so
reviewers can say which page they mean. It asks for the words of the
watermark when it starts.

**Steps:** Add watermark ("DRAFT", asked each time) ▸ Header & footer
("Page 1 of 12" in the centre of the footer). **Result:** each file with
"_draft" added to its name.

*Use it* when you send documents out for comments before they're final.

## Prepare documents for court {#prepare-documents-for-court}

Makes form fields and comments part of the page, removes the document
properties, adds [Bates numbers](tool:bates-numbering) that run on from one
file to the next, then converts the files to PDF/A-2b for filing. It asks for
the Bates style and first number when it starts.

**Steps:** Flatten PDF ▸ Remove metadata ▸ Bates numbering (style and first
number asked each time) ▸ PDF to PDF/A (PDF/A-2b). **Result:** each file with
"_bates" added to its name.

*Use it* for exhibits and disclosure bundles that must be numbered page by
page across many files. Check your court's own rules for the numbering style
it wants.

## Prepare for distribution {#prepare-for-distribution}

Removes the document properties and hidden information (scripts, attached
files, layers, links, comments), then makes the files smaller.

**Steps:** Remove metadata ▸ Sanitize PDF ▸ Compress a PDF. **Result:** each
file with "_distributed" added to its name.

*Use it* before you publish documents or send them outside your
organization, so nothing private travels with them: who wrote them, earlier
comments, attached files.

## Archive documents {#archive-documents}

Adds a description (title, author, subject, keywords and so on; it asks
when it starts, and fields left blank keep each file's own), makes form
fields and comments part of the page, then converts the files to PDF/A-2b,
the format for keeping documents for the long term.

**Steps:** Edit metadata (asked each time) ▸ Flatten PDF ▸ PDF to PDF/A
(PDF/A-2b). **Result:** each file with "_archived" added to its name.

*Use it* for records you have to keep for years, so they'll still open the
same way.

## Optimize scanned documents {#optimize-scanned-documents}

Straightens scanned pages, recognizes their text so it can be searched and
copied, and makes the files smaller.

**Steps:** Deskew PDF ▸ OCR PDF (English) ▸ Compress a PDF. **Result:** each
file with "_optimized" added to its name.

*Use it* on a folder of scans to make them searchable and easier to store.
Like [Combine scans into one searchable PDF](#combine-scans-into-one-searchable-pdf),
but each file stays a file of its own.

## Optimize for web and mobile {#optimize-for-web-and-mobile}

Makes the files smaller, then saves them for fast web view: the first page
shows while the rest downloads.

**Steps:** Compress a PDF ▸ Linearize PDF. **Result:** each file with "_web"
added to its name.

*Use it* for PDFs you put on a website or send to people who'll read them on
a phone.

## Publish sensitive information {#publish-sensitive-information}

Makes form fields and comments part of the page, removes hidden information,
then protects the files with a password, which it asks for when it starts.

**Steps:** Flatten PDF ▸ Sanitize PDF ▸ Protect PDF. **Result:** each file
with "_protected" added to its name.

*Use it* to share documents that contain personal or business information,
so nothing hidden comes along and only people with the password can open
them.

## Which one?

| You want to… | Use |
|---|---|
| Make one PDF of many files | [Combine files into one numbered PDF](#combine-files-into-one-numbered-pdf) |
| Make one searchable PDF of separate scans | [Combine scans into one searchable PDF](#combine-scans-into-one-searchable-pdf) |
| Make many scans searchable, each on its own | [Optimize scanned documents](#optimize-scanned-documents) |
| Send documents with a password | [Send a confidential copy](#send-a-confidential-copy) or [Publish sensitive information](#publish-sensitive-information) |
| Send documents for comments | [Mark as draft for review](#mark-as-draft-for-review) |
| Number pages for court | [Prepare documents for court](#prepare-documents-for-court) |
| Remove private information | [Prepare for distribution](#prepare-for-distribution) |
| Keep documents for years | [Archive documents](#archive-documents) |
| Put PDFs on a website | [Optimize for web and mobile](#optimize-for-web-and-mobile) |

## Related pages

- [](tool:pdf-workflow): running actions and making your own.
- [](tool:ocr-pdf), [](tool:compress-pdf), [](tool:pdf-to-pdfa): tools the built-in actions use.
