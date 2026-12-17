---
title: "Printing"
summary: "Print a document with a preview, choose pages, paper and size, print several pages to a sheet or a booklet, and decide whether comments print."
keywords: [print, printer, printing, page range, copies, two-sided, double-sided, duplex, black and white, greyscale, paper size, a4, letter, landscape, fit to page, actual size, scale, pages per sheet, booklet, comments, summarize comments, save as pdf]
help: [print]
---

Paperwing has its own print dialog, the same on Windows, macOS and Linux. The
preview shows exactly the sheets that will come out of the printer, and the
printer gets the real PDF, so text stays sharp.

## Print a document

1. Click **Print** {{icon print}} above the document, press {{key print}}, or
   choose **Menu ▸ Print…**.
2. Check the printer, and the pages to print.
3. Change any other settings. The preview follows each change.
4. Click **Print**.

A message says when the document has gone to the printer. Paperwing
remembers your settings (apart from which pages) for the next time, and picks
the printer you used last, or your computer's default printer.

{{shot print-dialog | The print dialog: the preview on the left, the settings on the right.}}

## The preview

The left side shows the first sheet of paper as it will print. When there's
more than one, use **Previous sheet** and **Next sheet** {{icon chevronLeft}}
{{icon chevronRight}} under it; "Sheet 2 of 8" says where you are. With
**Black and white** chosen, the preview is grey too.

## Printer

| Setting | What it does |
| --- | --- |
| **Printer** | Which printer to use. |
| **Copies** | How many copies, from 1 to 99. |
| **Colour** | **Colour**, or **Black and white**. |
| **Two-sided** | **Off** prints on one side. **Flip on long edge** prints both sides for pages you turn like a book. **Flip on short edge** suits pages you flip upwards, like a notepad, and booklets. |

If no printer is set up on your computer, the dialog says "No printers
found." You can still click **Save as PDF…**.

## Pages to print

| Setting | What it does |
| --- | --- |
| **All** | Every page. |
| **Current page** | Only the page you're looking at (its number is shown). |
| **Pages** | The pages you type, such as `1-3, 5`. Separate pages and ranges with commas. A range can go backwards (`8-6` prints 8, 7, 6), and pages print in the order you type them. Clicking in the box chooses **Pages**. |
| **Odd or even pages** | **All pages**, **Odd pages only** or **Even pages only**, of the pages chosen above. Use odd, then even, to print both sides by hand. |
| **Reverse pages** | Prints the last page first, so pages come out in order on printers that stack them face up. |

If the pages you type aren't right, the dialog tells you, for example "Pages
go from 1 to 12".

## Paper

| Setting | What it does |
| --- | --- |
| **Paper size** | **Letter**, **Legal**, **Tabloid**, **A3**, **A4** or **A5**. At first it's the usual size where you live (Letter in North America and parts of Latin America, A4 elsewhere). |
| **Orientation** | **Auto portrait/landscape** turns each sheet to suit its page. Or choose **Portrait** or **Landscape** for all of them. |

## Page sizing & handling

Choose one of three ways to put pages on paper: **Size**, **Multiple** or
**Booklet**.

### Size

One page on each sheet.

| Setting | What it does |
| --- | --- |
| **Size** | **Shrink oversized pages** (the default) makes pages that are too big for the paper smaller, and leaves the rest at their real size. **Fit** makes every page as large as fits the paper, smaller or larger. **Actual size** prints at the page's real size, even if parts fall off the paper; use it for forms or drawings that must measure right. **Custom scale** prints at the size you choose. |
| **Scale (%)** | With **Custom scale**: how large to print, from 1% to 1000% of the real size. |

### Multiple

Several pages, made smaller, on each sheet ([n-up](glossary:n-up)).

| Setting | What it does |
| --- | --- |
| **Pages per sheet** | 2, 4, 6, 9 or 16. |
| **Page order** | The order the pages fill the sheet: **Horizontal** (across, then down), **Horizontal reversed**, **Vertical** (down, then across) or **Vertical reversed**. |
| **Print page border** | Draws a thin line around each page. |

### Booklet

Prints the pages so that, once the sheets are folded in half and stacked, they
read in order as a booklet. Choosing **Booklet** sets **Two-sided** to **Flip
on short edge**.

| Setting | What it does |
| --- | --- |
| **Booklet subset** | **Both sides**, or **Front side only** and **Back side only** to print each side separately. |
| **Binding** | Where the fold is: **Left** for most languages, **Right** for languages written right to left, such as Arabic or Hebrew. |

No two-sided printer? Print with **Front side only**, put the printed stack
back in the printer, then print again with **Back side only**.

To make a booklet as a PDF instead of printing it, use [](tool:pdf-booklet).

## Comments & forms

What's filled in on a form always prints. Comments print as you choose:

| **Include** | What prints |
| --- | --- |
| **Document and markups** | The pages with every comment and markup on them: highlights, drawings, shapes, text boxes and stamps. |
| **Document and stamps** | The pages and their stamps, but no other comments. |
| **Document** | Only the pages, with no comments. |

**Print note icons**, with **Document and markups**, also prints the small
icons of sticky notes. They're left out unless you turn this on.

### Print a summary of the comments

**Summarize comments…** prints a list of the comments instead of the
document, for example to review them on paper.

1. Click **Summarize comments…**.
2. Choose a layout: **Document and comments side by side** (each page with its
   comments beside it, joined by lines), **Document, then its comments** (each
   page with numbers by its comments, then a list of them) or **Comments only**
   (a list of who wrote each comment, when, and the replies).
3. Choose **Sort comments by** (**Page**, **Author**, **Date** or **Type**) and
   the **Font size**. Turn on **Include pages with no comments** if you want
   every page.
4. Click **Summarize**.

The dialog then says "Printing a summary of … comments instead of the
document." The pages and paper you chose still apply. **Summary options…**
changes the summary; **Print the document** goes back to printing the pages.

See [Managing comments](page:comments/manage).

## Save as PDF

**Save as PDF…** saves the sheets exactly as the preview shows them, as a new
PDF, instead of printing. Use it to keep a copy of a booklet or of four pages
per sheet, or to print it later on another computer. A comment summary is
saved as "… - comment summary.pdf".

## Tips

- Press {{kbd Esc}} or click **Cancel** to close the dialog without printing.
- For a document that has to be printed at an exact size (a form, a plan),
  choose **Actual size** and check that your printer isn't set to scale it.
- To always print several pages to a sheet as a file, use [](tool:n-up-pdf).
