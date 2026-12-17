---
title: "Crop PDF"
summary: "Trim the margins of your pages by drawing a box on them, on one page, some pages or every page."
tools: [crop-pdf]
keywords: [crop, trim, cut margins, remove margins, white space, cut edges, page area, crop box]
options:
  allPages: "On: one box crops every page. Draw or change it on any page and it changes on all of them. Off: each page keeps its own box, and only pages with a box are cropped."
  flatten: "Cuts away what's outside the box for good, by turning each cropped page into a picture. Off (the usual way), the parts outside are only hidden: the file still holds them, and the crop can be changed later in other apps."
---

Crop PDF trims the edges of your pages. You draw a box on the page, and
everything outside it is hidden (it sets the page's
[crop box](glossary:crop-box)). Each page can have its own box, or one box can
crop every page the same.

## When to use it

- A scan has wide margins or dark edges from the scanner lid.
- You want to read a document with big margins more comfortably on a small
  screen.
- You need just one part of a page, such as a chart or a table.
- A slide or poster has crop marks or a border you don't want.

## How to use it

1. Open the PDF.
2. Choose **Crop PDF** in the **Edit** panel tab, or in **All tools** ▸
   **Edit**, or press {{key toolCrop}}.
3. The page shown starts with a box covering most of it. Drag on any page to
   draw a new box there.
4. Drag the box to move it, and drag its handles to resize it. The box shows
   its size in millimetres.
5. To crop every page the same, turn on **Use this box on all pages**.
   Otherwise, draw a box on each page you want to crop. The panel lists the
   pages that have one.
6. Click the button: **Crop 1 page**, **Crop 3 pages**, or **Crop all pages**.
7. The pages are cropped as one step that **Undo** {{key undo}} takes back.
   Save the document with **Save** {{key save}}.

{{shot tool-crop-pdf | Crop PDF with a crop box on the page; the area outside is shaded.}}

### Fine-tune the box with the keyboard

Click the box, then:

- The arrow keys move it 1 point; hold {{kbd Shift}} to move it 10 points.
- {{kbd Delete}} or {{kbd Backspace}} removes the box from that page.

**Clear box** in the panel also removes the box from the page shown.

## Options

{{options}}

## Limits

- Without **Flatten crop**, cropping hides the edges but doesn't remove them.
  The hidden parts are still in the file, so the file stays the same size, and
  anyone with the right tools can show them again. Use
  [Redact](tool:redact) to remove private content for good.
- **Flatten crop** turns cropped pages into pictures: their text can't be
  selected or searched, and links and form fields on them stop working.
- A box is at least about 4 mm (12 points) on each side.
- Cropping doesn't change the paper size a page prints on: printing scales the
  cropped page to the paper.

## Tips

- Crop the first page, turn on **Use this box on all pages**, then flip through
  the pages to check the box suits all of them.
- For pages of different sizes, leave **Use this box on all pages** off and
  draw a box on each.
- To make all pages the same paper size instead, use
  [](tool:fix-page-size).
- To cut a page into several pieces, use [](tool:divide-pages).

## Related tools

- [](tool:fix-page-size): make every page the same size.
- [](tool:divide-pages): split each page into two or more.
- [](tool:page-dimensions): see and change page sizes.
- [](tool:redact): remove content for good.
