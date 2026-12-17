---
title: "Metadata"
summary: "See a PDF's hidden details, such as its title, author and the dates it was made and changed, change them, or remove them all before you share the file."
tools: [view-metadata, edit-metadata, remove-metadata]
keywords: [metadata, properties, document info, title, author, subject, keywords, creator, producer, creation date, modified date, XMP, custom fields, remove metadata, strip metadata, privacy]
options:
  edit-metadata:
    title: "The document's title. Many apps show it in their title bar instead of the file name, and search engines show it for PDFs on the web."
    author: "Who wrote the document."
    subject: "What the document is about, in a few words."
    keywords: "Words that help find the document in a search, such as `invoice, 2026, acme`. Separate them with commas."
    creator: "The app the document was first made in, such as a word processor. Usually left as it is."
    producer: "The software that turned it into a PDF. Usually left as it is."
    created: "When the document was made. Leave it empty to keep the date the document has."
    modified: "When the document was last changed. Leave it empty to use the current date and time."
    custom: "Your own fields, each a name and a value, such as a department or a project number. Click **Add custom field** for another. The rows you see replace all the document's custom fields: remove a row to remove that field."
    custom.key: "The field's name, such as `Department`. A row with no name is left out."
    custom.value: "The field's value, such as `Marketing`. A row with no value is left out."
---

Every PDF can carry [metadata](glossary:metadata): details about the file
that aren't on its pages, such as its title, its author, the app it was made
in and when it was made and last changed. Other apps show these details, and
anyone you send the file to can read them. Three tools work with them:

- **View metadata** shows everything the document says about itself.
- **Edit metadata** changes the title, author and other details.
- **Remove metadata** clears them all.

## When to use it

- You want to know who made a PDF, with what, and when.
- A PDF shows the wrong title in other apps, or none, and you want to set it.
- You're sending a file outside your company and don't want your name or old
  dates to go with it.
- You want to tag documents with your own fields, such as a project number.

## How to use it

### See the metadata

1. Open the PDF.
2. Choose **View metadata** in **All tools ▸ Organize & manage**, or search
   for "metadata". The details show straight away, in three parts:
   - **Document info**: the title, author, subject, keywords, who made the
     PDF, when it was **Created** and **Modified**, and any custom fields.
     Fields with nothing in them say **Not set**.
   - **Form fields**: the name and value of each fillable field, if the
     document is a form.
   - **XMP metadata**: the same kind of details in a second, more detailed
     form ([XMP](glossary:xmp)) that some apps write.
3. To copy the details, click **Copy as JSON**. Only the **Document info**
   part is copied, in a form other programs can read.

Nothing in the document changes. **Read metadata** reads it again, for
example after you've changed it.

### Change the metadata

1. Open the PDF.
2. Choose **Edit metadata** in **All tools ▸ Organize & manage** or
   **All tools ▸ Edit**. Every box starts with what the document has now.
3. Change the boxes you want. Under **Custom fields**, click
   **Add custom field** to add your own.
4. Click **Apply changes**. The document changes straight away:
   **Undo** {{key undo}} puts the old details back.
5. Save the document with **Save** {{key save}} to keep the changes.

### Remove the metadata

1. Open the PDF.
2. Choose **Remove metadata** in **All tools ▸ Protect**, or search for
   "metadata".
3. Click **Remove metadata**. The panel lists what goes: the title, author,
   subject and keywords; the creator and producer; the dates; the
   [XMP](glossary:xmp) metadata; the document's IDs; and private data some
   apps keep in a PDF.
4. Save the document with **Save** {{key save}}. **Undo** {{key undo}} brings
   the details back if you haven't saved yet.

## Options

### View metadata

{{tool-card view-metadata}}

View metadata has no options. **Copy as JSON** copies what it shows.

{{options view-metadata}}

### Edit metadata

{{tool-card edit-metadata}}

{{options edit-metadata}}

### Remove metadata

{{tool-card remove-metadata}}

Remove metadata has no options.

{{options remove-metadata}}

## Limits

- **Producer** and **Modified** usually show the software and the time
  Paperwing read the document, not what the file had before. **Creator** and
  **Created** do the same when the file had none. Type the values you want, or
  clear **Modified** to use the current time.
- **Edit metadata** changes the document info only, not the
  [XMP](glossary:xmp) metadata. Some apps prefer XMP, so they may still show
  the old title or author. To get rid of the old XMP, run **Remove metadata**
  first, then **Edit metadata**.
- Dates are set to the minute, in your computer's time zone.
- Removing metadata doesn't touch what's on the pages, nor comments,
  attachments or hidden layers. To remove those too, use
  [Sanitize PDF](tool:sanitize-pdf).
- Metadata of a password-protected PDF can't be changed. Remove the password
  first with [](tool:unlock-pdf).

## Tips

- The title is what many apps show in place of the file name, so it's worth
  setting before you publish a PDF on the web.
- Check with **View metadata** before you send a file: it shows what the
  person you send it to can see.

## Related tools

- [](tool:sanitize-pdf): remove metadata along with comments, attachments,
  scripts and other hidden content.
- [Document properties](page:viewing/properties): the file name, location,
  page count and page size.
- [Attachments](page:tools/attachments): files a PDF carries.
