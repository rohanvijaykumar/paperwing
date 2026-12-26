---
title: Privacy
summary: Your files stay on your computer. This page lists every time Paperwing goes online, what it sends, and how to turn it off.
keywords:
  [
    privacy,
    offline,
    internet,
    network,
    data,
    telemetry,
    analytics,
    tracking,
    account,
    upload,
    cloud,
    what is sent,
    firewall,
    gdpr,
    confidential,
    security,
  ]
---

::: privacy Your files never leave your computer
Everything Paperwing does to your documents, it does on your computer. Your
PDFs are never uploaded anywhere. Paperwing has no accounts, no analytics and
no [telemetry](glossary:telemetry): it doesn't track what you do or report
how you use it.
:::

Paperwing works offline. It goes online only for the few things listed below:
to look for updates, to download a few engines the first time you need them,
for the timestamp and certificate checks you ask for, and to send problem
reports when you choose to.

## Every time Paperwing goes online

### Checking for updates

Paperwing asks the project's GitHub releases page whether there's a new
version, a few seconds after it starts and every two hours while it's open.
Nothing else is sent, and nothing downloads until you choose **Update** or
**Download**.

To turn it off: **Menu ▸ Preferences…**, then under **Startup**, turn off
**Check for updates**. You can still check yourself with **Help ▸ Check for updates…**. See [Updates](page:getting-started/updates).

### The Office conversion engine (once)

Word, Excel and PowerPoint to PDF need an engine (LibreOffice) that isn't
included, to keep the download small. The first time you use one of those
tools, Paperwing downloads it once (about 75 MB) from the project's GitHub
releases, and checks it hasn't been changed on the way (against its
[hash](glossary:hash)). Your file isn't sent anywhere: the conversion happens
on your computer.

### Text recognition in other languages (once per language)

Recognizing text ([OCR](glossary:ocr)) in English works offline. For other
languages, Paperwing downloads that language's data (a few MB) from jsDelivr,
a public download service, the first time you use it. For languages that
don't use the Latin alphabet, the font for the recognized text also comes
from a download service. Only the language data is downloaded; your pages
aren't sent.

### Fonts for some languages (once)

When a document uses a font it doesn't include, Paperwing draws the text with
a similar font. The one for Latin-alphabet text comes with Paperwing. The
fonts for Chinese, Japanese, Korean, Arabic and Hebrew text are downloaded
the first time they're needed, as is the Latin font that
[Edit text & images](tool:edit-pdf-text) uses. Only the font is downloaded.

### Timestamps

When you [add a timestamp](tool:timestamp-pdf), or sign with one, Paperwing
contacts the timestamp server you chose. It sends only a
[hash](glossary:hash) of the document, a short code worked out from it that
can't be turned back into the document. If the server needs a username and
password, they go to that server only.

### Signing and checking signatures

When you [sign with a certificate](tool:digital-sign-pdf) or
[validate signatures](tool:validate-signature-pdf), Paperwing may look up the
certificate's issuers and whether it has been cancelled (revoked), at the web
addresses written in the certificate itself.

### Requesting a signature

[Request signature](tool:request-signature) opens an email in your own email
app, with the PDF attached. Paperwing sends nothing itself. The person who signs
uses a page on paperwingapp.com that works entirely in their browser: the PDF
isn't uploaded, and the page keeps nothing. Paperwing keeps a copy of what you
sent on your computer for a year, which you can delete in **Preferences**.

### Report a problem

**Help ▸ Report a problem…** sends what you write, and the screenshots or
recording you add, only when you click **Send**. It goes to Paperwing's report
service (report.paperwingapp.com), which posts it publicly as an issue on
Paperwing's GitHub page.

- It never sends a document, a document's name or where it is.
- It adds a few details to help find the problem (Paperwing's version, your
  system, the screen size, the theme and language, which tool was open and how
  many documents, and recent error messages). You see each one before sending,
  and can untick any of them.
- An email address, if you give one, goes privately to the maintainer and
  isn't posted.
- While update checks are on, the last step also sends your report's summary
  line, to look for the same problem already reported.
- **Help ▸ My reports**, while update checks are on, asks what became of your
  reports and fetches the maintainer's replies: when Paperwing starts, about
  every three hours while it's open, and when you open My reports. A reply you
  write there is posted on the report's issue, without your name.

See [Reporting a problem](page:help/report-problem).

### Scanning

Paperwing talks only to your scanner: over USB, or on your local network for
network scanners (it looks for them on your network, and nowhere else).

### Links you click

Paperwing never opens a web page by itself. Links in **Help** (such as
**Paperwing website** and **Paperwing on GitHub**) and links in a PDF open in
your web browser only when you click them. A link in a PDF shows its address
first, so you can see where it goes.

### Engine addresses you set yourself

**Menu ▸ Preferences…** has an **Advanced** section where you can change where
a few of Paperwing's engines load from. Paperwing's own engines come with it;
if you point them at a web address instead, they load from there.

## What Paperwing never does

- It never uploads your documents.
- It never sends their names, their contents or where they're kept.
- It never sends what you do in the app.
- It doesn't send filled-in forms anywhere: a form's submit buttons aren't run.
  Scripts in forms run in a closed-off space where they can't reach your files
  or the internet. (You can turn them off with **Run form scripts** in
  **Preferences**.)

## In an organization

An organization that manages your computer can turn off update checks and
Report a problem for everyone, with [policies](glossary:policy). Then Paperwing
never checks for updates, and never sends or offers problem reports. **About Paperwing** says "Some features are managed by your organization." See
[Policies](page:admin/policies).
