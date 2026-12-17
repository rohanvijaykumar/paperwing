---
title: "Scanner"
summary: "Scan paper into a PDF with a flatbed or document feeder, both sides included, clean the pages up and check them before the PDF is made."
tools: [scanner]
help: [scan]
keywords: [scan, scanner, create PDF from scanner, scan to PDF, flatbed, document feeder, ADF, duplex, both sides, two-sided, scan preset, scan settings, crop scan, preview scan, scan resolution, dpi, greyscale, black and white]
---

**Scanner** scans paper into a PDF. You choose your scanner and a few
settings, take a quick preview if you like, then scan one page or a whole
stack. The pages show as they arrive: you can turn them, move them, rescan or
delete one, and scan more, before Paperwing makes them into one PDF. Pages
are cleaned up as they come in, and their text can be recognized so the PDF
is searchable.

The window is called **Create PDF from scanner**. Its settings are on the
left; on the right, **Preview** shows what's on the glass and **Pages** shows
what you've scanned so far.

## When to use it

- You have a letter, receipt or form on paper and want it as a PDF.
- You have a stack of pages to put through the document feeder, printed on
  one side or both.
- You want a searchable PDF straight away: tick **Recognize text (OCR)**.
- You want to save a stack as several PDFs, say one file for every two
  pages.

## How to use it

1. Open it in one of these ways:
   - **Create ▸ From scanner**
   - **Menu ▸ Create PDF from scanner ▸ Scan…**
   - **Convert ▸ Create PDF from ▸ Scanner**, or **Scanner** in **All tools**
   - on a Mac, **File ▸ Create PDF from Scanner ▸ Scan…** in the menu bar.
2. Pick your scanner in **Scanner**. Paperwing looks for scanners as the
   window opens and says **Getting the scanner ready…** while it connects,
   which can take up to a minute. If your scanner isn't listed, see
   [Connecting scanners](page:scanning/scanners).
3. Choose a **Preset** that fits the paper, such as **Black and white
   document** or **Colour photograph**, or leave **My settings**.
4. Put the paper on the glass, or the stack in the feeder, and choose the
   **Source**: **Flatbed** or **Document feeder**.
5. On a flatbed, click **Preview** for a quick look. Paperwing finds the
   paper and draws a box around it. Drag the box's corners if you want to
   scan less or more.
6. Click **Scan**. The pages show under **Pages** as they arrive, already
   cleaned up.
7. Check the pages. Turn, move, rescan or delete any that need it (see
   [Check the pages](#check-the-pages)).
8. Scan more pages with **Scan more pages**, or click **Scan is complete**.
9. The PDF opens in a new tab named after the date and time, such as
   "Scan 2026-12-17 09.30.pdf". It isn't saved yet: save it with
   **Save as…** {{key saveAs}}.

{{shot scan-dialog | Create PDF from scanner: an invoice previewed on the glass, with the box around what will be scanned.}}

### Choose a scanner

**Scanner** lists every scanner Paperwing found, in alphabetical order.
Network scanners have "(network)" after their name. A scanner that Paperwing
can reach in more than one way (for example by its Windows driver and over
the network) is listed once; Paperwing uses the best way, and you can choose
another under **Options…** ▸ **Driver**.

- {{icon refresh}} **Refresh** looks for scanners again, after you've turned
  one on or plugged it in.
- **Add by IP address…** adds a network scanner Paperwing didn't find by
  itself. Type the address from the scanner's screen or its network settings
  page, such as 192.168.1.40.
- **Options…** holds the settings only some scanners have (see
  [Scanner options](#scanner-options)).
- **Import from a scanner app…**, last in the list, is for scanners that
  only work with their own app: see
  [Import from a scanner app](page:scanning/scanners#import-from-a-scanner-app).

Paperwing chooses the scanner you used last. Once you've scanned a page, the
scanner can't be changed, because the pages you scan go into one PDF.

### Presets

A preset is a set of image, clean-up and file size settings with a name.
The summary beside **Preset** tells you what it does, such as "Greyscale, A4,
300 dpi". Paperwing has six:

| Preset | What it's for |
|---|---|
| **My settings** | Your usual settings. Starts as Paperwing's defaults: colour mode found for each page, 300 dpi, pages straightened. |
| **Autodetect colour mode** | Colour, grey or black and white, decided for each page. |
| **Black and white document** | Text documents: black and white at 300 dpi, stray dots removed. The smallest files. |
| **Greyscale document** | Documents with pencil, shading or grey pictures: greyscale at 300 dpi, the paper whitened a little. |
| **Colour document** | Documents with colour: 300 dpi. |
| **Colour photograph** | Photos: colour at 600 dpi, high quality, not straightened. |

A preset remembers what you change. When you scan or finish with a preset
chosen, its settings are saved as they are then, so next time it starts the
way you left it. Changing the preset keeps the scanner, source, paper and
output you've chosen.

To keep a set of settings under its own name, click **Save as preset…**, type
a name and click **Save**. Your presets are listed after Paperwing's. Saving
with the name of a preset that's already there replaces it.

### Scan straight from a preset

**Menu ▸ Create PDF from scanner** lists every preset, yours included, under
**Scan…**. Choosing a preset opens the window with it and starts scanning as
soon as the scanner is ready: put the paper in first.

::: mac
The menu bar has the same list: **File ▸ Create PDF from Scanner**. It shows
Paperwing's six presets (with the Mac's American spelling), not the ones you
saved; use **Menu ▸ Create PDF from scanner** in the window for those.
:::

### Flatbed, feeder and both sides

- **Flatbed** scans one page from the glass. Put the page face down in the
  corner the scanner marks.
- **Document feeder** scans the whole stack. Then choose **Pages**:
  **Front sides**, or **Both sides** for pages printed on both sides.
- **Flip back sides (bound at the top)** turns every back page upside down.
  Tick it for pages printed to be turned over like a notepad, so the backs
  come out the right way up.

The **Source** setting only shows when your scanner has both.

**Both sides on a feeder that only scans one side.** You don't need a
two-sided scanner for two-sided pages. Choose **Both sides** and:

1. Click **Scan**. The fronts are scanned.
2. Turn the stack over, without shuffling it, and put it back in the feeder.
3. Click **Scan reverse sides**.
4. Paperwing puts each back after its own front: front 1, back 1, front 2,
   back 2… The backs come through last page first; Paperwing sorts that out.

Forgot to choose **Both sides**? After any feeder scan of front sides,
Paperwing offers **Scan reverse sides** anyway: turn the stack over and click
it. (See also [duplex scanning](glossary:duplex-scan).)

### Preview and the crop box

**Preview** scans the whole glass quickly, at low resolution, and shows it
under the **Preview** tab. Paperwing finds the paper on the glass and puts a
box around it: only what's inside the box is scanned, and **Paper size**
changes to **Custom (from preview)**.

- Drag a corner of the box to make it bigger or smaller. You can also click
  a corner and move it with the arrow keys; hold {{kbd Shift}} for bigger
  steps.
- To go back to a standard size, choose it in **Paper size**: the box
  changes to match.
- Changes to **Colour mode**, **Brightness**, **Contrast** and **Threshold**
  show on the preview straight away, so you can try them before you scan.

A document feeder can't preview pages: choose **Flatbed** to preview one.
Some scanners can't preview at all; the box then shows the part of the glass
that will be scanned.

### While it scans

The **Cancel** button becomes **Stop** while the scanner works, and the line
under the pages says how many have arrived. Click **Stop** to finish after the
page being scanned. The scanner's own messages, such as a paper jam or an
open cover, show there too, with what to do.

When a scan ends you can:

- **Scan more pages**: put the next page on the glass, or more pages in the
  feeder, and add them.
- **Scan reverse sides**: scan the backs of the stack you just scanned.
- **Scan is complete**: make the PDF.

The button you chose last time is the highlighted one, so pressing
{{kbd Enter}} repeats it. If you untick **Prompt to scan more pages**, the PDF
is made as soon as a scan ends, unless the backs still need scanning.

### Check the pages {#check-the-pages}

The **Pages** tab shows every page scanned so far, with a number. Each page
has buttons to:

- {{icon rotateLeft}} turn it counterclockwise, or {{icon rotateRight}}
  clockwise
- rescan it: scan just that page again, with the same settings, in its place
  (pages imported from a scanner app can't be rescanned)
- {{icon trash}} delete it.

Drag a page to move it, or select it and press {{kbd Ctrl+Left}} or
{{kbd Ctrl+Right}}. {{kbd Delete}} deletes the selected page.

Pages that **Remove blank pages** found blank are marked **Blank** and left out
of the PDF. Click **Keep** on one to put it back.

**Reorder** sorts the pages in one go:

| Choice | What it does |
|---|---|
| **Interleave** | Fronts and backs scanned as two batches, both in the same order: puts each back after its front. |
| **Deinterleave** | Undoes **Interleave**: odd pages first, then even pages. |
| **Alternate interleave** | Fronts and backs scanned as two batches, the backs in reverse order. |
| **Alternate deinterleave** | Undoes **Alternate interleave**. |
| **Reverse order** | Last page first. |

{{shot scan-review | The scanned pages, ready to check before they become a PDF.}}

To stop without keeping anything, click **Cancel**. If you have scanned pages,
the button first asks you to click again to discard them, so you can't throw
them away by mistake.

### Where the pages go

Choose under **Output**:

- **Create new PDF**: a new tab, not saved yet. This is the usual choice.
- **Append to file**: adds the pages to the end of a document. Pick one of
  your open documents, or **Browse…** for a PDF on your computer, which opens
  first. **Undo** {{key undo}} takes the pages out again.
- **Save multiple files**: saves the pages as several PDFs straight into a
  folder. Set **Pages per file** (1 makes a PDF of every page), a
  **File name prefix** ("Scan" gives "Scan 1.pdf", "Scan 2.pdf"…) and the
  folder with **Choose…**. Files already in the folder are never replaced: a
  number is added instead.

To put the pages in the middle of a document, use
[Insert pages from scanner](page:scanning/insert-pages).

### Recognize text while you scan

Tick **Recognize text (OCR)** and choose the **Language** of the text.
Paperwing recognizes the text after the pages are made into a PDF, so the
PDF opens ready to search and copy from. It's the same recognition as
[OCR PDF](tool:ocr-pdf).

## Options

Settings your scanner can't use are hidden, so you may see fewer than are
listed here. **Clean-up** and **File size** start closed: click their heading
to open them. What each clean-up setting does is explained in
[Cleaning up scans](page:scanning/clean-up).

### Scanner {#scanner-options-group}

| Option | Default | What it does |
|---|---|---|
| **Preset** | The one you used last, or **My settings** | A saved set of image, clean-up and file size settings. See [Presets](#presets). |
| **Scanner** | The one you used last | Which scanner scans. |

### Scanner options {#scanner-options}

**Options…** under **Scanner** opens these. They're kept for each scanner.

| Option | Default | What it does |
|---|---|---|
| **Driver** | **Automatic** | How Paperwing talks to the scanner, when it can in more than one way (for example **TWAIN**, **WIA** or **Network (eSCL)**). Try another if scans fail. Shown only when there's a choice. |
| **Show the scanner’s own window** | Off | Uses the scanner maker's own settings window instead of Paperwing's settings. Only for scanners that have one. |
| **Transfer method** | **Native** | How a TWAIN scanner sends the picture: **Native** or **Memory**. Try **Memory** if pages come out wrong or the scan stops. TWAIN only. |
| **Invert black and white images** | Off | Swaps black and white, for scanners that send black and white pages the wrong way round. Only affects **Black and white**. |
| **Stop when two sheets are fed together** | On | Stops the feeder when it pulls two sheets at once, so no page is missed. Only for feeders that can tell. |
| **Wait for a slow network scanner (seconds)** | 180 | How long to wait for a network scanner to send a page before giving up. |

### Pages

| Option | Default | What it does |
|---|---|---|
| **Source** | **Flatbed** | **Flatbed** (the glass) or **Document feeder**. Shown when the scanner has both. |
| **Pages** | **Front sides** | **Front sides** or **Both sides**. Shown for the feeder. |
| **Flip back sides (bound at the top)** | Off | Turns the backs upside down, for pages meant to be turned over at the top. Shown with **Both sides**. |

### Image

| Option | Default | What it does |
|---|---|---|
| **Colour mode** | **Autodetect** | **Autodetect** scans in colour and keeps each page in colour, grey or black and white, whichever it needs. **Colour**, **Greyscale** and **Black and white** make every page that. |
| **Threshold** | 128 | How dark a dot has to be to become black, from 0 to 255. Higher keeps fainter writing. Shown for **Black and white**. |
| **Resolution** | 300 dpi | How fine the scan is, in [dots per inch](glossary:dpi). 300 dpi suits documents; 600 dpi suits photos and small print, with bigger files. The choices are the ones your scanner offers. **Custom…** lets you type any **Custom resolution** the scanner allows. |
| **Paper size** | **A4**, or **Letter** in the US, Canada and some other countries | The size of the paper. **Custom (from preview)** is the box you set in the preview. **Auto-detect** lets the scanner find the paper's edges. **Whole glass** (flatbed) or **Largest size** (feeder) scans everything. **Custom size** lets you type the **Size** in **in** or **mm**. |
| **Orientation** | **Portrait** | **Portrait** or **Landscape**, for standard paper sizes. |
| **Brightness** | 0 | Lighter or darker, from -100 to 100. Paperwing applies it after the scan. |
| **Contrast** | 0 | More or less difference between light and dark, from -100 to 100. Paperwing applies it after the scan. |
| **Sharpness** | 0 | The scanner's own sharpening. Only for scanners that have it. |

### Clean-up

| Option | Default | What it does |
|---|---|---|
| **Deskew (straighten crooked pages)** | On | Turns pages that went in at an angle so their lines are level. |
| **Auto-crop to the page edges** | Off | Cuts away the scanner lid or background around the paper. |
| **Background removal** | **Off** | Makes the paper white and the background even: **Low**, **Medium** or **High**. |
| **Descreen (printed photos, magazines)** | Off | Smooths away the fine dot pattern of printed pictures. |
| **Text sharpening** | **Off** | Makes text crisper: **Low**, **Medium** or **High**. |
| **Despeckle (remove stray dots)** | Off | Removes small specks of dust and noise. |
| **Remove blank pages** | Off | Leaves blank pages out of the PDF. You can still keep any of them. |
| **Sensitivity** | 50 | How little may be on a page for it to count as blank. Higher leaves out pages with a little on them. Shown with **Remove blank pages**. |
| **Remove edge shadows** | Off | Whitens the dark bands along the edges of pages from a book or a lid left open. |
| **Auto-rotate pages (finds upside-down text)** | Off | Turns pages that went in upside down or sideways, by reading their text. |
| **Rotate all pages** | **No** | Turns every page **90° clockwise**, **180°** or **90° counterclockwise**. |

### File size

| Option | Default | What it does |
|---|---|---|
| **File size and quality** | Just left of the middle | The slider between **Small size** and **High quality**: how much detail colour and grey pages keep. |
| **Colour and greyscale** | **JPEG (smaller)** | **JPEG (smaller)** for small files, or **ZIP (lossless)** to keep every dot exactly, with bigger files. Black and white pages always use a lossless format that's very small. |
| **Compress after scanning (Compress a PDF)** | Off | Opens [](tool:compress-pdf) on the new PDF, to make it smaller still. For **Create new PDF**. |

### Output

| Option | Default | What it does |
|---|---|---|
| **Create new PDF** / **Append to file** / **Save multiple files** | **Create new PDF** | Where the pages go: see [Where the pages go](#where-the-pages-go). |
| **Pages per file** | 1 | For **Save multiple files**: how many pages go in each file. |
| **File name prefix** | Scan | For **Save multiple files**: the start of each file's name. |
| **Prompt to scan more pages** | On | Asks whether to scan more when a scan ends. Off: the PDF is made straight away. |
| **Recognize text (OCR)** | Off | Makes the PDF searchable. On when you start from [Scan & OCR](tool:scan-ocr). |
| **Language** | English | The language of the text, for **Recognize text (OCR)**. |
| **Make PDF/A compliant** | Off | Makes the new PDF a PDF/A file, for keeping for the long term. For **Create new PDF**. |
| **Add metadata (document properties)** | Off | Opens [](tool:edit-metadata) on the new PDF, to give it a title, author and so on. For **Create new PDF**. |

## Limits

- Scanning needs a scanner your computer can use, or a network scanner that
  needs no driver. See [Connecting scanners](page:scanning/scanners).
- Your own presets can't be renamed or deleted. Save over one with
  **Save as preset…** to change it.
- Network scanners added with **Add by IP address…** stay in the list; they
  can't be removed.
- **Compress after scanning**, **Make PDF/A compliant** and **Add metadata**
  only work with **Create new PDF**. With **Append to file** or **Save
  multiple files** they do nothing.
- **Auto-rotate pages** reads English text, so it may not turn pages in
  other scripts.
- If a page can't be made PDF/A compliant, the scan opens as it is: use
  [](tool:pdf-to-pdfa) on it afterwards.

## Tips

- For everyday letters and forms, **Black and white document** at 300 dpi
  gives small, sharp files. Use **Greyscale document** if there's pencil or
  shading.
- Scanning a book? Tick **Remove edge shadows** and **Deskew (straighten crooked
  pages)**.
- A page came out crooked or blurred? Use the page's rescan button instead of
  starting again.
- To clean up a PDF you scanned earlier, use
  [Enhance scanned pages](tool:enhance-scan).
- Press {{kbd Esc}} to close the window (it asks first if you have pages).

## Related tools

- [Connecting scanners](page:scanning/scanners): getting your scanner listed.
- [Cleaning up scans](page:scanning/clean-up): what each clean-up setting does.
- [Insert pages from scanner](page:scanning/insert-pages): add scanned pages to an open PDF.
- [](tool:ocr-pdf): make a PDF you already have searchable.
- [](tool:enhance-scan): clean up pages scanned earlier.
