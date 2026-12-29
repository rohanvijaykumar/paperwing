## Paperwing 2.2.3

This update lets you email a PDF to be signed, with no account for you or the person signing, and drag
pages out of a PDF into a folder, an email or another document. It also closes two ways that hidden or
unredacted text could go out in a copy. If you're coming from an older version, everything new in
2.2.2, 2.2.1, 2.2, 2.1 and 2.0 is listed below too.

### New in 2.2.3

- **Request signature.** Mark where someone signs and email them the PDF from your own email app. They
  sign it in their browser at paperwingapp.com/sign and email it back. When you open it, Paperwing says
  whether only the marked fields were filled in, what's missing, or what else changed. Nothing is
  uploaded, and neither of you needs an account. Several people can sign, one after the other. It's in
  the Share menu, E-Sign, All tools and Prepare a form.
- **Drag pages out of a PDF.** Drag pages from Page thumbnails or Organize pages to the desktop, a
  folder or an email, and they arrive as one PDF. Hold them over another document's tab and drop them
  among its pages: they're copied, or moved with Shift held. On the empty part of the row of tabs they
  become a new document.
- **Copy, cut and paste pages.** Hold Ctrl (Option on a Mac) while you drag to copy pages within the
  document, or right-click a thumbnail for Cut, Copy and Paste after, in this document or another.
- **Extract pages can delete the pages afterwards,** once they're open or saved. Pictures dropped on the
  thumbnails become pages, and files dropped on Organize pages go where you drop them.
- **The dot on Help says what it's about:** green for a newer version, blue for a reply to one of your
  reports.

### Fixed in 2.2.3

- **Text marked for redaction but not redacted yet could go out in a copy.** Sharing, Save a copy,
  exporting, splitting and Batch actions now ask first, as Save does. Redactions applied to marks that
  came with the file are saved, and redacted words are taken out of the title, bookmarks and
  attachments of shared files too.
- **Hidden layers stay hidden** in pages you extract, copy or insert. They used to show in the new PDF.
- **Filled-in form pages keep their own answers** when you put them in a document whose fields have the
  same names.
- **Signatures, form fields and watermark settings stay on their page** when you move, add or delete
  pages before applying them.
- **A signature put over a signature field shows,** also one added in a browser.
- **Libraries with known security problems are updated,** with a newer Electron.

### New in 2.2.2

- **The Paperwing manual.** Help ▸ Paperwing manual opens it in its own window, with no internet
  needed. Press F1 for the page about what you're doing, or the ? in a tool's panel for that tool's
  page. The command search finds manual pages too, and Help ▸ Manual as a PDF… saves the whole
  manual to read or print.
- **Replies are easier to notice.** When the maintainer replies to a problem you reported, Help has a
  dot until you've read it, and My reports says how many replies are new. Paperwing looks for replies
  about every three hours while it's open, only while "Check for updates" is on.
- **Your pinned tools come first on Home,** under Your tools, with common tools filling the rest of
  the row.
- **Make Paperwing your default PDF app** from Preferences, on Windows and Linux. It works for the
  Windows portable version and the AppImage too, which weren't offered for opening PDFs before.
- **Preferences in three tabs:** General, Documents and Advanced, so there's no long page to scroll.

### Fixed in 2.2.2

- **Very large PDFs save.** A PDF over about 500 MB, or two large ones open together, could be opened
  and changed but not saved. How large a file can be now depends on your computer's memory, up to
  2 GB. "Saving…" shows from the start.
- **Scanning hundreds of pages** no longer gets stuck while recognizing text, and Stop works at any
  time, with your scanned pages kept. Text recognition is faster too: a 10-page scan takes 24 s
  instead of 80 s. Straight pages with columns, charts or photos are no longer tilted.
- **OCR reads scans that have a stamp, Bates number, header or footer typed on them.** It used to skip
  them. Compare reads them too, and Redact and Read aloud tell you when a page is one.
- **⌘Q quits Paperwing on a Mac.** It only closed the window.
- **After a crash,** tabs you had just opened and preferences you had just changed are kept, and your
  unsaved changes stay until you have them open again.
- **On Windows, Paperwing is in the list of apps** in Settings ▸ Apps ▸ Default apps, so you can find
  it there to open your PDFs. Before, you had to search for .pdf. It also stays in Open with when
  another PDF app is installed or removed.
- **Markups no longer blink off** for a moment as a PDF opens on a slow or busy computer.
- **Enhance scanned pages** no longer shows comments twice, and says when a page's text became part of
  the picture.

### New in 2.2.1

- **Copy, paste and duplicate shapes and comments.** In Edit text & images, shapes, images and
  text blocks copy and paste with Ctrl+C / Ctrl+V, onto another page or into another open
  document, and Ctrl+D duplicates them. On the page, comments, shapes, lines, ink, text boxes,
  notes and stamps copy, paste and duplicate the same way (or Duplicate in their menu). Each paste
  is one Undo step.

### Fixed in 2.2.1

- **Selecting text with the pointer** now follows the order the page is read in. On pages printed
  from a web page (boxed notes, numbered lists, key labels), a drag skipped lines and jumped
  about. What's highlighted, copied, marked up and read aloud all go by that order. Dragging into
  the space between pages takes nothing of the next page, and dragging to the top or bottom of the
  view scrolls it, so a selection can go on onto the next page.
- **Long documents open at once.** A long document full of links (a 500-page manual, say) showed
  blank pages for several seconds, every time it was opened. Its first page now shows in about a
  second, and the page you're on gets its links and comments first. Going to a page the moment a
  document opens (End, a page number, a link) now lands there.
- **Tools run at full speed.** Inside the app, tools that draw pages ran several times slower than
  they should: OCR took twice as long, PDF to JPG 14 s for 12 pages instead of under a second.
  Tools now show their progress page by page, image by image or file by file, and OCR no longer
  gives up on a long scan after 15 minutes.
- **Tools keep running while Paperwing is minimized or covered** by another window. A long OCR
  used to sit near its end until the window was shown again.
- **OCR keeps the document.** It lost bookmarks, title and author, page labels and form fields,
  and broke links between pages. Now only the recognised text is added. Pages that already have
  text are skipped, so their text is no longer doubled ("Redo OCR on pages that already have text"
  in More options reads them anyway).
- **Imported signatures stay sharp.** A signature imported from a picture in Fill & Sign came out
  blotted and blurry. It now stays a picture, at full quality, with its paper made transparent.
- **Page labels:** setting labels on some pages no longer turns the others back to 1, 2, 3, so
  roman numerals in the front pages stay. Reversing, deleting and adding pages keep the labels.
- **Edit text & images:** Send to back and Bring to front are kept when the file is saved, and
  the zoom no longer jumps while you move an object with the arrow keys.
- **The Tools panel** stays closed for later documents once you close it, even after a restart.
  Preferences ▸ Documents has the same choice.
- **Visio, WordPerfect, Works, Publisher and Pages files** no longer leave the Office tools
  converting for ever: they say they can't be converted (older Pages files are converted from the
  copy they keep inside). A run that shows no progress for two minutes offers Stop.
- **On Windows, saving a file another app has open** says why it couldn't be saved and offers Save a copy…,
  instead of failing.
- Tools that make a PDF (Word to PDF, Text to PDF and the others) no longer ask you to open a PDF
  first.
- Security updates in the app's underlying browser engine.

### New in 2.2

- **Find text & redact.** Redact a PDF now finds what to redact: a word or phrase, a list of words
  (typed, or imported from a text or CSV file), or patterns — phone numbers, credit card numbers,
  social security numbers, email addresses and dates — or a regular expression of your own, in this
  document or every open one ("Jan 2026"-style dates too). Click a result to see it on the page; the
  ones you check stay highlighted until you mark them. Or draw a box to redact an area, pictures and
  scans included. Redaction properties set the fill colour and overlay text (your own words or a
  FOIA / Privacy Act code), and Apply can remove hidden information in the same step. Apply stops
  and says so if any mark didn't apply.
- **Forms that format, check and calculate.** Prepare a form has Format, Validate and Calculate
  tabs: numbers, currency, percentages, dates, times, phone and zip codes, masks, ranges, sums and
  simplified field notation, with the calculation order. Set the tab order by row, column or by
  hand and see each field's number. Import and export form data as FDF, XFDF, XML or text, and
  merge data files into a spreadsheet. Tab follows a form's own order when you fill it in. Fields
  get Appearance and Options settings (borders, fill, fonts, check styles, export values and more),
  and you can select several to line them up, copy and paste them, and undo each change. An Actions
  tab sets what a field does on a click, on entering or leaving it: run a script, go to a page, open
  a link, submit or reset the form, show or hide fields.
- **Batch actions.** Save a list of steps — any of Paperwing's tools with their options: compress,
  watermark, page numbers, Bates numbering, protect, OCR, PDF/A, convert and more — and run it on
  the open documents, chosen files or a whole folder. Ten built-in actions do whole jobs in one go:
  combine files into one numbered PDF, combine scans into one searchable PDF, send a confidential
  copy, mark a draft for review, prepare documents for court or for distribution, archive
  documents, optimize scans, optimize for the web and mobile, and publish sensitive information.
  Each file shows its progress; Stop, a list of what failed and why, and locked files ask for their
  password once. Export and import actions to share them. Files are never replaced without asking,
  and a password-protected original is never replaced by an unprotected copy.
- **Page display.** Single page view, Enable scrolling, Two-page view and Two-page scrolling, with
  the cover page shown alone on the right (the Page display button on the rail, or
  Menu ▸ Page display). A page at a time turns with the wheel, the arrows, Page Up / Down and the
  rail. Documents that ask for a layout open in it, Preferences ▸ Page layout sets one for every
  document, and each document comes back the way you left it. **Split view** shows the document
  again in a pane below, scrolled and zoomed on its own.
- **Replies in My reports.** When the maintainer replies to a problem you reported, the reply
  shows under it in My reports, with a "New reply" mark, and Paperwing tells you once. Replies are
  checked along with your reports' status, only while "Check for updates" is on. You can answer
  from My reports too: Reply (or Add details) posts your words on the report's page on GitHub,
  without your name, so the conversation stays in one place.
- **Your organisation's timestamp server.** Add a timestamp and the Sign dialog take a custom
  timestamp server, with a username and password if it needs one. Paperwing sends the login only
  to that server, and can remember the password, encrypted by your system.
- **Measure.** Measure distances, perimeters and areas on drawings, plans and maps. Use the Measure
  button on the floating toolbar, or All tools ▸ Measure (searching for distance, area, ruler or
  scale finds it too). Set the scale or calibrate it from a length you know, show feet and inches
  with fractions, and snap to the ends, middles and crossings of the drawing's lines. Hold Shift
  for straight lines. A small card shows the value, angle and scale as you draw. Scales saved in
  the file are used where they apply, and on maps you see latitude and longitude and distances
  along the earth. Drag a measurement's ends to change it. Give a measurement a label and a
  comment; its value always comes from the drawing. Set a distance's leader lines and put its value
  above the line, or drag it clear. Turn off Keep measurements on the page to only read a
  measurement in the card, with nothing added to the document. Choose how near points snap and the
  snap mark's colour, show the pointer's position in the scale's units, and turn on rulers along
  the page (drag a guide out of them). On maps, copy the coordinates under the pointer or find a
  place by its latitude and longitude. Export every measurement to a CSV file for a spreadsheet.
  Measurements are saved so other PDF apps can read them.

### Fixed in 2.2

- **Zooming in Single page view and Two-page view** is now as smooth as in the scrolling views.
- **Duplicated pages** keep working links, form fields, notes and page labels. Duplicate &
  organize is now Organize pages opened at Page order, with all of its tasks.
- **Forms on turned pages** put fields where you click, the right way up.
- **Deleting, moving and inserting pages** keeps page labels, form fields, bookmarks and links
  right, and the thumbnails act on the page you pick in documents with page labels. Extracted
  pages keep their page labels ("iii" stays "iii").
- **Redaction marks** have no overlay text unless you turn it on, and overlay text stays inside its
  mark, reading across the page as shown on a turned page too.
- Tool panels, menus and narrow windows tidied to match Paperwing's look.
- **The pages stopped drawing** after some changes, until Paperwing was restarted: a request still
  on its way for the version of a document just replaced (Organize pages makes a new one with
  each change) could crash the PDF engine. Most likely on a slower computer.
- **Redaction:** two redactions on the same line of text could remove the wrong words.
- **Prepare a form** keeps the actions it can't edit (Submit form, menu items, mouse and focus
  events, checkbox and list box scripts) exactly as they were, and importing form data ticks only
  the checkbox whose value matches.
- **Markups from other PDF apps on drawings** showed out of place for a moment after opening, then
  disappeared. They now show where they belong, as their app drew them, and print
  ([#82](https://github.com/rohanvijaykumar/paperwing/issues/82)).

### New in 2.1

- **Comments on any text.** Select text and choose **Add comment** to highlight it and write a
  comment beside it. Hover a comment or a note to see who wrote it and what it says; click it to
  open its comment box, reply, edit or delete. Notes are a rounded bubble that looks the same in
  thumbnails, in Organize pages and in other PDF apps.
- **Summarize comments.** In Print, under Comments & forms, print or save a summary of the
  comments instead of the document: each page with its comments beside it, the pages followed by
  their comments, or just the comments, sorted by page, author, date or type.
- **More print choices.** Comments & forms adds **Document and stamps**, and **Print note icons**
  for when you want notes on paper. Note icons stay out of print by default.
- **Organize pages zooms again.** Zoom the page grid with Ctrl+wheel, a pinch or the zoom box, as
  far as you like, with sharp thumbnails. The page you're looking at stays put, dragging a page
  makes room where it'll go, and the side panels open beside the grid. Thanks to the person who
  reported it from the app ([#74](https://github.com/rohanvijaykumar/paperwing/issues/74)).

### New in 2.0

- **Paperwing for Linux.** An AppImage that runs on any distribution and updates itself, and a
  .deb (Ubuntu, Debian, Mint…) and .rpm (Fedora, RHEL, openSUSE…) that install like
  any other app, for Intel/AMD and ARM. Everything works as on Windows and the Mac: scanning through
  SANE and network scanners, read aloud with the system's voices, printing, sharing and every tool.
  Thanks to [@MoamenElahmdy](https://github.com/MoamenElahmdy) for asking for it
  ([#66](https://github.com/rohanvijaykumar/paperwing/issues/66)).
- **Every tool feels like Paperwing.** All 100+ tools now open in Paperwing's own panels: options
  on the left, view and object settings on the right, the floating toolbar where it helps. Stamps,
  watermarks, page numbers and colour changes preview live on the page. Pages picked in the
  thumbnails fill a tool's page range. Combine, Organize, Compare, Edit text and Prepare a form
  work right over the document, and the side panels (Comments, Find text, Bookmarks, Annotation
  style) match. The engine underneath is unchanged.
- **Undo anything.** Undo and Redo beside Save (Ctrl+Z and ⇧+Ctrl+Z; ⌘ on the Mac) take back any
  change: edits, markups, redactions, crops and tools applied to the pages, one step at a time and
  across tools, even after pages are rotated, added or removed. Right-click Undo to see the steps
  you can undo (Redo, the steps you can redo) and go back several at once.
- **Read aloud.** Menu ▸ Read this page aloud (⇧+Ctrl+V) or Read aloud to the end (⇧+Ctrl+B; ⇧+⌘
  on the Mac) reads with your computer's voices, highlighting each word. Start from a word you click or text
  you select, skip to the previous or next paragraph, and choose the voice, speed, volume and
  highlight colour. Pages without text offer to recognize it first. Thanks to
  [@Lehnemann](https://github.com/Lehnemann) for suggesting it
  ([#60](https://github.com/rohanvijaykumar/paperwing/issues/60)).
- **Share.** The Share button emails the PDF with your email app, sends it to another app (WhatsApp
  included), copies it to paste somewhere else, or shows it in its folder.
- **Report a problem** (Help menu) sends a description with an optional screenshot or screen
  recording straight from the app, with no account needed, or opens it on GitHub if you prefer.
  **My reports** keeps what you've sent.
- **For organizations.** Install silently for every user (/S /allusers on Windows, a .pkg for
  Mac MDMs, the .deb and .rpm on Linux), and turn off update checks or Report a problem with
  Group Policy, Intune, a Mac configuration profile or /etc/paperwing/policies.json. About
  Paperwing says when a setting is managed. See the
  [deployment guide](https://github.com/rohanvijaykumar/paperwing/blob/main/docs/ADMIN.md). Thanks
  to [@popogomo](https://github.com/popogomo) for asking for it
  ([#65](https://github.com/rohanvijaykumar/paperwing/issues/65)).
- **Links show where they go.** Pointing at a link in a PDF shows its address before you open it;
  email and phone links open your email or phone app.

### Better in 2.0

- **Edit a PDF in your language.** Arabic, Hebrew, Persian, Urdu, Hindi and the other Indian
  scripts, Thai, Lao, Khmer, Myanmar and Vietnamese now read and edit correctly: no lost or extra
  spaces, letters stay joined with the fonts on your computer, right-to-left paragraphs keep their
  right edge, and editing one paragraph leaves the rest untouched.
- **A new look.** A new icon, the folded flag lifted off its red tile; a deeper, more vivid sweep
  of colour on Home; and a new About Paperwing with "Folded airplane taking off" artwork. The
  installers have the new artwork too.
- **Zooming stays sharp.** The page is drawn sharp while you zoom with the mouse wheel, a trackpad
  pinch, the keyboard or the zoom rail, it never jumps, and pages stay centred.
- **Small windows.** Paperwing works in windows down to 360×280: a half or a quarter of the screen
  with Snap layouts on Windows, Split View and tiling on the Mac. Toasts fit on one line when they
  can.
- **Scanning:** the scan dialog can interleave, deinterleave and reverse pages (for two-sided
  documents scanned one side at a time) from a Reorder menu. Thanks to
  [@Lehnemann](https://github.com/Lehnemann) for suggesting it
  ([#58](https://github.com/rohanvijaykumar/paperwing/issues/58)).
- **Selecting text** follows the pointer: past the end of a line it takes the line to its end,
  between lines it picks the nearer one, below the text it goes to the end, and each end stops
  between the characters you point at, with the mouse or a trackpad.
- **Scrollbars** look the same everywhere and show only while scrolling.
- The title bar's Menu and Home buttons keep their size with many tabs open.

### Fixed in 2.0

- **Scanning from a document feeder** reads every page whole: pages no longer come out cut short
  or empty with some WIA scanners and some network scanners, an empty feeder says to check it, and
  a page that can't be read is reported at once instead of making a broken PDF. Thanks to
  [@Lehnemann](https://github.com/Lehnemann) for reporting it
  ([#55](https://github.com/rohanvijaykumar/paperwing/issues/55)).
- **Mac full screen:** the title bar no longer keeps room for the hidden window buttons, so the
  menu sits at the edge. Thanks to [@ksubra22](https://github.com/ksubra22) for reporting it
  ([#62](https://github.com/rohanvijaykumar/paperwing/issues/62)).
- Mouse-wheel zoom moves in even, eased steps again.

<!-- end of the notes shown in the app -->

On Windows, Paperwing 1.1 and later update themselves: open Paperwing and choose **Help ▸ Check
for updates** if it hasn't offered 2.2.3 yet. On macOS and the portable build, download it below
and install it over the old version. On Linux, see
[Installing Paperwing](https://github.com/rohanvijaykumar/paperwing/blob/main/docs/INSTALL.md#linux).
Full list of changes: [CHANGELOG.md](https://github.com/rohanvijaykumar/paperwing/blob/main/CHANGELOG.md).
