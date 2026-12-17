---
title: "Fix page size"
summary: "Make every page of a PDF the same paper size, such as A4 or Letter, scaling each page's content to fit."
tools: [fix-page-size]
keywords: [page size, resize pages, standardize, uniform size, A4, letter, scale pages, change paper size, mixed page sizes, normalize]
options:
  size: "The size every page gets: A4, Letter, Legal, A3, A5, Tabloid, or **Custom** to type your own."
  width: The page width, when **Page size** is **Custom**.
  height: The page height, when **Page size** is **Custom**.
  units: "Whether **Width** and **Height** are in **Inches** or **Millimetres**. Shown for **Custom**."
  orientation: "**Auto: keep each page's** makes landscape pages landscape and portrait pages portrait at the new size. **Portrait** or **Landscape** makes every page that way round."
  scaling: "**Fit** shrinks or enlarges each page's content until all of it fits, centred, which may leave margins. **Fill** enlarges it until the new page is covered, which may cut a little off two edges."
  background: The colour of any margins **Fit** adds. White by default.
---

Fix page size gives every page of the open document the same size. Each
page's content is scaled to the new size and centred. The open document
changes; take it back with **Undo** {{key undo}}.

## When to use it

- A document combined from several sources has pages of all sizes and prints
  unevenly.
- A US Letter document has to be sent as A4 (or the other way round).
- Scanned pages came out at slightly different sizes.

## How to use it

1. Open the PDF. To see which sizes it has, try
   [Page dimensions](tool:page-dimensions) first.
2. Choose **Fix page size** in **All tools ▸ Optimize & repair**, or search for
   "page size".
3. Choose the **Page size**, or **Custom** and type the **Width** and
   **Height**.
4. Choose the **Orientation**: leave it on **Auto: keep each page's** to keep
   landscape pages landscape.
5. Choose **Fit** (nothing cut off) or **Fill** (no margins).
6. Click **Fix page size**.
7. Check the pages, then save with **Save** {{key save}}.

## Options

{{options}}

## Limits

- Every page is changed, even those already the right size. To change only
  some pages, use the **Page size** task in
  [Organize pages](tool:pdf-multi-tool).
- Each page is redrawn on a new page: text stays text, but links, comments and
  form fields aren't kept, and the document's bookmarks and properties (such
  as its title) may not survive. The **Page size** task in Organize pages
  keeps all of these.
- Scaling changes the size of everything on the page, text included: a Letter
  page fitted to A4 gets slightly smaller.

## Tips

- If only a few pages differ, Organize pages offers to resize them for you:
  click **Resize** on its note.
- **Fill** suits scans with wide white edges; **Fit** suits documents with
  content right to the edge.

## Related tools

- [](tool:page-dimensions): see the size of every page.
- [](tool:pdf-multi-tool): resize chosen pages, keeping links and comments.
- [](tool:crop-pdf): trim pages instead of scaling them.
- [](tool:n-up-pdf): put several pages on each sheet.
