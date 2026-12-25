---
title: Install on Windows
summary: Download Paperwing for Windows, install it or run it without installing, get past the first-run warning, and make it your PDF app.
keywords:
  [
    install,
    setup,
    download,
    windows 10,
    windows 11,
    exe,
    installer,
    smartscreen,
    windows protected your pc,
    run anyway,
    default pdf app,
    open pdfs with paperwing,
    portable,
    zip,
  ]
---

Paperwing runs on Windows 10 and Windows 11, 64-bit. There are two versions
with exactly the same features:

| Version                 | File                                       | Use it when                                                                                                       |
| ----------------------- | ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| Installer (recommended) | `Paperwing-Setup-<version>-x64.exe`        | You want Paperwing in the Start menu, opening your PDFs and updating itself.                                      |
| Portable                | `Paperwing-Portable-<version>-win-x64.zip` | You can't install software, or want Paperwing on a USB stick. See [Portable mode](page:getting-started/portable). |

Download either from [paperwingapp.com](https://paperwingapp.com/#download),
which picks the right file for your computer, or from the
[latest release on GitHub](https://github.com/rohanvijaykumar/paperwing/releases/latest).
These are the only two places Paperwing is published.

## Install Paperwing

1. Download `Paperwing-Setup-<version>-x64.exe` and run it.
2. If **Windows protected your PC** appears, click **More info**, then
   **Run anyway**. (See [the warning](#the-windows-protected-your-pc-warning)
   below.)
3. Choose whether to install Paperwing for you only or for everyone who uses
   the computer, and where to put it.
4. Finish the setup, and start Paperwing. The first time, a welcome message
   offers **Take the tour**, a few cards about the main features.

The installer adds Paperwing to the Start menu and the desktop, and offers it
as an app for opening PDFs.

{{shot home | Paperwing the first time it starts: Home, where your recent files will appear.}}

## The "Windows protected your PC" warning

Paperwing isn't code-signed yet. [Code signing](glossary:code-signing) costs
money every year, and Windows shows this warning for any app that doesn't have
it, the first time you run it. It doesn't mean anything is wrong with the file.

To go on:

1. Click **More info** under the message.
2. Check that the app is `Paperwing-Setup-<version>-x64.exe`.
3. Click **Run anyway**.

You only see this once for each file you download.

::: tip Only from the two official places
Download Paperwing only from paperwingapp.com or the project's GitHub
releases. A copy from anywhere else could have been changed.
:::

## Make Paperwing your default PDF app

So that PDFs open in Paperwing when you double-click them:

1. In Paperwing, choose **Menu ▸ Preferences…**. Next to **Default PDF app**,
   click **Make default**. Windows Settings opens.
2. Choose Paperwing there:
   - **Windows 11:** click the app shown next to `.pdf`, choose **Paperwing**, then click **Set default**.
   - **Windows 10:** click **Set defaults by app**, then **Paperwing**, then **Manage**. Click the app next to `.pdf` and choose **Paperwing**.

You can also do it from any PDF in File Explorer. Right-click it and choose **Open with ▸ Choose another app**, then:

- **Windows 11:** choose **Paperwing** and click **Always**.
- **Windows 10:** choose **Paperwing** (it may be under **More apps**), select **Always use this app to open .pdf files** and click **OK**.

The [portable version](page:getting-started/portable) isn't in these lists until you click **Make default** in it once.

While Paperwing is your default PDF app, File Explorer shows the first page of
each PDF as its thumbnail, filled-in form fields included. Your recent files
also appear when you right-click Paperwing on the taskbar.

## The first Office conversion

To keep the download small, the engine that converts Word, Excel and
PowerPoint files to PDF isn't included. The first time you use one of
[those tools](tool:word-to-pdf), Paperwing downloads it once (about 75 MB) and
keeps it, so you need an internet connection that one time. Paperwing shows
the download's progress. Everything else works offline from the start.

## Scanning and read aloud

Nothing else needs installing:

- **Scanning** works with scanners that have a WIA or TWAIN driver (64-bit or
  32-bit), and with network scanners that need no driver. See
  [Scanners](page:scanning/scanners).
- **Read aloud** uses the voices that come with Windows. You can add more
  voices in Windows **Settings** under **Time & language ▸ Speech**. See
  [Read aloud](page:viewing/read-aloud).

## Next steps

- [Take the window tour](page:getting-started/window-tour).
- [Updates](page:getting-started/updates): how Paperwing updates itself, and
  how to uninstall it.
- For IT departments: [installing silently for all users](page:admin/silent-install).
