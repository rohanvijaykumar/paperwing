## Paperwing 2.1.0

Comments work the way they do in Acrobat, you can print a summary of them, and Organize pages zooms
as far as you like again. If you're coming from 1.3, everything new in 2.0 is listed below too.

### New in 2.1

- **Comments, as in Acrobat.** Select text and choose **Add comment** to highlight it and write a
  comment beside it. Hover a comment or a note to see who wrote it and what it says; click it to
  open its comment box, reply, edit or delete. Notes are a rounded bubble that looks the same in
  thumbnails, in Organize pages and in other PDF apps.
- **Summarize comments.** In Print, under Comments & forms, print or save a summary of the
  comments instead of the document: each page with its comments beside it, the pages followed by
  their comments, or just the comments, sorted by page, author, date or type.
- **More print choices.** Comments & forms adds **Document and stamps**, and **Print note icons**
  for when you want notes on paper. As in Acrobat, note icons stay out of print by default.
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
for updates** if it hasn't offered 2.1.0 yet. On macOS and the portable build, download it below
and install it over the old version. On Linux, see
[Installing Paperwing](https://github.com/rohanvijaykumar/paperwing/blob/main/docs/INSTALL.md#linux).
Full list of changes: [CHANGELOG.md](https://github.com/rohanvijaykumar/paperwing/blob/main/CHANGELOG.md).
