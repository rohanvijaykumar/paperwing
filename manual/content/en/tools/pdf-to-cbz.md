---
title: PDF to CBZ
summary: Turn a PDF comic, manga or picture book into a CBZ comic archive for comic-reader apps, with optional ComicInfo details.
tools: [pdf-to-cbz]
keywords: [comic, cbz, comic book archive, manga, comicinfo, comic reader, graphic novel, picture book]
options:
  format: "The picture format of the pages inside the archive. **JPEG** gives small files and suits most comics. **PNG** keeps every detail (larger files). **WebP** is smaller than JPEG at the same quality, but some older comic readers can't show it."
  quality:
    text: How much detail the pictures keep, from 50 % to 100 %. Higher quality makes a larger archive.
    when: Shown when **Image format** is **JPEG** or **WebP**.
  scale: How big the page pictures are, from 1 × to 4 × the page's size. 2 × looks good on most screens; choose more for large, sharp tablet screens.
  greyscale: Saves the pages in shades of grey. Good for black-and-white comics and e-ink readers, and makes the file smaller.
  manga: Marks the comic as read from right to left, so comic readers turn the pages the manga way. It's saved in the ComicInfo details, so it only works with **Add ComicInfo metadata** on.
  metadata: Adds the details below to the archive (as ComicInfo.xml, and in the forms other comic apps read), so comic readers and library apps can show and sort by them. Turn it off for a plain archive of pictures.
  title: The comic's title. Filled in with the document's name; leave it blank to use that name.
  series: The name of the series the comic belongs to.
  number: The issue number, 0 or more, in steps of 0.1 (for example 12 or 12.5). Leave it blank to leave it out.
  volume: The volume number, a whole number from 1. Leave it blank to leave it out.
  author: The comic's writer or writers.
  publisher: Who published the comic.
  tags: Tags or genres, separated by commas (for example "Fantasy, Adventure").
  year: The year it was published, between 1900 and 2100.
  rating: Your rating, from 0 to 5 in steps of 0.5.
---

PDF to CBZ turns the pages of the open PDF into pictures and packs them in a
CBZ file: the comic book archive that comic-reader apps open. You can add the
comic's details (title, series, issue, authors…) so reader apps file it
properly.

## When to use it

- You have a comic or manga as a PDF and read comics in a comic-reader app.
- You want a picture book or a photo album to page through on a tablet.
- You're building a comic library and want the details filled in.

## How to use it

1. Open the PDF.
2. Choose **PDF to CBZ** in the **Convert** panel tab, under
   **Export PDF to** (or **Comic book (.cbz)** in **Export to**).
3. Choose the **Image format**, **Image quality** and **Scale**.
4. Under **More options**, turn on **Manga (right to left)** if needed, and
   fill in the details you know.
5. Click **Convert to CBZ**.
6. Paperwing asks where to save the .cbz file. Choose a folder and a name.

## Options

The first options decide how the pages look. **More options** has the
reading direction and the ComicInfo details; any you leave blank are left out.

{{options}}

## Limits

- Every page becomes a picture: text in the PDF can't be searched or copied in
  the archive.
- All pages are included. To leave some out, first make a PDF of the pages you
  want with [](tool:extract-pages).
- A higher **Scale** with **PNG** makes very large archives. Try **JPEG** at
  85 % first.
- Comic readers differ in which ComicInfo details they show.

## Tips

- For black-and-white manga on an e-ink reader, turn on **Greyscale** and
  **Manga (right to left)**.
- To turn a CBZ back into a PDF, use [](tool:cbz-to-pdf).

## Related tools

- [](tool:cbz-to-pdf): the opposite direction.
- [](tool:pdf-to-jpg): pages as separate pictures.
- [](tool:extract-pages): picks the pages to include.
