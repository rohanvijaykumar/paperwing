---
title: "Add watermark"
summary: "Put a word such as CONFIDENTIAL, or a logo, across your pages, once or tiled, and see it on the page before you add it."
tools: [add-watermark]
keywords: [watermark, confidential, draft, logo, stamp text, overlay, background text, tile, diagonal text, see-through]
options:
  type: Whether the watermark is words (**Text**) or a picture (**Image**).
  layout: "**Single** puts one watermark on each page, where **Position** says. **Tiled** repeats it in rows across the whole page."
  text: The words to show. Any language works, including scripts such as Chinese, Japanese, Korean and Arabic.
  fontSize: How big the letters are. Dragging a corner of the watermark on the page changes this too.
  color: The colour of the letters.
  opacityText: How solid the watermark is. Low values let the page show through; 100 % hides what's under it.
  angleText: How far the words are turned. −45 ° runs them diagonally up the page; 0 ° is level.
  image: The picture to use, a PNG or JPEG file. A PNG with a see-through background works best for logos.
  scale: How big the picture is, compared with its own size. Dragging a corner of the watermark on the page changes this too.
  opacityImage: How solid the picture is. Low values let the page show through.
  angleImage: How far the picture is turned.
  position: Where a single watermark goes. Pick one of the nine spots, or drag the watermark on the page to put it anywhere.
  gapX: The space between watermarks side by side, as a share of the watermark's width.
  gapY: The space between rows of watermarks, as a share of the watermark's height.
  allPages: "On: the same watermark goes on every page in **Pages**. Off: each page can have its own settings. Go to a page and change the options, and they're kept for that page."
  pages: Which pages get the watermark, such as 1-3, 7. Empty means every page.
  flatten: Merges the watermark into each page by turning the page into a picture, so the watermark can't be removed. Text, links and form fields stop working, and the file usually gets bigger.
---

Add watermark places text, such as CONFIDENTIAL or DRAFT, or a picture such
as your logo, over your pages as a [watermark](glossary:watermark). It's semi-transparent, so the page still shows
through. You see it on the page as you set it up, and you can drag it to where
you want it.

## When to use it

- Mark a document as CONFIDENTIAL, DRAFT or COPY before you share it.
- Put your company logo faintly on every page.
- Fill a page with a repeated name or date so a printout is harder to pass off
  as another.

## How to use it

1. Open the PDF.
2. Choose **Add watermark** in the **Edit** panel tab, or in **All tools** ▸
   **Edit**.
3. Choose **Text** or **Image** under **Type**.
4. Type the text (or choose the picture), then set its size, colour,
   [opacity](glossary:opacity) and angle. The watermark appears on the pages as you change them.
5. Choose **Single** or **Tiled** under **Layout**. For a single watermark,
   pick a **Position**, or drag the watermark on the page. Drag one of its
   corners to make it bigger or smaller.
6. Choose which pages get it under **Pages**.
7. Click **Add watermark**. It goes into the document as one step that
   **Undo** {{key undo}} takes back.
8. Save the document with **Save** {{key save}}.

{{shot tool-add-watermark | Add watermark beside the document, with the watermark previewed on the page.}}

### A different watermark on some pages

1. Turn off **Apply to all pages**.
2. Go to a page and set the watermark for it.
3. Go to the next page and change the settings there. Each page keeps the
   settings you gave it.
4. Click **Add watermark**.

## Options

{{options}}

## Limits

- A text watermark is added as a picture of the words, so it can't be
  searched, selected or edited as text afterwards.
- Without **Flatten watermark**, the watermark is a separate layer on the page.
  It looks like part of the page, but someone with the right tools could
  remove it.
- **Flatten watermark** turns every page into a picture: text can't be
  selected or searched, and links and form fields no longer work.
- Only PNG and JPEG pictures can be used.
- In **Tiled** layout with a small watermark, Paperwing spaces the tiles out so
  a page never gets too many.

## Tips

- An opacity of 15 to 30 % keeps the page readable.
- For a logo, use a PNG with a see-through background.
- To mark only the first page, type 1 in **Pages**.
- Prefer a watermark people can't remove? Turn on **Flatten watermark** in
  **More options**, but keep an unflattened copy for yourself.

## Related tools

- [](tool:add-stamps): stamp APPROVED, PAID and others where you click.
- [](tool:header-footer): add a line of text at the top or bottom of pages.
- [](tool:page-numbers): number the pages.
- [](tool:flatten-pdf): merge comments and form fields into the pages.
