---
title: "PDF overlay"
summary: "Put the pages of another PDF on top of (or behind) the open document's pages, such as a letterhead, a form background or a stamp."
tools: [overlay-pdf]
keywords: [overlay, underlay, letterhead, background, stationery, stamp page, stack pages, merge layers, put on top, watermark pdf]
options:
  overlay: "The PDF to put on (or behind) the open document. The open document is the base; the file you add is the overlay. Once you've added it, the other options appear."
  mode: "**Overlay: on top** draws the other PDF over your pages, like a stamp. **Underlay: behind** puts it behind them, like printed stationery; it only shows through where your pages are see-through (no white background)."
  pages: The pages of the open document to apply it to. Leave it blank for every page.
  repeat: "On, the overlay's pages are used again from its first page when your document is longer: a one-page letterhead goes on every page. Off, its page 1 goes on your page 1, page 2 on page 2, and pages past its end get nothing."
---

PDF overlay places the pages of a second PDF on your document's pages, either
on top or underneath, as if the two were printed on the same sheet. Page 1 of
the other PDF goes on page 1, page 2 on page 2, and so on. The open document
changes; take it back with **Undo** {{key undo}}.

## When to use it

- You want your letter printed on your company letterhead, which you have as a
  PDF.
- A form's blank background and its filled-in text are in two files.
- You want the same "Draft" or "Copy" page stamped on every page.

## How to use it

1. Open the document that should be the base.
2. Choose **PDF overlay** in **All tools ▸ Organize & manage**, or search for
   "overlay".
3. Add the other PDF under **PDFs**.
4. Choose **Overlay: on top** or **Underlay: behind** in **Mode**.
5. In **Pages**, type the pages to apply it to, or leave it blank for all.
6. Leave **Repeat the overlay if the base is longer** on to use a one-page
   overlay on every page.
7. Click **Apply overlay** (or **Apply underlay**).
8. Check the pages, then save with **Save** {{key save}}.

## Options

{{options}}

## Limits

- An overlay page bigger than your page is shrunk to fit and centred; a
  smaller one is centred at its own size, not enlarged. Files with the same
  page size line up best.
- With **Underlay: behind**, a page with a solid background (scans, and some
  exported documents) hides what's behind it. Use **Overlay: on top** with a
  see-through overlay instead, or open the letterhead as the base and overlay
  the letter on it.
- Overlaid content becomes part of the page: it can't be moved or removed
  separately afterwards (Undo takes it back before you save).

## Tips

- For text or an image on every page, [Add watermark](tool:add-watermark) and
  [Add stamps](tool:add-stamps) are simpler and let you choose position and
  size.
- To add a header or footer, use [Header & footer](tool:header-footer).

## Related tools

- [](tool:add-watermark): text or a picture on every page.
- [](tool:add-stamps): stamps you can place yourself.
- [](tool:merge-pdf): put files one after another instead of on top.
