---
title: "Accessibility"
summary: "Use Paperwing with the keyboard alone, with a screen reader, with large text or reduced motion, in a small window, and have documents read aloud."
keywords: [accessibility, a11y, keyboard only, no mouse, screen reader, narrator, nvda, voiceover, tagged pdf, low vision, large text, zoom, reduced motion, dyslexia, single-key shortcuts]
---

This page gathers what Paperwing does to help everyone use it: working
without a mouse, screen readers, seeing pages bigger, listening instead of
reading, and calmer screens.

## Keyboard only

You can do almost everything in Paperwing from the keyboard.

- Tab and Shift+Tab move between buttons, boxes and lists. The one that has
  the focus shows a clear outline.
- Enter or Space presses the focused button.
- In a menu, the up and down arrow keys (and Home and End) move between the
  items, Enter picks one, and Esc closes the menu. A menu opened from the
  keyboard starts on the item in use, or the first.
- A button that has only an icon shows its name (and its shortcut, if it has
  one) when it gets the focus, as when you point at it.
- Dialogs keep the focus inside them while they're open. Esc closes them.
- Every command has a keyboard shortcut or is in the
  [command search](page:reference/command-search) ({{key palette}}): type what
  you want, pick it with the arrow keys, press Enter.
- On Home, select a recent file and press the Menu key or Shift+F10 for its
  menu.

See [Keyboard shortcuts](page:reference/shortcuts) for every shortcut, or
choose **Help ▸ Keyboard shortcuts** in the app.

### Turn off single-key shortcuts

Some shortcuts are a single key, such as H for the hand or S for a sticky note.
They never work while you're typing in a field. If you press them by accident,
or they clash with other software (such as speech control), turn them off:

1. Choose **Menu ▸ Preferences…** ({{key prefs}}).
2. Under **Keyboard**, turn off **Single-key accelerators**.

The shortcuts with Ctrl (⌘ on a Mac) keep working.

## Screen readers

Paperwing's buttons, menus, panels and dialogs have names that screen readers
announce, including buttons that only show an icon. Menu items say whether
they're ticked, and messages such as "Saved" are announced when they appear.

The pages themselves are drawn as pictures on screen, so a screen reader can't
yet read a document's text from the page view. To hear a document, use
[Read aloud](page:viewing/read-aloud), or turn it into plain text with
[PDF to text](tool:pdf-to-text) and open that in an app your screen reader
reads well.

### Tagged PDFs

A [tagged PDF](glossary:tagged-pdf) stores the reading order of its contents
and what each part is, so screen readers can read it properly. Some tools take
the tags away:

- [Compress a PDF](tool:compress-pdf) with **Remove structure tree** on.
- [Rasterize PDF](tool:rasterize-pdf), which turns pages into pictures, so
  there's no text left to tag.

If people with screen readers will use your document, keep a copy of the
tagged version, and check the result of any tool that rebuilds the pages.

## See pages bigger

- [Zoom](page:viewing/zoom) up to 6000%, with {{key zoomIn}}, Ctrl (⌘) and the
  mouse wheel, or a pinch on a trackpad.
- [Marquee zoom](page:viewing/zoom#zoom-in-on-one-part-marquee-zoom) ({{key toolZoom}}):
  drag a box around what you want to see bigger.
- [Read mode](page:viewing/read-mode) gives the document the whole window, and
  full screen the whole screen.
- Pages are drawn sharp at any display scaling and on high-resolution screens.
- To make Paperwing's text and buttons bigger too, use your computer's display
  scaling (Windows: **Settings ▸ System ▸ Display ▸ Scale**; Mac: **System
  Settings ▸ Displays**). Paperwing follows it.
- The [dark look](page:viewing/appearance) may be easier on your eyes. The
  pages keep their own colours.

## Listen instead of reading

[Read aloud](page:viewing/read-aloud) reads the page, the rest of the document
or just the selected text, highlighting each word in a colour you choose, at a
speed from half to twice as fast. It uses your computer's own voices.

## Less motion

When your computer is set to reduce motion, Paperwing tones down its
animations, such as the tour's and the About box's moving colours.

- Windows: **Settings ▸ Accessibility ▸ Visual effects ▸ Animation effects**
  (off).
- Mac: **System Settings ▸ Accessibility ▸ Display ▸ Reduce motion**.

## Small windows

Paperwing works in a window as small as 360 × 280 pixels, such as half or a
quarter of the screen. Nothing is taken away: labels fold into icons (their
names stay, as tooltips and for screen readers), the tools panel narrows and
then floats over the page, and anything that doesn't fit scrolls.

## Limits

- A screen reader can't read the document's text from the page view yet (see
  above).
- Paperwing has no high-contrast theme of its own.
- Drawing comments and shapes needs a mouse, a pen or a finger.
