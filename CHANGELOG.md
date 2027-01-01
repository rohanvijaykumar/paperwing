# Changelog

All notable changes to Paperwing are documented here. Paperwing follows
[Semantic Versioning](https://semver.org). Changes to the underlying PDF engine are listed in
[BentoPDF's releases](https://github.com/alam00000/bentopdf/releases).

## [2.2.3] - 2027-01-01

### Added

- **Request signature.** Mark where someone signs and email them the PDF from your own email app.
  They sign it in their browser at paperwingapp.com/sign and email it back. When you open it,
  Paperwing says whether only the marked fields were filled in, what's missing, or what else changed.
  Nothing is uploaded, and neither of you needs an account. It's in E-Sign, All tools, the Share menu
  and Prepare a form.
  - Several people can sign, one after the other, each with fields in their own color.
  - Each field can be required or optional, with its own label and instructions. It can be asked for
    only when another is filled in, and checkboxes can ask for a number to be ticked.
  - Add a message, a day to sign by, and people who get a copy of the signed PDF.
  - The signing page points to each field, says what it's for, checks numbers, dates and addresses,
    adds up totals, and lets someone say they won't sign.
  - What someone filled in is locked when they send it back, so nobody changes it by accident.
- **Preferences ▸ Signatures** has the name and address your requests are sent with, and the copies
  Paperwing keeps of what you sent, to delete one or all.
- **Drag pages out of a PDF (#140).** From Page thumbnails or Organize pages, drag pages out of the
  window to the desktop, a folder or an email: they arrive as one PDF, named after the document. Hold
  them over another document's tab and drop them among its pages: they're copied, or moved with Shift
  held. On the empty part of the row of tabs they become a new document.
- **Copy pages by dragging.** Ctrl (Option on a Mac) held while you drag copies the pages within the
  document.
- **Cut, copy and paste pages in the thumbnails' menu**, shared with Organize pages and between
  documents.
- **Pictures can be dropped on the thumbnails**, and become pages there.
- **Extract pages can delete the pages afterwards**, once they're open or saved.
- **What's new has cards for 2.2.2 and 2.2.3**: Request signature, dragging pages, the manual and the
  default PDF app.

### Changed

- **What's new in the notice after an update opens this version's own list first**, with the tour of
  cards a click away.
- **Files dropped on Organize pages' grid go where you drop them**, not at the end.
- **The dot on Help says what it's about by its colour:** green for a newer version, blue for a reply
  to one of your reports, and both when there are both. The menu's Update entry has the green dot too.

### Fixed

- **Hidden layers showed in copied pages.** Extracting, copying or inserting pages left their layer
  settings behind, so what a hidden layer hides was visible in the new PDF. Layers now come along, shown
  or hidden as they were.
- **A filled-in form page took the other document's answers** when both had fields with the same names.
  Filled in differently, each page keeps what's on it.
- **Signatures, marks and form fields placed but not applied yet could end up on another page** when pages
  were moved, added or deleted in Page thumbnails with Fill & Sign or Prepare a form open. They stay on
  the page you put them on, and so do a watermark's settings for each page.
- **Files dropped on the thumbnails together with PDFs were left out without a word**, and a
  password-protected PDF dropped there got a message about the open document. Both are now named.
- **Text marked for redaction but not redacted yet could go out in a copy.** With marks not applied, the
  text under them is still in the file. Email as attachment, the system's sharing, Copy the file, Save a
  copy, Print ▸ Save as PDF, exporting to other formats, splitting and Batch actions now ask first, as
  Save does: Cancel, or apply them. So do the tools that took the marks off and left the text, such as
  Sanitize PDF, Flatten PDF and N-up.
- **Redactions applied to marks that came with the file weren't saved.** In a PDF opened with redaction
  marks already in it, applying them didn't count as a change: Save wrote the file as it was, with the
  text still in it.
- **Undo right after applying redactions could leave the text with no mark on it.** It took back the
  marking too. It now brings the marks back.
- **Redacted words stayed in the title, bookmarks and attachments of a shared file.** After Annotate &
  draw, Save cleans them from there. Share, Save a copy and exports do now as well, and Save still does
  once the document's pages have changed.
- **A signature put over a signature field shows.** One added as an annotation, as browsers do, was
  hidden behind the field.

### Security

- **Updated libraries with known security problems**, among them the ones that read digital IDs and
  check signatures (node-forge), clean up web content in emails, Word and Markdown files (DOMPurify), and
  read CSV and XML files (PapaParse, fast-xml-parser).

## [2.2.2] — 2026-12-26

### Added

- **The user manual, in the app.** Help ▸ Paperwing manual opens it in a window of its own, offline.
  F1 opens the page for what you're doing, the ? in a tool's panel opens that tool's page, and the
  command search finds manual pages. Help ▸ Manual as a PDF… saves the whole manual. It covers every
  tool and option, and the same manual is on the website.
- **New replies to your reports are easier to notice.** Help has a dot until you've read the
  maintainer's replies, and My reports in its menu says how many are new. Paperwing now looks for
  them about every three hours while it's open, not only when it starts, and also in a session that
  follows a crash.
- **Default PDF app, in Preferences** (Windows and Linux). Make default opens Windows Settings where
  Paperwing can be chosen, or sets it on Linux. It also works for the Windows portable version and the
  AppImage, which weren't offered for PDFs at all.
- **Home shows your pinned tools first**, under Your tools, with the common tools filling the rest of
  the row. A card's pin pins or unpins the tool.

### Changed

- **Preferences has three tabs**, General, Documents and Advanced, instead of one long page. It opens
  at the tab shown last.
- **Text recognition is faster:** up to 4 pages are read at once (a 10-page scan in 24 s instead of
  80 s).
- **"Saving…" shows from the start** when a large file is saved.
- A large document that wasn't changed is saved as it is, byte for byte, without going through the
  PDF engine.

### Fixed

- **PDFs over about 500 MB could be opened but not saved**
  ([#61](https://github.com/rohanvijaykumar/paperwing/issues/61)), nor could two large ones open together
  ([#122](https://github.com/rohanvijaykumar/paperwing/issues/122)): saving failed with "Aborted()". The
  PDF engine, limited to 2 GB of memory, held several copies of the file. It now reads the open file
  and writes the saved one a piece at a time, so the limit is the computer's memory. A PDF over 2 GB
  is refused at once, saying so.
- **Scanning hundreds of pages** ([#61](https://github.com/rohanvijaykumar/paperwing/issues/61)):
  recognizing text can't hang on one page (it's tried again, then left without text and named), Stop
  and Escape work while the PDF is made, with the scanned pages kept, and the PDF can be made without
  text if recognition fails. Scanned pages are kept on disk instead of in memory.
- **Straightening** no longer turns straight two-column pages, or pages with charts or photos, by
  10 to 14 degrees.
- **OCR skipped scans with a stamp, Bates number, header or footer typed on them**
  ([#116](https://github.com/rohanvijaykumar/paperwing/issues/116)). They're read now, and the typed text
  isn't added twice. Compare reads such scans too, and Redact and Read aloud say when a page is one.
- **Enhance scanned pages** drew comments, links and form fields into the picture as well as keeping
  them, so they showed twice. It says when a page's text became part of the picture, and offers to
  recognize it.
- **⌘Q quits Paperwing on a Mac** ([#125](https://github.com/rohanvijaykumar/paperwing/issues/125)); it closed
  only the window. Cancel at the unsaved-changes question calls the quit off, and the question is
  asked once.
- **After a crash:** open tabs and preferences changed shortly before it are kept, and the copy of
  unsaved changes stays until the recovered document is open. What a crash leaves half-written
  beside a document is removed at the next start.
- **Windows: Paperwing is in the list of apps** in Settings ▸ Apps ▸ Default apps, where it can be
  made the default for PDFs. Before, it was only offered when `.pdf` was searched for there.
- **Windows: Paperwing could be missing from Open with** after another PDF app took over or removed
  the file type Paperwing used. It has one of its own now.
- **Markups blinked off** for up to half a second as a PDF opened on a slow or busy computer, and some
  from other apps looked unlike the file until the next zoom.
- **Markdown to PDF** no longer asks for a PDF on an empty workspace.
- A wrong password for a Digital ID in a PEM file could, rarely, be reported as a file Paperwing
  can't read.

### Tests and build

- New benches: check-everyday (two PDFs open, changed, saved and reopened), check-large-save,
  check-large-files, check-recovery, check-ocr-stamps, check-quit and check-manual. CI also runs
  copying comments and objects, page labels, saving a file in use, a stuck tool, and scanning with
  signing.
- CI installs, updates and uninstalls the Windows app, for one user and for everyone, on Windows 10's
  and Windows 11's shells, and checks that Windows offers it for PDFs, the portable version included.
- Each package has the manual's PDF; a release build without it stops.
- `CLAUDE.md` and a verify skill, for working on Paperwing with Claude Code.

## [2.2.1] — 2026-12-20

### Added

- **Copy, paste and duplicate shapes** in Edit text & images
  ([#96](https://github.com/rohanvijaykumar/paperwing/issues/96)): shapes from the file can be
  duplicated, and shapes, images and text blocks copied and pasted with Ctrl+C / Ctrl+V (Ctrl+D
  duplicates), on another page or into another open document. A shape keeps its path, colours,
  width, dash, caps and joins, transform, transparency and blend mode; one that can't be made again
  exactly (a clip that cuts it, a shading, a soft mask) is copied as a picture, and the toast says
  so. The paste lands a step off, selected, as one Undo step.
- **Copy, paste and duplicate comments** on the page: comments, shapes, lines, ink, text boxes,
  notes and stamps copy (Ctrl+C), paste (Ctrl+V, this document or another) and duplicate (Ctrl+D,
  or Duplicate in their menu), one Undo step each. Highlights keep Ctrl+C as copying their text;
  with nothing of the kind selected, Ctrl+D is Document properties as before.
- **Preferences ▸ Documents ▸ Show the Tools panel when a document opens**
  ([#110](https://github.com/rohanvijaykumar/paperwing/issues/110)).
- **OCR ▸ More options ▸ Redo OCR on pages that already have text** (off), and the same switch on
  the workflow's OCR step.
- **"This is taking longer than usual."** A tool run that shows the same progress for two minutes
  offers Stop above its main button (in Batch actions, Stop this step). It never stops on its own;
  new progress hides the note. Stop ends the run cleanly, with nothing written to the document.

### Changed

- **Selecting text goes by reading order.** What's selected is what's between the drag's ends in
  the order the page is read, not the order the file draws its text: on pages printed from a web
  page (boxed notes, list numbers and key labels drawn last) a drag skipped lines and jumped about.
  The highlight, the text copied, markup made from the selection, double and triple click and read
  aloud all go by it. The ends fall between characters, as a text cursor does.
- **Dragging a selection to the edge of the view scrolls it**, faster nearer and past the edge, and
  the selection goes on onto the next or previous page; letting go stops it.
- **Tools run at full speed in the app.** Page images are encoded at once (toBlob in the app's tool
  pages took about 7 s a page), and the hidden tool page gets animation frames and idle callbacks
  on timers. OCR runs twice as fast as before, PDF to JPG takes 0.8 s for 12 pages instead of 14 s,
  Rotate 1.4 s instead of 3.1 s, CBZ to PDF 1.2 s instead of 2.5 s. Runs end as soon as the page
  has given its files, without fixed waits.
- **Tool runs have no time limit** (a run, and a Batch actions step, gave up after 15 minutes: OCR
  of a long scan stopped with nothing to show). Closing the tool stops it.
- **Progress, page by page:** OCR (Processing page 3 of 50, with the percentage), PDF to images
  (Converting page 3 of 40), images to PDF (Adding image 3 of 12), Bates numbering, Split, N-up,
  Combine files, Extract tables, PDF to CSV / Excel / SVG, Extract images, and Batch actions' Redact,
  Crop and Convert to images rows. A tool's own progress keeps showing after the PDF engine starts.
- **OCR keeps the document** ([#101](https://github.com/rohanvijaykumar/paperwing/issues/101)):
  the text layer is drawn onto the loaded document's own pages, so bookmarks, title and author,
  language, page labels, form fields and links between pages stay. A page that can't be drawn or
  read stays, with a warning. Words land where they're seen on turned pages and pages whose crop box
  doesn't start at 0 0.
- **OCR skips pages that already have text**
  ([#102](https://github.com/rohanvijaykumar/paperwing/issues/102)): 20 characters or more (spaces
  aside; invisible OCR text counts). The run says how many it skipped; when every page has text,
  the file comes back as it was.
- **Imported signatures stay pictures**
  ([#100](https://github.com/rohanvijaykumar/paperwing/issues/100)): read at full size (up to
  2000 px), paper made transparent with soft edges, cropped to the ink, saved as an image with a
  soft mask. A single-colour dark signature takes the chosen colour; one with more colours keeps
  its own. The file picker offers SVG.
- **Long documents:** a page's markups and links are read a few pages at a time, the page on screen
  first, and shown as they're read; a page's corner is worked out once per engine task, not once
  per link. The 514-page manual shows its first page in about 1.2 s instead of 7.9 s.
- **The Tools panel** stays as it was last left on a document, after a restart too
  ([#110](https://github.com/rohanvijaykumar/paperwing/issues/110)).
- Electron 45.7.0 (from 45.2.1).

### Fixed

- **Tools stopped while the window was minimized, covered or hidden**
  ([#99](https://github.com/rohanvijaykumar/paperwing/issues/99)): background throttling is off for
  the main window, so OCR of 12 pages takes about as long minimized (72 s) as shown (75 s) instead
  of 221 s or more. Idle, the app still uses next to no CPU.
- **Page labels: Apply replaced the whole label tree**
  ([#92](https://github.com/rohanvijaykumar/paperwing/issues/92)), so other pages went back to 1,
  2, 3. Each Apply now changes only the chosen pages. Reverse page order, Delete pages, Reverse
  pages, Add blank page, Remove blank pages and the workflow's page steps keep the labels; Prefix
  only works; Start at is 1 or more.
- **Edit text: Send to back / Bring to front was lost on saving** on pages drawn from several
  content streams ([#94](https://github.com/rohanvijaykumar/paperwing/issues/94)).
- **Edit text: the zoom jumped** while a new version of the document went in (moving an object with
  the arrow keys, Undo, Redo) ([#95](https://github.com/rohanvijaykumar/paperwing/issues/95)).
  Redo in the editor replayed Ctrl+Y (Zoom to); it's Shift+Ctrl+Z.
- **Visio, WordPerfect, Works, Publisher and Pages files hung the Office tools** (or made a PDF of
  garbage): the converter has no readers for them. They now stop with a clear message before the
  engine loads; Pages '09 files are converted from the PDF stored inside them.
- **Saving over a file another app has open** (Windows): the replace is retried for about 3 s,
  then a toast says why (in use, read-only, folder, disk full) with Save a copy…; the document stays
  unsaved. Closing it offers Save a copy… too.
- **Selecting into the gap between pages** took the first character of the next page (or the last
  of the page before, dragging up).
- **Going to a page as a document first shows** (End, a page number, a link within about 0.3 s of
  opening) stayed on page 1.
- **Tools that make a PDF** (the 32 "… to PDF" tools) said, on an empty workspace, to open a PDF and
  showed a button to open one.
- Start OCR waits for the file the page is still reading (a run started too soon said "Please
  choose a PDF file first").
- Code scanning alerts from the 2.2.0 scan.

### Tests and build

- New benches: check-drag-select (in CI), check-stuck-run, check-background-work (Windows, macOS
  and Linux), check-copy-objects, check-copy-comments, check-save-locked, check-sign-image,
  check-ocr, check-edit-arrange, check-edit-zoom, check-page-labels, check-tools-panel; new checks in
  check-viewer (a 300-page document with 150 links a page), check-open-running and check-tools.
- Unit tests for reading order, drag scrolling, OCR, page labels, copying shapes and signature
  images.
- Benches use their own temp folders; the harness works with Puppeteer 26.

## [2.2.0] — 2026-12-12

### Added

- **Find text & redact** (Redact a PDF, left panel). Search for a word or phrase, a list of words
  (typed, or imported from a .txt, .csv or .tsv file), or patterns: phone numbers (US and
  international), credit card numbers (with a Luhn check), US social security numbers, email
  addresses and dates (numeric, ISO and written months in seven languages), or a regular expression
  of your own, checked as you type and run in a worker with a time limit. Whole words, case and
  accents can be matched or ignored; search this document or every open one; mark the whole result
  or part of it. Results are grouped by page with checkboxes, Check all / Uncheck all, and Show
  more; a long search shows progress and can be stopped. Matches are found across lines and
  hyphenated line ends (card numbers, social security numbers and email addresses too), with
  ligatures, curly and straight quotes alike. Dates written as a month and year are found too ("Jan
  2026", "Sept. 2026", "03/2026", "05-Jan-2026", "März 2026", "enero de 2026"). Clicking a result
  jumps to it and outlines it on the page; checked results stay lightly highlighted until they're
  marked (unchecking one takes its highlight away). Marking is one undo step.
- **Drag to mark: Text / Area** (Redact a PDF): drag over text to mark the words, or draw a box to
  mark an area, pictures and scans included (applied, the pixels under it turn white). A document
  whose permissions don't allow changes says so when the panel opens.
- **Redaction properties:** fill colour (or none), overlay text (your own, or a U.S. FOIA /
  Privacy Act code) with font, size or auto-size, colour, repeat and alignment, the outline of
  marks not yet applied, and Use for all marks. Marks have no overlay text unless you turn it on
  (the tool, the right-click Redact text and Mark every instance alike); overlay text stays inside
  its mark, in whole rows of whole words, centred, auto-sized to fit, and nothing outside the mark
  is written to the saved file. On a turned page it reads across the page as shown, on the page
  and once applied. Changing a property also restyles the mark
  selected on the page; Repeat works with auto-size, and marks drawn by hand are auto-sized too.
  Each text mark in the Redactions panel can **Mark every instance**.
- **Apply redactions?** asks whether to **sanitize and remove hidden information** in the same
  step (one undo step). Apply checks that every mark reached the PDF engine and that none is left
  on the pages afterwards; if any is, nothing is sanitized and it says so.
- **Prepare a form: Format, Validate and Calculate**, written the standard way (the field's /AA /F
  /K /V /C scripts and the document's /CO): numbers (decimals, five separator styles, currency
  symbol and placement, negatives in parentheses or red), percentages, dates, times, zip and zip+4,
  phone numbers, social security numbers, masks and custom scripts; a range or a custom check; sum,
  product, average, minimum or maximum of picked fields, simplified field notation (with mistakes
  pointed out as you type) or a custom script; and Calculation order. Existing forms' scripts read
  back into the right tab.
- **Prepare a form: Appearance and Options**: border thickness and style, fill colour, the 12
  standard fonts and auto font size, visibility (hidden, doesn't print), orientation, the field's
  position; password, scroll long text, spelling and file selection for text fields; check box and
  radio styles; export values, sort items, custom text, multiple selection and commit at once for
  dropdowns and lists; a button's behaviour. **Select several fields** with Shift+click to align,
  centre, spread out, make the same size, move or delete them; Ctrl+C / V / D / X copy, paste,
  duplicate and cut; each change is a step in Undo until Apply. Editing a form made in another app
  keeps its fonts, colours, settings and chosen options.
- **Prepare a form: Actions**, for every field: Run a JavaScript, Go to a page view, Open a web
  link, Submit a form (FDF, XFDF, HTML or PDF; all, some or all but some fields), Reset a form,
  Show/hide a field, Execute a menu item and Import form data, on Mouse Up, Mouse Down, Mouse Enter,
  Mouse Exit, On Focus and On Blur, several to a trigger in any order. Filling in, Paperwing runs
  them too (all but submitting and importing). Actions it can't edit are kept and listed.
- **Tab order** (Prepare a form): by row, by column, by structure, by hand (Up / Down, Alt+↑ / ↓)
  or unspecified, with **Show tab numbers**. Filling in a form, Tab follows the page's order and
  goes on to the next page.
- **Form data:** import and export FDF, XFDF, XML and tab-delimited text (Prepare a form's left
  panel, and the Form fields panel's ⋯ menu when filling in), with one Undo for a whole import and
  a choice of row for a text file with several; **Merge data files into spreadsheet** saves a CSV.
- **Batch actions** (All tools ▸ Organize & manage), guided actions: save a list of steps (any of
  Paperwing's tools with its options, Prompt user, instructions), choose which files it works on
  (open documents, files, or a folder with its subfolders) and where the results go (beside the
  originals, a folder chosen at the start or a set one, open in tabs, or one ZIP), with text before
  or after the name and numbering. Ten built-in actions, each doing several steps in one go: Combine
  files into one numbered PDF, Combine scans into one searchable PDF, Send a confidential copy, Mark
  as draft for review and Prepare documents for court (flattened, no metadata, Bates numbers,
  PDF/A), Prepare for distribution, Archive documents, Optimize scanned documents, Optimize for web
  and mobile and Publish sensitive information; anything that changes from run to run (a watermark's
  words, Bates numbers, a password) is asked when it starts. They're listed under My actions and
  Built-in actions. Files run one at a time, each saved as it's done; each shows its progress, Stop
  ends the run, damaged files fail with a reason and the run goes on, and locked files ask for their
  password once. Actions export and import as .pwaction files. Replacing files is asked first (by
  the app itself, once a run), a made file never takes the name of another file in the run, and a
  password-protected original is never replaced by a copy without its password unless the action
  ends with Protect.
- **Page display** (the Page display button on the rail, Menu ▸ Page display…, the command palette):
  **Single page view**, **Enable scrolling**, **Two-page view** and **Two-page scrolling**, and
  **Show cover page in two-page view** (page 1 alone on the right). A page (or spread) at a time
  turns with the wheel, Page Up / Down, the arrows, Home / End and the rail's Previous / Next; a
  page taller than the window scrolls first. Documents that ask for a layout (/PageLayout) open in
  it; **Preferences ▸ Page layout** sets one for every new document; each document keeps its own and
  comes back from Recent the way it was left.
- **Split view** (Page display): the document again in a pane below, with its own scrolling and
  zoom (Ctrl+wheel, Zoom in / out, Fit width), edits drawn in it, and a divider to resize it (also
  with the keyboard). Each document has its own.
- **Replies in My reports:** the maintainer's replies show under each report you sent, with a "New
  reply" mark and a one-time notice ("The maintainer replied to your report"). Replies are checked
  with your reports' status, only while Check for updates is on; text only, never run as markup.
- **Reply from My reports:** reporters can answer the maintainer (Reply under the replies, or "Add
  details" before anyone replied). The reply goes on the report's issue as a comment from Paperwing
  Reports, quoted and without the reporter's name, and shows as "You" in the conversation. Only the
  report's sender can reply: the relay gives each report a reply token (an HMAC of the issue and
  report id, nothing stored) that stays in the main process. Closed issues take replies for 30
  days; locked or deleted ones say so; offline, the words stay. Reports sent before 2.2 can't be
  replied to. The report window's buttons now stay in view while a long list scrolls.
- **Custom timestamp servers, with a login** (Add a timestamp and the Sign dialog's timestamp
  server, "Custom server…"): an organisation's own RFC 3161 server, with a username and password
  when it asks for one (HTTP Basic) ([#81](https://github.com/rohanvijaykumar/paperwing/issues/81)).
  The login stays in the main process: the tool page and the signing code get only the address,
  and it's sent only to that exact address, never through a redirect, and over http:// only after
  you agree. **Remember the password** keeps it encrypted by the system (Windows DPAPI, the macOS
  Keychain, the Linux Secret Service); where the system can't encrypt it, Paperwing says so and
  forgets it when it quits. A refused login, a missing one, a redirect or an unreachable server
  each say what happened.
- **What's new tour of 2.2**: animated cards of Batch actions, Find text & redact, forms that
  calculate, Page display and Split view, Measure, replies in My reports and custom timestamp
  servers, each
  with a button that opens it, and 2.1's comments for anyone updating from 2.0 or older. It opens
  once after updating from an older version; Help ▸ What's new opens it in any 2.2.x. A first
  launch's Take the tour stays a tour of Paperwing's main features, Batch actions now among them.
- **Measure** (All tools ▸ Edit ▸ Measure, the floating toolbar's Measure button, the command
  palette; searching measure, distance, length, area, perimeter, ruler, scale or calibrate finds
  it) ([#82](https://github.com/rohanvijaykumar/paperwing/issues/82)). Distance, perimeter and area
  on drawings and plans. The toolbar button starts the last kind used (Distance at first); its menu
  has Distance, Perimeter, Area and Measure settings. The Measure panel sets the page scale (1 in =
  10 ft, any of in, ft, yd, mi, mm, cm, m, km, pt), the precision (decimals, or fractions down to
  1/64), feet and inches, calibrates from a length you know (click both ends, type it), lists the
  file's own scale areas and lets you draw and edit your own, turns snapping to paths, endpoints,
  midpoints and intersections on and off, and exports every measurement to CSV (page, type, value,
  number, unit, scale, scale area, distance along the earth, label, author, date and replies)
  through the Save dialog. A measurement info card shows the value, ΔX, ΔY, angle, scale and
  precision while you draw and for the measurement selected. Hold Shift (or turn on Lock angles)
  for 45° steps. Right-click while measuring to finish or cancel, switch kind, turn snapping on or
  off, or export. Scales in the file (page viewports with their own /Measure) are used where they
  apply, in feet and inches with fractions when the file says so. On maps (a geographic /Measure,
  WGS 84), the card shows the pointer's latitude and longitude (decimal or degrees, minutes and
  seconds) and distances and areas along the earth; a measurement's value there, on the page, in
  its text and in the CSV, is its distance or area along the earth. Dragging a measurement's ends
  updates its value as it moves. The page scale is saved with the file (a viewport the size of the
  page with its /Measure on each page, which other PDF apps measure with) and read back when it's
  opened again. Another app's dimension line with no scale of its own keeps the value it shows (in
  the info card, the CSV and when its ends are dragged), and one whose value sits above the line
  (/CP /Top) keeps it there when edited. An area whose sides cross adds up its loops. On a turned
  page, ΔX, ΔY and the angle are as the page is seen. Calibrated scales read in the page's unit to
  4 figures (1 in = 2.835 in), small values never read 0, feet and inches keep their 0 inches (3 ft
  0 1/64 in), and changing a scale's unit converts its number (0.5 m becomes 1.64 ft). In a small
  window the info card goes beside the floating panel (or over its foot when there's no room), and
  the snapping magnifier stays inside the page area. A measurement's menu has no Add link.
  Measurements are saved as standard measurement annotations (/IT LineDimension,
  PolyLineDimension, PolygonDimension with /Measure) that other PDF apps read, on turned pages and
  on pages whose box doesn't start at 0 0 too. The panel also has: **Keep measurements on the
  page** (off: a measurement is only read out in the info card, titled "(not kept)", with nothing
  added and no Undo step); the selected measurement's **Label** (written before its value on the
  page and in /Subj, the CSV's Label column; the value always comes from the drawing) and **Add a
  comment** (a reply, shown in the info card, the comment box headed Distance, Perimeter or Area,
  the Comments panel and the CSV's Replies); **Distance lines**: leader length, extension and
  offset (/LL, /LLE, /LLO), the value on the line or above it and moved along or up (/CO), for new
  distances or the one selected, and the leader handle drags the line and its value clear; **Snap
  distance** (2 to 24 px) and the **snap mark colour**; **Show the pointer position** (x and y in
  the scale's units, from the page's bottom left or the scale area's corner, in the info card);
  **Rulers** along the top and left of the page view in the scale's units, following zoom and
  rotation, with guides dragged out of them (also in Menu, Page display and the command palette).
  On maps: right-click while measuring for **Copy coordinates** (latitude, longitude), and **Find
  a location** (the panel, or the command palette's Find a location on the map) marks a typed
  latitude and longitude on the map, and latitude and longitude can be shown **signed**. Lock
  angles can keep to **level and upright lines only**. The value's place above the line is kept in the
  measurement's own data (/EPDFCustom): other apps that read /CP don't see it, as the engine can't
  write it.

### Changed

- **Duplicate & organize** opens Organize pages at its new **Page order** task (type the order,
  e.g. "3,1,2"): it gains Organize pages' tasks (Extract, Split, Page size, Page labels, Alternate
  merge, Reverse), Extract as images, the mixed-size notice and starting from files.
- **Menus** of choices tick them on the left, with the labels lined up; the Zoom menu ticks the
  level it's at.
- **Tool panels** line up and wrap cleanly in a narrow panel; Reset to defaults only shows when
  there's something to reset; a dropdown's long choice shows in full on hover. Side panels shown
  as a sheet in a narrow window, the Use a certificate bar on a narrow page, and the keyboard focus
  ring on the page now match Paperwing's look; the right rail shows where it scrolls.
- **Delete** (or Backspace) takes away any markup selected, as its menu shows, in one Undo step
  (not while typing in a field).
- **Toasts** go under menus and pop-ups, and to the top of the window while a menu would cover
  them (the first-run Welcome toast sat over the toolbar's menus in a small window).
- **Calibrate** and the measuring pop-ups look like the rest of Paperwing in both themes: a short
  Calibrate box (Line, Real length, Set scale) that fits a small window, its line dashed in the
  accent so it stands apart from measurements, short labels in Set scale and the scale area
  dialogs, no spinner arrows on number fields, and the drag hints as Paperwing's toast. With a
  distance measurement selected, Calibrate offers its line (Use selected line). The viewer's
  dialogs are no longer partly covered by the quick tools in a small window.

### Fixed

- **Zooming in Single page view and Two-page view** is as smooth as in the scrolling views: the
  page no longer jumps or snaps back, the point under the mouse stays put, and a page that fits
  stays centred when the window is resized.
- **Duplicated pages** (Organize pages, Duplicate & organize) keep working links, form fields
  (another widget of the same field, so the same value), their own notes, and page labels that
  carry on. After Ctrl+D, R or Delete in the page grid, the keys go on working it, and scrolling
  quickly through a long document draws the pages where you stop first.
- **Forms on turned pages:** a field placed while preparing goes where you click, and its text
  reads the right way up, preparing and filling in (forms from other apps too). Clicking a field
  on the page while preparing selects it reliably.
- **Page changes keep the document right** (Page thumbnails, Organize pages, Remove blank pages):
  page labels follow their pages; deleted pages take their form fields with them; bookmarks to
  them stay but no longer go anywhere, and links to them go; pages pasted, inserted, dropped or
  replaced from another PDF bring fillable form fields; Replace keeps bookmarks and links going to
  that page. Extracted pages (Extract, Split, the Extract pages tool) keep their page labels: page
  "iii" or "A-2" of a book is still "iii" or "A-2" in the new file.
- **Page thumbnails in a document with page labels** (i, ii, 1, A-1…): right-click, drag,
  multi-select and dropping files act on the page picked; before, some pages did nothing and
  others hit the wrong page.
- **Bates numbering and Alternate & mix** wait until they've read every file before running.
- **A tool could stop before it made anything** when it paused to check its files for passwords
  between loading and working (PDF to Word, among others), most often on a slow computer.
- **Undo while a dialog is open** no longer takes a redaction mark (or another change) away behind
  it.
- **Dropdowns:** a long choice cut with "…" (Export a PDF's "For AI tools (LlamaIndex JSON)")
  shows in full on hover.
- **Markdown to PDF** no longer squeezes the window while drawing diagrams.
- **The pages stopped drawing until a restart** after some changes: closing a document left it in
  the PDF engine's list, and a request still on its way for it (as Organize pages, for one, swaps
  in a new version of the document after each change) read freed memory and crashed the engine.
  Most likely on a slower computer; in 2.0 and 2.1 too.
- **Redaction:** two redactions on the same line of text could remove the wrong words, and marks
  applied straight after marking could be skipped. 520 marks now apply in seconds rather than
  minutes.
- **Prepare a form** keeps the actions it can't edit (Submit form, menu items, chained actions,
  mouse and focus events, checkbox and list box scripts) exactly as they were, listed under Other
  actions. Same-name checkboxes keep their own export values.
- **Signing right after Add a timestamp:** the tab showed the signed document, but Validate
  signatures, and signing it again, used the version from before the signature (signing again
  would have left the first signature out). The signed document is now what they use.
- **Importing form data** ticks only the checkbox whose export value matches ("No", "0" and
  "false" leave it clear).
- **Encrypted documents' permissions:** a form whose document's security allows no filling in
  (and no comments) could still be filled in; its permission bits are now checked, as they are for
  measuring and redaction marks.
- **The tour's Show me for Measure** rings the floating toolbar's Measure button in a small
  window too (closing the panel floating over it), and its measuring tools while the Measure panel
  is open, instead of asking to open a PDF.
- **Markups from other PDF apps on drawings** ([#82](https://github.com/rohanvijaykumar/paperwing/issues/82)):
  on a page whose box doesn't start at the corner (common in drawings and scans), drawings,
  comments and measurements showed out of place for a moment after opening, then disappeared.
  They now show where they belong, as their app drew them, on every page, in print and after
  saving; markups added on such pages (highlights, shapes, redactions) also go where you put them.
  Markups a file marks as hidden no longer show, and freehand drawings saved without a picture of
  their own now print.

### Tests and build

- New benches, in CI on Windows, macOS and Linux: `check-page-display`, `check-redact-find`,
  `check-form-authoring`, `check-form-prepare`, `check-batch`, `check-batch-actions` (every
  built-in and eleven custom actions, end to end), `check-report-replies`, `check-custom-tsa` (a
  login-protected timestamp server on the runner; it can also test a real server),
  `check-form-actions`, `check-page-ops`, `check-bates-files`, `check-organize-duplicate` and
  `check-ui-sweep` (every tool's panel, the menus and dialogs, in
  both themes at two sizes); `check-viewer` checks the
  engine's closed-document fix.
- `check-organize-zoom` runs on Linux too. On a Windows desktop outside CI, benches keep the app's
  windows off the screen (`BENCH_VISIBLE=1` shows them).
- **A generated test-PDF corpus** (`desktop/bench/corpus/`): 255 files in 17 groups (sizes and
  rotations, real-looking documents, text to find and redact with an answer key, very large files,
  links and bookmarks, annotations, forms, passwords and permissions, signatures, scans, images,
  structure, compare pairs, merge and split sets, damaged files, a batch folder and files to
  convert), with a verifier.
- Benches print the address of any request the server refuses; the cert-sign bench waits for the
  Configure dialog's buttons, and the zoom bench's long fast spin allows a few pixels for a frame
  on a slow runner.
- `check-measure` (Windows, macOS and Linux): finding Measure, the toolbar button and its menu,
  each kind drawn at known points against the scale, snapping in a generated drawing, a scale
  typed in, calibration, per-area scales from /VP, feet and inches, the info card, editing, Undo,
  the CSV, a map's latitude and longitude and distances along the earth, a turned page, a page
  whose box doesn't start at 0 0, save and reopen (/Measure read back with pdf-lib) and a 360×280
  window; Copy coordinates and Find a location on a map; leader length, extension and offset and
  the value's place (/LL /LLE /LLO /CO read back with pdf-lib and on reopening), the leader handle,
  a label (/Subj) and a comment, measuring without keeping a markup, snap distance and colour, the
  pointer's position, rulers that follow the zoom and a guide. Unit tests for the measuring
  formats, the CSV, 45° steps, the map maths (Vincenty distances, areas on the ellipsoid, map
  fitting, a place found by latitude and longitude, latitude and longitude as typed), measuring
  preferences, captions, read-outs, ruler steps and page points on the screen. `check-shell`
  checks the tour's Measure card and its Show me. `check-measure-use` measures with the mouse and
  keys: unfinished shapes, zooming mid-shape, Lock angles, the panel's keyboard, Delete, Redo,
  other apps' dimension lines (no scale, /CP /Top), the page scale saved and read back, a turned
  page, a map's values along the earth after reopening, and 548×284 and 360×280 windows (toasts and
  menus, the info card, the magnifier, the tour's Show me). Unit tests for permissions,
  scales in points, unit conversion and crossing outlines.

## [2.1.0] — 2026-12-09

### Added

- **Comments on any text.** Select text and choose **Add comment**: the text is highlighted in
  comment lilac with a small comment mark, and a comment box opens beside it. Hovering a comment or
  a note shows who wrote it, when, its words and how many replies; clicking one opens its comment
  box with its replies, a reply field, and Edit and Delete in each one's ⋯ menu. With the Comments
  panel open, its card is picked there instead. Comments are stored the standard way (the comment in
  `/Contents`, replies as notes in reply to it), so other apps read them.
- **Notes look the same everywhere.** A note is Paperwing's own rounded bubble, written into the
  file as the note's picture, so page thumbnails, Organize pages and other PDF apps show the same
  icon. Notes saved by older versions are redrawn quietly when opened.
- **Summarize comments** (Print ▸ Comments & forms): print or save a summary of the comments instead
  of the document: the document and its comments side by side (joined by lines), the document then
  its comments (numbered), or the comments only. Sort by page, author, date or type, choose the font
  size, and include pages with no comments if you like. Each comment shows its type, author, date,
  words and replies, for the pages chosen to print. Saved as "… - comment summary.pdf".
- **Document and stamps** (Print ▸ Comments & forms): the pages, form fields and stamps, without
  other markups.
- **Print note icons** (Print ▸ Comments & forms, with Document and markups): off by default, so
  note icons stay out of print unless you ask. Replies never print on their own.

### Changed

- **Organize pages** ([#74](https://github.com/rohanvijaykumar/paperwing/issues/74), reported from
  the app): the page grid zooms with the viewer's zoom (Ctrl+wheel, pinch, the zoom box), as far as
  you like, with thumbnails drawn sharp once the zoom stops. The page at the top stays where it is,
  the columns fill from the left, and dragging a page moves the others aside to show where it goes.
  The rail keeps its controls over the grid: the page number and Previous / Next pages scroll it a
  row at a time, and Comments, Bookmarks, Page thumbnails and Find text open beside the grid.

### Fixed

- **Organize pages** ([#74](https://github.com/rohanvijaykumar/paperwing/issues/74)): thumbnails
  are no longer blurry at large sizes, and the grid zooms in far enough to read the pages again.

### Tests and build

- New benches, in CI on Windows, macOS and Linux: `check-comments`, `check-note-picture`,
  `check-print-comments` (every Comments & forms choice and each summary layout, through the real
  print dialog) and `check-organize-zoom`.
- The read-aloud bench's Read previous paragraph check no longer misses the reading moving on
  (Linux CI failed it about one run in three).

## [2.0.0] — 2026-12-07

### Added

- **Paperwing for Linux** ([#66](https://github.com/rohanvijaykumar/paperwing/issues/66), asked for
  and tested by [@MoamenElahmdy](https://github.com/MoamenElahmdy)): an AppImage that runs on any
  distribution and updates itself (no libfuse2 needed; the static runtime), a `.deb` and an `.rpm`,
  each for x64 and arm64. Scanning through SANE (and network scanners), read aloud with
  speech-dispatcher's voices (one per language, starting in the user's), Share (the email app via
  `xdg-email`, copy the file, show in folder), printing, signing with a Digital ID file, and every
  tool. Icons from 16 to 512 px. Chromium's sandbox stays on wherever the system allows it (the
  `.deb` installs an AppArmor profile; the AppImage turns it off only where user namespaces are
  blocked, and says so once). The `.deb`/`.rpm` depend on the sound and GBM libraries, and the
  `.rpm` brings a font. Checked in CI on Debian 12/13, Ubuntu 22.04/24.04, Fedora, AlmaLinux 9,
  openSUSE Tumbleweed and Leap, Arch and an arm64 machine (`.github/workflows/linux.yml`,
  `bench/check-linux-app.mjs`). On a Wayland-only desktop, see
  [INSTALL.md](docs/INSTALL.md#linux).
- **Native tools.** All 100+ tools open in Paperwing's own panels: the options on the left, view
  and object settings on the right, and the floating toolbar where it helps. BentoPDF's tool page
  runs hidden behind the panel as the engine, driven by a spec per tool (`src/acro/tools/`), so
  BentoPDF updates still merge in. Live previews on the page for stamps, watermarks, page numbers,
  headers and footers and colour changes; pages picked in the thumbnails fill a tool's page range;
  Combine, Organize, Compare (the two sides line up), Edit text and Prepare a form work right over
  the document; Add stamps has Paperwing's own picker, Create stamp and upload, placed at full
  resolution; Export a PDF opens with a format picker; saved signatures and initials sit in Fill
  and sign's left panel; every multi-file tool lists the open document. Native tools run about
  twice as fast as the old tool pages.
- **Undo anything.** Undo and Redo beside Save (Ctrl+Z, ⇧+Ctrl+Z; ⌘ on the Mac) take back edits,
  markups, form entries, redactions (Apply all too), crops and tools applied to the pages, one step
  at a time, in one timeline per tab that survives pages being rotated, added or removed.
  Right-click Undo for the steps you can undo, Redo for the steps you can redo, named by what they
  did, and go back several at once. Undo also works from a focused dropdown, list or checkbox.
- **Read aloud** ([#60](https://github.com/rohanvijaykumar/paperwing/issues/60), suggested by
  [@Lehnemann](https://github.com/Lehnemann)): Menu ▸ Read this page aloud (⇧+Ctrl+V) or Read aloud
  to the end (⇧+Ctrl+B), pause (⇧+Ctrl+C) and stop (⇧+Ctrl+E), with the computer's own voices and
  each word highlighted. Start from a clicked word or a selection (also from the selection menu),
  skip to the previous or next paragraph, and choose the voice, speed, volume and highlight colour
  (Paperwing's own colour picker). Pages without text offer to recognize it first. A voice that
  doesn't start is reported; a piece macOS drops after a cancel is spoken again.
- **Share**: the Share button emails the PDF with the email app (MAPI on Windows, then `mailto:`),
  sends it to another app with the system's share sheet (WhatsApp included; Windows and macOS),
  copies the file to paste somewhere else, or shows it in its folder.
- **Report a problem** (Help menu): a description, with an optional screenshot or screen recording,
  sent straight from the app to Paperwing's report service, which posts it as an issue here. No
  account needed; an email address, if given, goes privately to the maintainer. **My reports**
  keeps what you've sent and shows what became of each one ("Fixed in …"). Or open it on GitHub
  instead.
- **For organizations** ([#65](https://github.com/rohanvijaykumar/paperwing/issues/65), asked for
  by [@popogomo](https://github.com/popogomo)): the Windows installer installs per-machine and
  silently (`/S /allusers`), a Mac `.pkg` for MDMs, and policies that turn off update checks and
  Report a problem, locked: `HKLM\SOFTWARE\Policies\Paperwing` with ADMX/ADML templates for Group
  Policy and Intune, a configuration profile for `app.paperwing.desktop` (sample `.mobileconfig`),
  and `/etc/paperwing/policies.json` on Linux. About Paperwing says when a setting is managed. See
  [docs/ADMIN.md](docs/ADMIN.md).
- **Links show where they go**: pointing at a link in a PDF shows its address in a small bar before
  you open it; email and phone links offer Send email / Call / Send text and Copy.
- **What's new tour**: animated cards of Paperwing's main features, with 2.0's changes marked.
  After updating, a "Welcome" toast offers it (never a dialog on first launch); Help ▸ What's new
  opens it any time, with All the changes for the full notes.
- **Scan dialog ▸ Reorder** ([#58](https://github.com/rohanvijaykumar/paperwing/issues/58),
  suggested by [@Lehnemann](https://github.com/Lehnemann)): interleave, deinterleave and reverse
  the pages, for two-sided documents scanned one side at a time, as NAPS2 does.

### Changed

- **Edit a PDF in your language**: Arabic, Hebrew, Persian, Urdu, Hindi and the other Indian
  scripts, Thai, Lao, Khmer, Myanmar and Vietnamese read and edit correctly: no lost or extra
  spaces, letters joined with the fonts on your computer, right-to-left paragraphs keep their right
  edge, and editing one paragraph leaves the rest untouched. The editing engine is now built from
  BentoPDF's source with a patch (`.github/workflows/engine.yml`,
  `vendor/bentopdf-pdfium/patches/`, listed in [UPSTREAM-PATCHES.md](docs/UPSTREAM-PATCHES.md)),
  and a CI job edits PDFs in 33 languages.
- **A new look**: a new icon (the folded flag, larger, lifted off its red tile), a deeper, more
  vivid sweep of colour on Home whose sheen fades as the page scrolls, a search on Home with no box
  until it's pointed at, and one look across toolbars, dialogs, menus, tooltips and the viewer's
  panels (Comments, Bookmarks, Find text, Annotation style). The right rail has a button to show
  or hide its panel.
- **About Paperwing** in the What's new look: the "Folded airplane taking off" artwork with the
  details right on drifting colours (no panel), smaller, darker in the dark theme, higher contrast.
  The Windows installer and the Mac disk image use the same artwork (the picture runs the full
  height of the disk image's window, with square corners).
- **Zooming stays sharp**: pages are drawn sharp while you zoom with the mouse wheel, a trackpad
  pinch, the keyboard or the zoom rail; zooming never jumps, pages stay centred, and a quick pinch
  follows the fingers.
- **Small windows**: Paperwing works down to 360×280, in every Snap layout on Windows and Split View
  and tiling on the Mac (and the Mac menu bar has a Window menu). Toasts fit on one line when they
  can, and their button never wraps.
- **Selecting text follows the pointer**: past the end of a line it takes the line to its end,
  between lines it picks the nearer one, below the text it goes to the end, and each end stops
  between the characters you point at.
- **Scrollbars** look the same everywhere and show only while scrolling.
- Find text or tools: "Find … in document" searches the document for the words; tool search keeps
  each tool's best match.
- The title bar's Menu and Home buttons keep their size with many tabs open.
- Export save dialogs are titled "Save As" (were the download's address).
- Release packages come with build provenance attestations.

### Fixed

- **Scanning from a document feeder** ([#55](https://github.com/rohanvijaykumar/paperwing/issues/55),
  reported and tested by [@Lehnemann](https://github.com/Lehnemann)): pages no longer come out cut
  short or empty with some WIA and network scanners (JPEGs whose height comes at the end, in a DNL
  marker, are fixed before delivery; WIA reads each page from its start), an empty feeder says to
  check it, and a page that can't be read is reported at once instead of making a broken PDF.
- **Mac full screen** ([#62](https://github.com/rohanvijaykumar/paperwing/issues/62), reported by
  [@ksubra22](https://github.com/ksubra22)): no room kept for the hidden window buttons, and the
  title bar moves as soon as the window does.
- Mouse-wheel zoom moves in even, eased steps again, and its preview never passes the smallest zoom.
- Add a comment: the note's words can be typed straight away. Escape ends typing in a text box, and
  the first click after typing works.
- Page thumbnails: Escape that closes their menu keeps the pages selected.
- Validate signatures checks again when its trust choices change; signing a changed signed document
  asks first, with nothing in the viewer covering the bar.
- Going to a page past the end, Ctrl+wheel in the page grid, stale tooltips, and Page dimensions'
  list of sizes.

### Tests and build

- Linux CI (`linux.yml`): every bench under a virtual display, scanning with SANE's test backend,
  printing to a virtual printer, Wayland, and the packages on each distribution.
- Viewer patches stop the build if one no longer fits, and `bench/check-viewer.mjs` checks the
  viewer as Paperwing uses it; docs/BUILDING.md has a checklist for BentoPDF updates.
- New benches: `check-read-aloud`, `check-share`, `check-links`, `check-scrollbars`,
  `check-policy`, `check-crop-undo`, `check-small-window` and more; `check-forms` checks list boxes;
  `packaging.test.mjs` checks every module the packaged app requires is packaged.

## [1.3.1] — 2026-11-08

### Fixed

- **Scan dialog ▸ Output ▸ Append to file ▸ Browse…** didn't open the file picker with no document
  open: the list held only "Browse…", already chosen, so choosing it again did nothing. Browse… is
  now a button beside the list of open documents and picked files ("No file chosen" when empty);
  cancelling the picker keeps the earlier choice, and a file picked twice is listed once.
- **Dropdowns** in Paperwing's own dialogs and panels (scan, Scanner options, Enhance scanned
  pages, Print, Preferences, Sign as, Create a new Digital ID, Form fields) draw their own list in
  the app's menu style (`appearance: base-select`): no more pale-blue system highlight in the dark
  theme, the app's font instead of the system one, long choices cut with "…", and Escape closes
  just the list rather than the dialog (`src/acro/dropdowns.ts`). BentoPDF's tool pages keep the
  system list for now.
- **Scan dialog links** (Add by IP address…, Options…, Save as preset…) are styled as links (accent,
  underline on hover) instead of getting a grey pill; focus rings at the settings' left edge are no
  longer clipped.
- **Scan dialog status** moved under the pages / preview, so it no longer runs into the settings'
  scrolled-off edge.
- **Use a certificate bar** (and the "changed on disk" and "scripts" bars) showed a truncated title
  ("Use a cer…"): sized to their content and centred with `translate`, so the slide-in no longer
  fights the centring.
- The bar's **Validate signatures** and **Add a timestamp** open under those names (were "Validate
  Signature" / "Timestamp PDF").
- **Main menu ▸ Create PDF from scanner** lists your own presets after the built-in ones.
- **Command palette** no longer lists Scan & OCR and Enhance scanned pages twice.
- **Import from a scanner app** clears a stale status and drops a still-loading scanner's late
  answer.

### Tests

- New `check-controls` bench (dropdowns, links, focus, status, bars, palette, menu; dark and light)
  and `paperwing-dropdowns.test.ts`; `check-scan-more` clicks Browse… with nothing open, cancels the
  picker, picks a file, then the same file again.

## [1.3.0] — 2026-11-07

### Added

- **Scanning**, in a dialog like the print dialog: Create ▸ Scanner, All tools ▸ Create a PDF ▸
  Scanner, Convert ▸ Create PDF from, Insert pages ▸ From scanner (the page thumbnails' menu), the
  main menu's Create PDF from scanner ▸ a preset (scans at once; also in the macOS menu bar) and the
  command palette. Suggested by [@Lehnemann](https://github.com/Lehnemann)
  ([#35](https://github.com/rohanvijaykumar/paperwing/issues/35)).
  - **Every scanner, listed once**: WIA and TWAIN (64- and 32-bit drivers) on Windows, Image
    Capture on the Mac, and network scanners without drivers (AirScan / eSCL / Mopria), found
    automatically or added by IP address. Options ▸ Driver switches how a scanner is reached;
    also the scanner's own window, TWAIN's transfer method, stop on double-feed and how long to
    wait for a slow network scanner. For scanners that only work with their own app (ScanSnap),
    **Import from a scanner app** watches the folder it saves to.
  - **Presets** (Autodetect color mode, Black and white, Grayscale and Color document, Color
    photograph, and your own with Save as preset…), settings kept per preset and per scanner.
  - **Preview** on a flatbed: the whole glass, fitted to the window; the document is found and
    boxed; drag the corners to scan just that (exactly that, whichever driver: the box is cut out
    of the scan here, as some drivers ignore where an area starts). The paper size chosen shows as
    its box on the glass. Color mode, threshold, brightness and contrast show on the preview as
    they're changed, and the pages come out the same. Preview stays available between passes; with
    the document feeder chosen, the pane says why it can't preview.
  - Flatbed or feeder, front sides or both (Scan reverse sides for one-sided feeders), flip back
    sides; color mode with threshold, resolution, paper sizes, auto-size and custom sizes,
    brightness and contrast. Only what the scanner can do is shown; what it can't do itself is done
    afterwards.
  - **Clean-up**: deskew (on by default), auto-crop, background removal, descreen, text
    sharpening, despeckle, remove blank pages (with a sensitivity), edge shadow removal,
    auto-rotate and rotate all.
  - **File size**: Small size ↔ High quality; JPEG or ZIP for color and gray, CCITT Group 4 for
    black and white; Compress after scanning opens Compress a PDF on the result.
  - After each pass, the pages so far: rotate, delete, drag to reorder, rescan a page, keep a page
    found blank; then Scan more pages, Scan reverse sides or Scan is complete (your last choice is
    offered first).
  - **Output**: a new document ("Scan 2026-11-06 18.30.pdf", unsaved, recovered after a crash),
    appended to an open document or to any PDF on disk (opened with the pages added, never saved
    behind your back; Undo takes them out), inserted before or after any page, or saved as several
    files. Recognize text (OCR) right after scanning, Make PDF/A compliant, Add metadata.
- **All tools ▸ Scan & OCR** is a start page: Select a file, Scan a document, or **Enhance scanned
  pages** (the clean-up on a PDF that's already scanned; Undo takes it back).
- **Sign with a certificate installed on your computer**: All tools ▸ Use a certificate ▸
  **Digitally sign**, drag a box on the page, choose a Digital ID, choose how the signature looks,
  and Sign. The list shows the certificates in the Windows certificate store and the macOS Keychain,
  smart cards and USB tokens included, filtered to the ones that can sign (Show all certificates
  lists the rest, with why they can't sign), with View details and Refresh. Your private key never
  leaves Windows, the Keychain or the card: the system signs, and asks for your PIN itself, in front
  of Paperwing. Wrong PIN, a locked card and a removed card are said in plain words; cancelling the
  PIN prompt just takes you back. Configure New Digital ID uses a .pfx, .p12 or PEM file (what Use a
  certificate took before) or creates a self-signed ID, saved as a password-protected .pfx. Sign as
  has appearances (name, date, reason, location, distinguished name, labels, an image), made and
  edited there, a reason and location, **Lock document after signing**, and a timestamp server.
  Signatures are PAdES (ETSI.CAdES.detached), RSA or ECDSA (P-256, P-384, P-521), with long-term
  validation information when the certificate comes from a certificate authority; a document locked
  by a signature can't be signed again. Asked for by u/dwbmb on Reddit.
- **Validate signatures** reads ECDSA signatures, shows a signature's timestamp ("Timestamped by …")
  and lists document timestamps (Add a timestamp), and in the desktop app can trust the root
  certificates in the Windows certificate store or the Keychain (an option, off by default). Each
  result says what it means and what to do.

### Changed

- **New look for Home and About.** Home has a soft, pearly sheen in the light theme and a deep,
  iridescent glow in the dark one; the tool cards in dark look as everywhere else in the app. About
  Paperwing shows a flowing ribbon of colour (one picture for light, one for dark), with the details
  on frosted glass. The look of each release now lives in one folder (`src/acro/edition/`), so a
  later release can bring a new one.
- **BentoPDF 2.8.11**: measuring distances, perimeters and areas in Edit a PDF (with scale,
  calibration and snapping), a redesigned PDF Multi Tool that handles very large documents,
  Compress on BentoPDF's new Hyper Compress engine, and more. See
  [BentoPDF's release notes](https://github.com/alam00000/bentopdf/releases/tag/v2.8.11).
- **No more "upload" and "download" in the tools.** The tools came from a website and said
  "Upload certificate", "Save & Download Signed PDF" and "Runs entirely in your browser", which
  made it look as if files went to a server. They never did: Paperwing has no server. The tools
  now say what happens: **Choose** a file, **Save** the result, on your computer. The Download
  button at the top (and File ▸ Download a copy) is now **Save a copy**. Reported by u/dwbmb on
  Reddit.
- **Electron 45.2.1** (from 45.0.0), the framework the desktop app runs on.

### Fixed

- Saving a document with no changes writes it exactly as it was, so the signatures in it stay
  valid (Save, Save As and Save a copy; Validate signatures and Add a timestamp get it as it is too).
- **A signed document you've changed asks before it's saved or signed**: writing it anew leaves its
  signatures invalid, and Paperwing did that without a word. Save offers to save the changes as a
  copy, keeping the signed original.
- **Validate signatures is right about documents signed by several people** (each earlier
  signature covers its version; before, all but the last showed "Modified after signing"),
  **changed after signing** (it says what changed: pages, page content, comments or form values)
  **or timestamped** (a certificate that has expired since doesn't make a timestamped signature
  expired). A signing time stored in UTC no longer shows hours off.
- Add a timestamp's result keeps its timestamp and signatures when it's validated or saved.
- Form fields on rotated pages show in the right place, and a digital signature on a rotated or
  cropped page lands where its box was drawn.
- **Dialogs work with the keyboard and screen readers.** A dialog takes focus when it opens, Tab
  stays inside it, screen readers announce it, and closing it (or a menu) returns focus to where
  you were. By [@BronzeKnuckles](https://github.com/BronzeKnuckles)
  ([#33](https://github.com/rohanvijaykumar/paperwing/pull/33)).
- In a browser, a save that fails (or only downloads a copy) no longer marks the document saved, so
  closing it still asks first. By [@Rian199](https://github.com/Rian199)
  ([#36](https://github.com/rohanvijaykumar/paperwing/pull/36)).
- **Highlighted text can be copied.** With a highlight selected, Ctrl+C (⌘C on macOS) copies the
  text it marks, and its menu has **Copy text**; the same for underline, strikethrough and
  squiggly. A highlight made in another app is read from the page. Reported by u/WildAd9195 on
  Reddit ([#38](https://github.com/rohanvijaykumar/paperwing/issues/38)).
- Two hardening fixes in code from BentoPDF, found by code scanning: Compress's worker ignores
  messages from anywhere but the app, and the website's language redirect only leads to pages on
  the same site.

## [1.2.4] — 2026-10-31

### Added

- **Fill in forms right on the page**, as in Firefox: click a field and type, tick checkboxes,
  choose radio buttons, pick from dropdowns and lists, and Tab from field to field (onto the next
  page too). The fields are Firefox's own (the same as in Fill & Sign), so they respond at once,
  with nothing drawn again as you fill in. Text in any script works, including Cyrillic, Chinese and
  Hindi, and the fields stay fields when saved (nothing is flattened). A Form fields panel lists the
  same fields, always in step with the page, and Highlight fields tints them; required fields are
  outlined. Read-only fields stay locked; signature fields lead to Fill & Sign. Fields fill in with
  the Hand tool too. Ctrl+Z takes back a change (all you typed in a field at once). Old XFA forms,
  which the page can't fill in, say to use Fill a form, which can (with a button that opens it).
  Reported by [@austinwilkerson](https://github.com/austinwilkerson) in
  [#26](https://github.com/rohanvijaykumar/paperwing/issues/26).
- **Paperwing's own print dialog**, the same on Windows, macOS and Linux, with a preview of exactly
  what will print: the printer (your default one is chosen first), copies, color or black and white,
  two-sided; all pages, the current page or a range like `1-3, 5`, odd or even pages, reversed; the
  paper size and orientation; fit to the paper, actual size, shrink oversized pages or a custom
  scale; several pages to a sheet; booklets; and whether comments print. Text stays text, and
  comments and filled-in forms print as they show. Printing in Fill a form, Fill & Sign and Add
  Stamps prints what you filled in, signed or stamped there. Thanks to
  [@austinwilkerson](https://github.com/austinwilkerson), whose
  [#24](https://github.com/rohanvijaykumar/paperwing/pull/24) showed the way.
- **Form scripts run**, as in browsers: totals worked out as you fill in, numbers and dates
  formatted, entries checked, and the document's messages (such as instructions when it opens)
  shown. They run sandboxed, in the same engine Firefox uses: they can't reach your files or the
  internet, or send the form anywhere. Preferences ▸ Run form scripts turns them off; a notice then
  says the document has some. A tool showing the document (Fill & Sign, Fill a form, Add Stamps)
  shows its messages the same way, once. Reported by
  [@austinwilkerson](https://github.com/austinwilkerson) in
  [#27](https://github.com/rohanvijaykumar/paperwing/issues/27).
- **Full screen** (Ctrl+L): one page at a time, as big as the screen allows, on black. The arrow
  keys, Page Up and Down, Space, the mouse wheel or a click turn the page; Esc leaves, back at the
  zoom you had, on the page you got to. Read mode (Ctrl+H) still hides the toolbars and panels
  inside the window.
- **What's new**: after an update, Paperwing offers this version's notes once, and Help ▸ What's
  new shows them any time (offline too).

### Changed

- Open (Ctrl+O) starts in the folder you last opened or saved a PDF in, instead of the desktop; Save
  As starts in the document's own folder.
- Every tool looks like the rest of Paperwing, in light and dark: the same fields, buttons, panels,
  headings, notes and upload boxes throughout. Scan & OCR's Advanced settings were dark in the light
  theme and set apart from the rest; they now open like the other tools' settings.
- The tools say Paperwing where they said BentoPDF (titles, messages, the files some tools save).
  BentoPDF is still credited in About, the README and NOTICE.md.
- Booklet printing explains how to print both sides on a printer that prints one side.

### Fixed

- File Explorer's thumbnails and preview of a PDF form (Windows) left out its fields: the boxes,
  checkboxes and what was filled in. They now show, as in Paperwing.
- PDFs dragged in from File Explorer didn't open: the files were read after the browser had
  already let go of them. Reported by [@Lehnemann](https://github.com/Lehnemann) in [#30](https://github.com/rohanvijaykumar/paperwing/issues/30).
- Shortcuts followed the keys' places on a US keyboard, not the keyboard layout: on Colemak,
  Dvorak, AZERTY or QWERTZ, Ctrl+Z is now the key marked Z. Layouts for other scripts (Russian,
  Greek, Hebrew...) still use the keys' usual places; a character typed with AltGr (Polish ą,
  German @) never triggers a shortcut, and neither does typing with an input method (Japanese,
  Chinese, Korean). Reported by [@Lehnemann](https://github.com/Lehnemann) in [#29](https://github.com/rohanvijaykumar/paperwing/issues/29).
- Full screen said to press Ctrl+H, read mode's shortcut, to leave it.
- A tool's own Close or Back (Organize pages' Close, for one) showed BentoPDF's home page inside
  the tool. They now close the tool, as the workspace's Close does.
- A tool's messages under its main button (Table of Contents' "no bookmarks" error, for one) were
  partly hidden behind it.
- Preferences scrolled although everything in it fitted, and long dialogs' scroll bars squared off
  their rounded corners. Dialogs now grow to fit the window and only scroll when it's too small.
- After Export in Edit a PDF, going back to the document's tab showed a blank page once its
  "saved" message was closed. The editor now stays open with your edits, and any tool that would
  go back to an empty upload screen gets the document again instead.
- Saved form values and checkbox marks didn't show in the viewer. Thanks to
  [@austinwilkerson](https://github.com/austinwilkerson)
  ([#25](https://github.com/rohanvijaykumar/paperwing/pull/25)).
- Printing from the desktop app sent nothing to the printer (found on Windows in
  [#24](https://github.com/rohanvijaykumar/paperwing/pull/24)).
- Markdown to PDF's Export PDF opened a print dialog that couldn't preview in the desktop app. The
  PDF now opens as a document, ready to save or print.
- Changing pages (rotate, delete, insert) in a large document and switching tabs meanwhile showed
  that document's pages under the other tab.
- Saving, printing or opening a tool on a document that couldn't be prepared did nothing; it now
  says why. A tool's result that can't be shown is offered to save instead of being lost.
- Escape closed every dialog at once when one showed over another (a document's message over
  "Save changes?"); it now closes the top one. Pressing Ctrl+P twice on a large document no longer
  opens two print dialogs.
- Saving the same file twice in quick succession could mix the two; files are now written whole,
  one save after another. A download of an engine (Office conversion) that stalls now fails and can
  be retried instead of waiting forever, and a print that never gets ready times out.
- A PDF named on the command line while Paperwing was already open (`Paperwing.exe file.pdf` from
  another folder) wasn't found.

## [1.2.3] — 2026-10-28

### Changed

- Paperwing checks for updates every time it starts (before, a launch within an hour of the last check
  skipped it, so a release could go unnoticed for hours), and every two hours while it's open instead
  of six. Choosing **Later** on the notice now holds it back for a day, so checking on every launch
  doesn't show it each time you open Paperwing; **Help ▸ Check for updates** always shows it.
- Built on Electron 45 (from 44.8), with electron-builder 26.18 and electron-updater 6.8.11.

### Fixed

- On touchscreen Windows computers, **Select** (V) could leave the viewer in Hand mode, so text
  couldn't be selected or copied
  ([#20](https://github.com/rohanvijaykumar/paperwing/issues/20)). Select now always selects text,
  and Hand (H) still pans. Thanks to [@Lehnemann](https://github.com/Lehnemann) for reporting it
  and [@austinwilkerson](https://github.com/austinwilkerson) for the fix
  ([#19](https://github.com/rohanvijaykumar/paperwing/pull/19)).
- Long file paths in tooltips (hovering a tab or a Recent file) ran off the edge of the window. They
  now wrap after a folder and stay inside it.
- On Windows, the taskbar's **Recent** list showed only one of several files with the same name
  (versions of a document kept in different folders, say): Windows keeps one entry per file name.
  Paperwing now keeps its own list of the last 10 files, with the folder after the name when files
  share one. Home ▸ Clear recent clears it too.

### From BentoPDF

Fixes from BentoPDF's main branch since 2.8.10 (not yet in a BentoPDF release):

- **Validate Signature** detects signatures whose dictionary has no `/Type` entry.
- **XPS to PDF** repairs XPS files from scanners that failed to convert.
- **Merge PDF** shows clearer result and error messages.
- **Markdown to PDF**: wide tables fit when printing, and the editor panes no longer collapse.

## [1.2.2] — 2026-10-27

### Added

- Paperwing has a website: [paperwingapp.com](https://paperwingapp.com). **Help ▸ Paperwing website**
  and the About box link to it.
- Files with the same name are told apart: tabs and Home's Recent list show the folder each one is
  in (`Resume.pdf  Acme Corp` / `Resume.pdf  Globex`), and hovering shows the full path.
- When another app saves a PDF that's open in Paperwing, a notice says so, with **Reload** to show the
  new version (keeping the page and zoom) or **Dismiss** to keep working on the one you have.
- Saving asks first if another app saved a newer version of the file since you opened it: replace it,
  save yours as a copy, or cancel.
- Right-click a tab for **Close**, **Close other tabs**, **Close tabs to the right**, **Show in File
  Explorer** (Finder on macOS), **Copy path** and **Reopen closed document**.
- The window opens at the size and place you left it, maximized if it was. If that place is on a
  screen that's no longer connected, it opens at the default place instead.

### Fixed

- Opening a PDF that's already open in a tab, after another app saved a new version of it (a resume
  regenerated under the same name, say), showed the old version until Paperwing was restarted. Paperwing
  now compares the file on disk with what the tab shows: it loads the new version in place, keeping the
  page and zoom, and asks first if the tab has unsaved changes. Opening an unchanged file still just
  switches to its tab.
- Served from a web server (self-hosting), changing the theme while a tool was still loading could
  switch it back: the tool applied the theme it was opened with and saved it over your choice. The
  desktop app wasn't affected.

## [1.2.1] — 2026-10-19

### BentoPDF 2.8.10

Paperwing now builds on BentoPDF 2.8.10 (from 2.8.8):

- Security hardening of Sanitize, Flatten, Redact and signature validation (hidden content and form
  fields are removed more thoroughly, redaction also clears document data, signature checks are
  stricter)
- A newer PDF engine and viewer
- Translation fixes
- Three tools have new internal names (PDF to Word, Protect, Unlock); pinned and recently used tools
  follow them

### Changed

- Paperwing looks for updates each time it starts (at most once an hour) and every 6 hours while
  it's open, instead of once a day: a new version could go unnoticed for a day if Paperwing had
  checked shortly before
- The Windows installer no longer downloads updates by itself: a notice (and a dot on Help) says a
  new version is available, and it downloads only when you choose **Update**, showing its
  progress, then offers **Restart now** or **Later**

### Fixed

- Keyboard shortcuts in tooltips were barely readable (grey on grey) in both light and dark
  themes; they're now shown as an outlined key in high-contrast text
- The Windows taskbar icon was still a few pixels smaller than other apps' (a 1 px margin in the
  32 and 40 px sizes used at 125–150% scaling); it's now edge to edge at every size, and Linux gets
  a full-size icon too (macOS keeps Apple's standard icon grid)
- Tooltips could fail to appear while the document view scrolled or moved focus on its own
- Validate Signatures showed a valid signature as unverified when its signer's certificate wasn't
  the first one in the signature

## [1.2.0] — 2026-10-19

### Added

- Toolbar buttons with related tools work as one: the arrow (or a right-click or long press) opens
  the related tools, the one you pick becomes the button's tool, and the choice is remembered.
  Select | Hand | Marquee zoom, Note | Stamp, Highlight | Underline | Strikethrough | Squiggly |
  Highlighter, Pen | Line | Arrow | Rectangle | Oval | Polygon, Text | Callout
- Tooltips everywhere, in the workspace and every tool, with the keyboard shortcut
- Page thumbnails: right-click a page to rotate, insert a blank page or pages from another file,
  extract, move or delete it, or drag it to a new place. Ctrl/Cmd+click and Shift+click select
  several pages, which then rotate, extract, delete and move together. Drop PDFs onto the
  thumbnails to insert their pages there. Ctrl+Z undoes page changes
- Unsaved edits to any document are kept safe every few seconds and come back after a crash
  (named "… (Recovered).pdf" when the original file exists)
- Closing a full-page tool with unsaved work (Edit a PDF, Prepare a form, Organize pages…) asks
  first
- Recent files in the Windows taskbar jump list and the macOS Dock menu; Clear recent clears
  them too
- macOS and the Windows portable build: a new version's notice stays until you choose Download
  or Later, Help shows a dot (and **Download Paperwing …**) until you've updated, and Download
  fetches the file for your computer (the DMG for your Mac's chip, or the portable zip) instead
  of opening the release page
- PDFs that use the standard fonts without embedding them (Times, Helvetica, Courier, Calibri,
  Cambria…) are drawn in metric-compatible fonts, so text keeps its look and spacing

### Changed

- The PyMuPDF, Ghostscript and coherentpdf engines ship with the app: PDF to Word, PDF/A, Font
  to Outline, Rasterize and the other tools that use them no longer download anything from a
  CDN, and work offline (the installer grows accordingly)
- Scan & OCR works offline in English: the Tesseract engine, the English data and the text-layer
  font ship with the app. Other languages, and text-layer fonts for non-Latin scripts, download
  once when first used (before, all of it came from a CDN)
- Tools show only what makes sense inside Paperwing: no website sections, no second upload box
  or "remove file" for the open document, no duplicate Download, Print or Open buttons in the
  embedded viewers, and no main button before there's anything to do
- Recently used tools appear under the name you opened them with
- Taskbar and Dock icons are sized like other apps' (the Windows icon was too small)

### Fixed

- Tools briefly showed their upload screen or website header before the document appeared
- Copying text from some PDFs (e.g. made by wkhtmltopdf) gave tabs instead of spaces, and search
  couldn't find phrases in them
- Clicking a rail button or a tool while a full-page tool was open did nothing
- Edit a PDF: changing a text's font had no effect, System fonts showed an error, and text whose
  spaces are tabs exported with broken lines
- Fill & Sign and Fill a form failed to save, and Timestamp couldn't reach the timestamp server
- Results downloaded from the embedded PDF viewers went to Downloads instead of opening in
  Paperwing
- Fill & Sign opened with the Highlight tool selected

## [1.1.0] — 2026-10-14

### Added

- Home shows a preview of each recent file's first page, in the list and the grid
- File Explorer shows PDF thumbnails (Windows) while Paperwing is the default PDF app
- Pick or type any zoom percentage from the right rail (or Ctrl+Y)
- The open side panel's rail button is highlighted, pressing it again closes the panel, and a
  **Hide panel** button appears while one is open
- **Clear recent** on Home (starred files stay)
- Documents reopen at the page and zoom they were left at (a Preferences switch turns it off)
- Right-click a recent file: Open, Show in File Explorer / Finder, Copy path, Compress, Combine
  with other files, Star, Remove
- Batch: starting a tool that takes many files (Compress, Flatten, Repair, PDF to Word, PDF/A…)
  without a document and picking several PDFs runs it on all of them at once
- The Windows installer updates itself: new versions download in the background and install on
  restart (Restart now / Later) or on the next quit

### Changed

- No launch screen: the window appears as soon as it's ready, in about a second instead of
  two and a half
- Session restore brings back every tab at once but loads only the one in front; the others
  load when you open them
- Scrolling uses a quarter of the CPU it did and stays at 60 fps on long and scanned documents
- The Latin fallback font ships with the app, so opening a PDF never downloads one
- About uses the launch screen's look; Home no longer has a **Your computer** entry (it only
  opened the file dialog, like **Select a file**) or a sidebar: Recent | Starred is the heading
- Documents made by tools open as unsaved: closing asks Save / Don't save, they stay out of
  Recent until saved, and a recovery copy brings them back after a crash. (Before, they were kept
  as copies in the app's database, or not at all over 40 MB, and closing didn't warn.)
- Files dropped onto the window open by their real path, like files from the Open dialog
- Going to a page number jumps there instead of scrolling past every page

### Fixed

- Ctrl+mouse wheel zoomed out to the minimum in one notch; it now zooms in even, smooth steps
- The Automatic zoom preference (fit width, up to 150%) was sometimes ignored
- Escape didn't close a popover pressed right after it opened

## [1.0.1] — 2026-10-12

### Changed

- Annotation styles (colour, opacity, stroke width…) open in the right sidebar beside the
  navigation rail, instead of on the left over the floating annotation toolbar
- New **Annotation style** button on the right rail

## [1.0.0] — 2026-10-12

First public release, built on BentoPDF 2.8.8.

### Added

- Desktop app for Windows (installer and portable `.zip`) and macOS (Apple Silicon and Intel)
- Paperwing workspace: tabbed documents, Home with recent and starred files, a searchable All tools
  sidebar, Edit / Convert / E-Sign tool panels, floating quick-action toolbar and right navigation
  rail
- Built-in viewer with comments, highlights, drawing, text boxes, shapes, stamps, links and redaction
- Password-protected PDFs open after a password prompt
- Every BentoPDF tool runs beside the open document (side panel, or the document area for editors); tools that start from other files open in a workspace tab where the result appears
- Light and neutral dark themes that follow the system, with an override in Preferences
- Keyboard shortcuts including single-key tool accelerators; macOS menu bar
- Command palette (Shift+Ctrl+P), pinned and recently used tools
- Unsaved-change indicators, save prompts when closing tabs or the window, session restore and
  reopen closed tab (Shift+Ctrl+T)
- Preferences, document properties, zoom to, read mode and full screen
- Native open/save dialogs, "Save" back to the original file, PDF file association, single instance
- Optional once-a-day update check against GitHub Releases
- Launch screen that appears on its own before the main window, and background warm-up of the PDF engine for fast first open
- Small download: the LibreOffice engine for Office → PDF conversion is fetched once on first use (SHA-256 verified), and unused Chromium files are trimmed
- Automatic default zoom (fit width, up to 150%), configurable in Preferences
- Tool pages run on their own origin, isolated from the workspace and its file bridge (see [SECURITY.md](SECURITY.md))
- Unit tests for the shell and an end-to-end UI test suite

[Unreleased]: https://github.com/rohanvijaykumar/paperwing/compare/v2.2.2...HEAD
[2.2.3]: https://github.com/rohanvijaykumar/paperwing/releases/tag/v2.2.3
[2.2.2]: https://github.com/rohanvijaykumar/paperwing/releases/tag/v2.2.2
[2.2.1]: https://github.com/rohanvijaykumar/paperwing/releases/tag/v2.2.1
[2.2.0]: https://github.com/rohanvijaykumar/paperwing/releases/tag/v2.2.0
[2.1.0]: https://github.com/rohanvijaykumar/paperwing/releases/tag/v2.1.0
[2.0.0]: https://github.com/rohanvijaykumar/paperwing/releases/tag/v2.0.0
[1.3.1]: https://github.com/rohanvijaykumar/paperwing/releases/tag/v1.3.1
[1.3.0]: https://github.com/rohanvijaykumar/paperwing/releases/tag/v1.3.0
[1.2.4]: https://github.com/rohanvijaykumar/paperwing/releases/tag/v1.2.4
[1.2.3]: https://github.com/rohanvijaykumar/paperwing/releases/tag/v1.2.3
[1.2.2]: https://github.com/rohanvijaykumar/paperwing/releases/tag/v1.2.2
[1.2.1]: https://github.com/rohanvijaykumar/paperwing/releases/tag/v1.2.1
[1.2.0]: https://github.com/rohanvijaykumar/paperwing/releases/tag/v1.2.0
[1.1.0]: https://github.com/rohanvijaykumar/paperwing/releases/tag/v1.1.0
[1.0.1]: https://github.com/rohanvijaykumar/paperwing/releases/tag/v1.0.1
[1.0.0]: https://github.com/rohanvijaykumar/paperwing/releases/tag/v1.0.0
