---
title: "Install on macOS"
summary: "Download the right Paperwing for your Mac, open it the first time past macOS's warning, and make it your PDF app."
keywords: [install, mac, macos, dmg, apple silicon, intel, m1, m2, m3, m4, gatekeeper, is damaged and can't be opened, unidentified developer, open anyway, xattr, default pdf app, applications]
---

Paperwing runs on macOS 12 Monterey or later, on Macs with Apple silicon and
on Intel Macs. Each kind of Mac has its own download:

| Your Mac | Download |
| --- | --- |
| Apple silicon (M1, M2, M3, M4 and later) | `Paperwing-<version>-mac-arm64.dmg` |
| Intel | `Paperwing-<version>-mac-x64.dmg` |

Not sure which you have? Open the Apple menu and choose **About This Mac**.
If it says "Chip: Apple…", your Mac has Apple silicon. If it says "Processor:
Intel…", it's an Intel Mac.

Download from [paperwingapp.com](https://paperwingapp.com/#download), which
picks the right file for your Mac, or from the
[latest release on GitHub](https://github.com/rohanvijaykumar/paperwing/releases/latest).
These are the only two places Paperwing is published.

## Install Paperwing

1. Open the `.dmg` file you downloaded.
2. Drag **Paperwing** onto **Applications**.
3. Open your **Applications** folder.
4. The first time only: right-click (or Control-click) **Paperwing** and choose
   **Open**.
5. Click **Open** in the message that appears.

From then on, open Paperwing as you open any app: from Launchpad, the Dock or
Spotlight. To keep it in the Dock, right-click its icon while it's open and
choose **Options ▸ Keep in Dock**.

## Why macOS warns you the first time

Paperwing isn't signed and notarised by Apple yet. Apple's
[Gatekeeper](glossary:gatekeeper) warns about every downloaded app that isn't,
and opening it with right-click ▸ **Open** tells macOS you trust it. You only
need to do this once.

::: mac If there's no Open button
On newer versions of macOS the message may only offer **Done** or **Move to
Bin**. Click **Done**, then open **System Settings ▸ Privacy & Security**,
scroll down to the message about Paperwing and click **Open Anyway**.
:::

### "Paperwing is damaged and can't be opened"

That's the message Gatekeeper shows for some downloaded apps that aren't
notarised. The app isn't damaged. To open it:

1. Open **Terminal** (in **Applications ▸ Utilities**).
2. Type this line and press {{kbd Enter}}:

   ```bash
   xattr -cr /Applications/Paperwing.app
   ```

3. Open Paperwing again.

This removes the "downloaded from the internet" mark from Paperwing, and
nothing else.

## Make Paperwing your default PDF app

1. Select any PDF in Finder.
2. Choose **File ▸ Get Info**.
3. Under **Open with**, choose **Paperwing**.
4. Click **Change All…**, then **Continue**.

Your recent files also appear when you right-click Paperwing in the Dock.

## The menu bar

On a Mac, Paperwing also has the usual menu bar at the top of the screen, with
**File**, **Edit**, **View**, **Window** and **Help** menus. They hold the same
commands as Paperwing's own **Menu** and **Help** buttons, with their keyboard
shortcuts.

## The first Office conversion

The engine that converts Word, Excel and PowerPoint files to PDF isn't
included, to keep the download small. The first time you use one of
[those tools](tool:word-to-pdf), Paperwing downloads it once (about 75 MB), so
you need an internet connection that one time. Everything else works offline
from the start.

## Scanning, signing and read aloud

- **Scanning** works with any scanner that Image Capture can use, and with
  network scanners that need no driver. See [Scanners](page:scanning/scanners).
- **Signing with a certificate** uses the Digital IDs in your Keychain,
  including those on smart cards and USB tokens. See
  [Digital IDs](page:signing/digital-ids).
- **Read aloud** uses the Mac's own voices. You can add voices in **System
  Settings ▸ Accessibility ▸ Spoken Content**. See
  [Read aloud](page:viewing/read-aloud).

## Next steps

- [Take the window tour](page:getting-started/window-tour).
- [Updates](page:getting-started/updates): how to update Paperwing and how to
  remove it.
- For IT departments: [the installer package for MDMs](page:admin/silent-install).
