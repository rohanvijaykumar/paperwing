---
title: "Email to PDF"
summary: "Turn saved emails (EML or MSG files) into PDFs, with the sender, recipients, date, subject, message and attachments."
tools: [email-to-pdf]
keywords: [email, e-mail, eml, msg, outlook message, mail to pdf, save email, archive email]
options:
  files: The emails to convert, saved as .eml or .msg files. Each email becomes its own PDF.
  pageSize: The paper size of the PDF. **A4** is used in most of the world, **Letter** and **Legal** in North America.
  ccBcc: Shows the people the email was copied to (CC and BCC) under the sender and recipients. Turn it off to show only From and To.
  attachments: Adds a box at the end of the message listing the email's attachments by name and size. Either way, the attachments themselves are put inside the PDF as file attachments.
---

Email to PDF makes a PDF of a saved email. The PDF starts with the email's
details (from, to, copied to, date and subject), followed by the message
itself, with its formatting and the pictures inside it. The email's
attachments travel inside the PDF as file attachments, and web links in the
message stay clickable.

## When to use it

- You need to keep an email as a record: an order, a booking, an agreement.
- You want to send an email to someone as a document, or print it neatly.
- You're collecting emails as evidence or for an archive.

## How to use it

1. Save the email from your mail program as a file. Most programs can save a
   message as .eml (often by dragging it to a folder); some save .msg.
2. In Paperwing, choose **Create ▸ From email**. It opens in a new tab.
3. Click **Add files** and choose your emails, or drag them onto the list.
4. Choose the **Page size**, and whether to include CC and BCC and the list of
   attachments.
5. Click **Convert to PDF**.
6. Each email opens as a PDF in its own tab. Check it, then save it with
   **Save as…** {{key saveAs}}.

## Options

{{options}}

## Limits

- Attachments are kept inside the PDF, but not shown on its pages. Open or
  save them with [](tool:edit-attachments) or [](tool:extract-attachments).
  Not every PDF app shows attachments.
- Pictures that the email loads from the internet (common in newsletters)
  don't show. Pictures sent inside the email do.
- The email's own styles are simplified, so a designed newsletter may look
  plainer than in your mail program. The text is all there.
- BCC is only known for emails you sent yourself, and only when your mail
  program saved it.
- Encrypted or signed-and-encrypted emails can't be read.

## Tips

- To keep a whole conversation as one document, convert each email, then join
  the PDFs with [](tool:merge-pdf).
- To find an email again later, the PDF's text is searchable: use
  **Find text** {{key find}}.

## Related tools

- [](tool:merge-pdf): joins several converted emails into one PDF.
- [](tool:extract-attachments): saves the email's attachments from the PDF.
- [](tool:pdf-to-pdfa): makes a copy for long-term archiving.
- [](tool:txt-to-pdf): plain text to PDF.
