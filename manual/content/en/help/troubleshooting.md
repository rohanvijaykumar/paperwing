---
title: Troubleshooting
summary: Fixes for the problems people run into most, from Paperwing not starting to scanners, signing, updates and slow files.
keywords: [problem, not working, won't start, doesn't open, crash, error, fix, help, scanner not found, no digital id, timestamp error, update failed, slow, fonts look wrong, no voices, reset, start fresh, settings folder]
---

Something not working as expected? Find the problem below. If it isn't here,
or the fix doesn't help, [report it](page:help/report-problem): that's how
problems get fixed.

## Paperwing won't start or open

### Windows says "Windows protected your PC"

Paperwing isn't code-signed yet. Click **More info**, then **Run anyway**. See
[Install on Windows](page:getting-started/install-windows#the-windows-protected-your-pc-warning).

### macOS won't open Paperwing, or says it "is damaged"

The first time, right-click Paperwing in **Applications** and choose
**Open**. If macOS says Paperwing "is damaged and can't be opened", run
`xattr -cr /Applications/Paperwing.app` in Terminal and open it again. See
[Install on macOS](page:getting-started/install-mac#why-macos-warns-you-the-first-time).

### Nothing happens when you open the AppImage (Linux)

Make it runnable first: right-click it, choose **Properties**, and turn on
**Allow executing file as program**. Or run `chmod +x` on it in a terminal.

### Paperwing doesn't start on Wayland (Linux)

On a desktop without XWayland, start Paperwing with
`paperwing --ozone-platform=wayland` (or add `--ozone-platform=wayland` to the
AppImage's command). See
[Install on Linux](page:getting-started/install-linux#if-paperwing-doesnt-start).

### A message says Paperwing runs without Chromium's sandbox (Linux)

Some systems, such as Ubuntu 24.04 and later, don't let AppImages use the
[sandbox](glossary:sandbox). Paperwing still works. To have the sandbox,
install the `.deb` or `.rpm` instead.

## A document won't open

- It asks for a password: the PDF is protected. Type its password. If you
  don't know it, only the person who protected it can tell you.
- "Couldn't open …": the file may be damaged, or not really a PDF. Try
  [](tool:repair-pdf) on it. If it opens in other apps but not in Paperwing,
  click **Report** on the message.
- A recent file "is no longer available": it was moved, renamed or deleted,
  or it's on a drive that isn't connected. Open it from its new place, or
  choose **Remove** to take it off the list.

## Converting Office files

### The first conversion needs the internet

The engine that converts Word, Excel and PowerPoint files (about 75 MB) is
downloaded once, the first time you use it. Paperwing shows "Downloading the
Office conversion engine (one time)…" with its progress. Connect to the
internet and try again; afterwards it works offline.

### A conversion takes a very long time

Large or complicated files can take a while. If the tool's panel says "This
is taking longer than usual.", you can wait, or click **Stop** and try with a
smaller file.

### The PDF doesn't look exactly like the document

The converter uses the fonts installed on your computer. If the document uses
a font you don't have, a similar font is used instead, so lines and pages may
break differently. Installing the missing font, or making the PDF in the
program that made the document, gives an exact match. See
[Office files to PDF](page:tools/office-to-pdf).

## Text and fonts

### Text looks different from what you expected

When a PDF uses a font it doesn't include, Paperwing draws the text with a
font of the same size and spacing. Common fonts (Times, Helvetica, Courier,
Calibri, Cambria and others) have close matches; others may look different but
keep their place.

### Chinese, Japanese, Korean, Arabic or Hebrew text needs the internet once

If a document uses such text without including its font, Paperwing downloads
a font for it, once.

### Edited text uses another font

[](tool:edit-pdf-text) can only write with the fonts it has. When the
document's own font can't be used for new text, another font is chosen. Pick
the font you want in the tool's settings.

## Recognizing text (OCR)

### OCR in another language needs the internet once

English works offline. Each other language's data (a few MB) is downloaded
once, when you first choose it.

### Read aloud says a page has no text

The page is probably a scan: a picture of text. Click **Recognize text** on
the message, or use [](tool:ocr-pdf), then read it aloud.

## Scanners

If the scanner window says "No scanners found.":

1. Check the scanner is on, and connected by USB or on the same network as
   your computer.
2. For a network scanner that isn't found, click **Add by IP address…** and
   type the address shown on the scanner's screen or settings page.
3. Check the scanner works in your computer's own scanning app: Windows Scan
   or the scanner's TWAIN driver on Windows, Image Capture on a Mac, or a SANE
   app (such as Document Scanner or Skanlite) on Linux. If it doesn't work
   there, install the driver from the scanner's maker.
4. On Linux, install `sane-utils` (Debian, Ubuntu) or `sane-backends`
   (Fedora, openSUSE).

Some scanners only work with their own app. Scan with that app, then use
**Import from a scanner app** to bring in what it saved. On a work computer,
your organization's security settings may block Paperwing's scanner helper:
ask your IT department to allow it. See [Scanners](page:scanning/scanners).

## Signing and timestamps

### Your Digital ID isn't listed

Paperwing lists only the certificates that can sign documents. Select **Show all certificates** to see the others, and why they can't sign. A Digital ID on
a smart card or USB token only shows while the card or token is plugged in. On
Linux, signing uses a Digital ID file (`.pfx` or `.p12`). See
[Digital IDs](page:signing/digital-ids).

### The timestamp server gives an error

- "Couldn't reach the timestamp server": check your internet connection, or
  choose another server.
- "… asks for a login, or didn't accept the username or password": the server
  needs an account. Check the username and password.
- "… answered with an error", or "stamped something else": try another
  server.

See [](tool:timestamp-pdf).

### A signature stops being valid after you save

Changing and saving a signed document writes it anew, which ends its
signatures. Paperwing warns you first: choose **Save as a copy…** to keep the
signed original.

## Updates

### "Couldn't check for updates. Are you online?"

Paperwing couldn't reach GitHub. Check your connection, or a firewall or proxy
that may block it, and try **Help ▸ Check for updates…** later.

### "Couldn't download the update."

Try again from **Help ▸ Check for updates…**. Or download the new version from
[paperwingapp.com](https://paperwingapp.com/#download) and install it over the
old one; your settings are kept.

### Windows asks for an administrator's password to update

Paperwing was installed for everyone on the computer, so updating it needs an
administrator. Ask whoever looks after the computer, or reinstall Paperwing
just for yourself.

### "Updates are managed by your organization."

Your IT department installs new versions, so you can't update Paperwing
yourself.

See [Updates](page:getting-started/updates).

## Large files are slow

- Paperwing shows big documents a page at a time, so they open quickly, but
  tools have to read the whole file. A tool working on hundreds of pages can
  take a while: its button shows how far it has got.
- Scanned documents are big because every page is a picture.
  [](tool:compress-pdf) can make them much smaller.
- If you keep many documents open, close the ones you don't need. When
  Paperwing starts, it loads only the tab in front.
- If something is slower than it should be,
  [report it](page:help/report-problem), choose "It's slow", and say how big
  the file is.

## Other problems

### "Couldn't save …: another app is using it."

Another app has the file open, so Windows won't let it be replaced. Close the
file in that app (or wait for a sync app to finish) and save again, or click
**Save a copy…** in the message to save under another name. Your changes stay
open in Paperwing until then. See
[When the file can't be saved](page:getting-started/open-save#when-the-file-cant-be-saved).

### Pressing a letter picks a tool by accident

Single-key shortcuts such as {{key toolHand}} and {{key toolDraw}} pick
tools. Turn them off with **Single-key accelerators** in **Menu ▸ Preferences…**.

### A tool's options are set oddly

Tools remember their options. Click **Reset to defaults** at the bottom of
the tool's panel.

### No printer is listed

Set the printer up in your computer's settings first. You can still use
**Save as PDF…** in the print dialog. See [Printing](page:getting-started/print).

### No email opens from Share

Paperwing needs an email app on your computer. Use **Copy the file** instead,
and paste it into your email. See [Sharing](page:getting-started/share).

### Read aloud has no voices (Linux)

Install `speech-dispatcher` and a voice such as `espeak-ng`. See
[Read aloud](page:viewing/read-aloud).

### A form's totals or checks don't work

Turn on **Run form scripts** in **Menu ▸ Preferences…**.

## Where Paperwing keeps its settings

| System | Settings folder |
| --- | --- |
| Windows, installed | `%APPDATA%\Paperwing` |
| Windows, portable | **Paperwing Data**, beside `Paperwing.exe` |
| macOS | `~/Library/Application Support/Paperwing` |
| Linux | `~/.config/Paperwing` |

The folder holds your preferences, recent and starred files, pinned tools,
saved signatures, downloaded engines and copies of unsaved documents. Your
PDFs are never kept there.

## Start fresh

If Paperwing keeps misbehaving, you can start it as if it were new:

1. Save your documents and quit Paperwing.
2. Rename its settings folder (above), for example to `Paperwing old`.
3. Start Paperwing. It makes a new settings folder.

Your preferences, recent files, pinned tools and saved signatures start
empty, and downloaded engines download again when needed. If that didn't
help, quit Paperwing, delete the new folder, rename the old one back, and
[report the problem](page:help/report-problem).
