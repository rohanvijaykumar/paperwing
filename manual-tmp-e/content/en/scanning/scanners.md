---
title: "Connecting scanners"
summary: "Which scanners Paperwing works with on Windows, macOS and Linux, how network scanners are found or added by address, and what to do when a scanner isn't listed."
keywords: [scanner not found, scanner not listed, connect scanner, network scanner, wireless scanner, Wi-Fi scanner, scanner IP address, driver, TWAIN, WIA, SANE, Image Capture, AirScan, eSCL, Mopria, driverless, scanner app, watch folder, import scans]
---

Paperwing doesn't need a driver of its own. It uses the ways your computer
already talks to scanners, and it can talk to most network scanners directly,
with no driver at all. Open [Scanner](tool:scanner) and your scanner is
usually already in the **Scanner** list.

## How Paperwing reaches scanners

| Computer | Scanners that work |
|---|---|
| Windows | Scanners that work in the Windows Scan app ([WIA](glossary:wia)) or have a [TWAIN](glossary:twain) driver, 64-bit or 32-bit. |
| macOS | Scanners that work in the Mac's Image Capture app. |
| Linux | Scanners that work with [SANE](glossary:sane), the scanning system most Linux scanning apps use. |
| All three | Network scanners that need no driver ([eSCL](glossary:escl), also sold as AirScan and Mopria Scan). |

::: windows
Many office scanners only have a 32-bit TWAIN driver. Paperwing works with
those too, as well as with 64-bit TWAIN drivers and with WIA, and puts all
the scanners it finds in one list. A scanner that has both a WIA and a TWAIN
driver is listed once.
:::

::: mac
Paperwing uses Image Capture, so any scanner that shows up there works. For
a network scanner, macOS asks whether Paperwing may find devices on your
local network: allow it. If you said no, open **System Settings ▸ Privacy &
Security ▸ Local Network**, turn Paperwing on, then click **Refresh** in the
scan window.
:::

::: linux
Paperwing scans through SANE's `scanimage` program, which comes in the
`sane-utils` package on most distributions (install it with your package
manager if scanning doesn't work). A scanner that works in Document Scanner,
Skanlite or simple-scan works in Paperwing. Network scanners are reached
directly, so they don't need SANE.
:::

When the same scanner can be reached in more than one way, Paperwing picks
the most reliable one. To choose another, click **Options…** under **Scanner**
and change **Driver**. Choices are **TWAIN**, **WIA**, **WIA 1.0**,
**TWAIN (32-bit)**, **Network (eSCL)**, **Image Capture** and **SANE**,
depending on your computer and scanner.

## Network scanners

Most scanners and all-in-one printers made in recent years can scan over the
network without a driver. Paperwing finds them by itself when they're on and
on the same network as your computer, and lists them with "(network)" after
the name.

### Add a scanner by its address

If a network scanner isn't found (some networks block the way scanners
announce themselves), add it by hand:

1. Find the scanner's IP address. It's usually on the scanner's screen,
   under network or Wi-Fi settings, or on a network page it prints.
2. In the scan window, click **Add by IP address…**.
3. Type the address, such as 192.168.1.40, or the scanner's network name,
   such as scanner.local. Add a port after a colon if you know it.
4. Click **Add**.

Paperwing checks that a scanner answers at that address, then adds it to the
list and selects it. It remembers the address, so the scanner is listed every
time.

A slow network scanner can take a while to send a page. If scans stop with a
message that the scanner isn't responding, raise **Wait for a slow network
scanner (seconds)** under **Options…**.

## Import from a scanner app {#import-from-a-scanner-app}

Some scanners only work with their own app and can't be reached any other
way. Paperwing can still collect their pages: you scan with the scanner's
app, and Paperwing picks up each file the app saves.

1. Open [Scanner](tool:scanner).
2. In **Scanner**, choose **Import from a scanner app…**, the last item.
3. Click **Choose…** and select the folder the scanner app saves its scans
   to.
4. Scan with the scanner's app as usual. Each new scan shows under **Pages**
   as soon as it's saved. Files that were in the folder before are left
   alone.
5. Check the pages as you would after any scan, then click
   **Scan is complete**.

Paperwing picks up PDFs and pictures (PNG, JPEG, TIFF and BMP). PDFs are
added page by page as they are; pictures are cleaned up with your
[clean-up settings](page:scanning/clean-up). Imported pages can't be
rescanned from Paperwing: scan them again in the app.

## When a scanner isn't listed

Work down this list:

1. Check that the scanner is on and finished starting up, and connected by
   USB or to the same network as your computer.
2. Click {{icon refresh}} **Refresh** beside **Scanner**.
3. For a network scanner, use **Add by IP address…**.
4. Check that the scanner works in your computer's own scanning app: the
   Windows Scan app or the scanner's TWAIN software on Windows, Image Capture
   on a Mac, or a SANE app on Linux. If it doesn't work there, install the
   scanner maker's driver first.
5. If the scanner only works with its own app, use
   [Import from a scanner app](#import-from-a-scanner-app).

When no scanner is found, the scan window says **No scanners found.** with
these same hints for your computer.

## Messages while scanning

| Message says | What to do |
|---|---|
| The scanner wasn't found | Check it's on and connected, then click **Refresh**. |
| The scanner isn't responding | Check it's on and connected, or on the same network, then try again. |
| The scanner is busy | Another app may be using it. Wait for it to finish, then scan again. |
| The paper is jammed | Clear the jam, then scan again. |
| The document feeder is empty | Put the pages in the feeder, then try again. |
| Two sheets went through together | Put them back in the feeder and scan again. |
| The scanner's cover is open | Close it, then scan again. |
| The scanner can't scan with these settings | Try another **Colour mode**, **Resolution** or **Paper size**. |
| Paperwing's scanner helper was blocked | Your organization's security settings stopped the small program Paperwing uses to talk to scanners. Ask your IT department to allow it, or use [Import from a scanner app](#import-from-a-scanner-app). |

If scans fail on Windows with a scanner that has a TWAIN driver, try another
**Driver**, or set **Transfer method** to **Memory**, under **Options…**.

## Related pages

- [](tool:scanner): the scan window in full.
- [Cleaning up scans](page:scanning/clean-up): straighten, whiten and tidy pages as they arrive.
- [Scanning and OCR](page:scanning/index): everything in this chapter.
