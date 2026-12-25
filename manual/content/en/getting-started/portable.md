---
title: Portable mode (Windows)
summary: Run Paperwing on Windows without installing it, keep its settings beside it, and carry it between computers on a USB stick.
keywords: [portable, zip, usb stick, no install, without installing, paperwing data, move settings, carry, work computer, no admin rights]
---

The portable version of Paperwing runs without installing anything. It's
handy on a USB stick, or on a computer where you aren't allowed to install
software. It has every feature the installed version has.

## Set it up

1. Download `Paperwing-Portable-<version>-win-x64.zip` from
   [paperwingapp.com](https://paperwingapp.com/#download) or the
   [latest release on GitHub](https://github.com/rohanvijaykumar/paperwing/releases/latest).
2. Right-click the zip and choose **Extract All…**, then pick where to put the
   folder: your Documents, the desktop or a USB stick.
3. Open the folder and run `Paperwing.exe`.
4. If **Windows protected your PC** appears, click **More info**, then **Run anyway**. ([Why this appears](page:getting-started/install-windows#the-windows-protected-your-pc-warning).)

To start it more easily, right-click `Paperwing.exe` and choose **Pin to Start**, or make a shortcut to it on your desktop.

## The Paperwing Data folder

The first time it runs, Paperwing makes a folder called **Paperwing Data**
beside `Paperwing.exe`. Everything Paperwing remembers is kept there:

- your settings and pinned tools
- your recent and starred files
- your saved signatures, stamps and batch actions
- engines it downloaded, such as the Office conversion engine
- copies of unsaved documents, kept in case Paperwing closes unexpectedly

Paperwing keeps these in **Paperwing Data** instead of your user profile, so
your settings go wherever the folder goes.

## Move it to another computer

Copy the whole folder, with `Paperwing.exe` and **Paperwing Data** in it, to the
other computer or a USB stick, and run `Paperwing.exe` there. Your settings
come with it.

::: note Recent files on another computer
Recent files are remembered by where they were. On another computer, a file
that isn't in the same place shows as no longer available; Paperwing offers to
remove it from the list.
:::

## When the folder can't be written to

If Paperwing can't make **Paperwing Data** beside itself, for example when
the folder is under `C:\Program Files` or on a read-only drive, it keeps its
settings in your user profile instead, as the installed version does. It still
works, but the settings stay on that computer.

If you make a **Paperwing Data** folder yourself beside `Paperwing.exe`,
Paperwing always uses it.

## Make it your default PDF app

The portable version isn't in Windows' lists of apps, because nothing was
installed. To add it:

1. Choose **Menu ▸ Preferences…**. Next to **Default PDF app**, click **Make default**.
2. Windows Settings opens. [Choose Paperwing there](page:getting-started/install-windows#make-paperwing-your-default-pdf-app).

This adds Paperwing to **Open with** and **Default apps** for your user
account on this computer. If you move the folder, click **Make default** again.

## Updating the portable version

The portable version doesn't update itself. When there's a new version,
Paperwing tells you and offers **Download**:

1. Choose **Download**. Paperwing downloads the new portable zip.
2. Extract it to a new folder.
3. Copy your **Paperwing Data** folder from the old folder into the new one.
4. Run the new `Paperwing.exe`. Once you're happy, delete the old folder.

[Updates](page:getting-started/updates) has the details.

## Removing it

Close Paperwing and delete the folder. That removes Paperwing and all of its
settings. If you had made it your default PDF app, choose another one in
Windows Settings; its name may stay in **Open with**, where it does nothing.
