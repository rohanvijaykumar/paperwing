---
title: Updates and uninstalling
summary: How Paperwing finds and installs new versions on each system, how to check yourself or turn checks off, and how to remove Paperwing.
keywords: [update, upgrade, new version, check for updates, restart now, later, auto update, uninstall, remove, delete, settings folder, appdata, application support, .config, reset]
---

Paperwing looks for a new version a few seconds after it starts, and every two
hours while it's open. It asks the project's GitHub releases page whether
there's anything newer, and sends nothing else. Nothing downloads until you
choose to.

## When there's a new version

You see a notice in the corner of the window, such as "Paperwing 2.3.0 is
available", with two buttons:

- **Update** or **Download** gets the new version (which one depends on your
  system; see below).
- **Later** hides the notice for a day.

Until you've updated, a green dot shows on the **Help** button {{icon help}}, and
the **Help** menu starts with **Update to Paperwing …** or **Download Paperwing …**,
so you can update whenever suits you.

### Windows installer and Linux AppImage

These versions update themselves:

1. Choose **Update**. The new version downloads; the notice shows how far it
   has got.
2. When it's ready, the notice says "Paperwing … is ready to install". Choose
   **Restart now**, or **Later** to install it the next time you quit
   Paperwing.

If any document has unsaved changes, Paperwing asks about them before it
restarts. Your settings, recent files and pinned tools are kept.

An AppImage kept in a folder you can't write to can't replace itself: there,
**Update** downloads the new AppImage for you to put in place.

### macOS, the Windows portable version, and Linux .deb and .rpm

Choose **Download**. Your web browser downloads the right file for your
computer. Then:

- On macOS, open the new `.dmg` and drag **Paperwing** onto **Applications**,
  replacing the old one.
- For the Windows portable version, extract the new zip, and copy your
  **Paperwing Data** folder into the new folder. See
  [Portable mode](page:getting-started/portable#updating-the-portable-version).
- For the Linux .deb or .rpm package, open the new package with your software
  app, or install it in a terminal as you did the first time. See
  [Install on Linux](page:getting-started/install-linux).

## Check for updates yourself

Choose **Help ▸ Check for updates…**. Paperwing says "You're up to date" with
your version number, or shows the notice for the new version, even one you put
off with **Later**. If it can't reach GitHub, it says so: check that you're
online and try again.

## Turn update checks off

1. Choose **Menu ▸ Preferences…** {{key prefs}}.
2. Under **Startup**, turn off **Check for updates**.

Paperwing then never goes online to look for new versions. You can still
check any time with **Help ▸ Check for updates…**.

The same switch also lets **My reports** check what became of problems you
reported. With it off, [My reports](page:help/report-problem#my-reports) shows
only what you sent.

::: note Managed by your organization
Where an organization manages Paperwing, it may turn update checks off for
everyone. The **Check for updates** switch is then locked, and **Help ▸ Check for updates…** says "Updates are managed by your organization." Your IT
department installs new versions for you. Administrators: see
[Updates in an organization](page:admin/updates).
:::

::: windows Installed for everyone on the computer
If Paperwing was installed for all users (in `C:\Program Files\Paperwing`),
installing an update needs an administrator, so Windows asks for an
administrator's password.
:::

## After an update

The first time the new version starts, a notice says "Paperwing was updated
to …" with **What's new**, which lists what that version brought. After some
updates, a short tour of what's new opens by itself. You can see the tour again
any time with **Help ▸ What's new**.

## Uninstall Paperwing

| System | How |
| --- | --- |
| Windows, installed | Open Windows **Settings ▸ Apps ▸ Installed apps**, find **Paperwing**, choose **⋯ ▸ Uninstall**. |
| Windows, portable | Close Paperwing and delete its folder, **Paperwing Data** included. |
| macOS | Quit Paperwing and drag it from **Applications** to the Bin. |
| Linux, .deb | `sudo apt remove paperwing` |
| Linux, .rpm | `sudo dnf remove paperwing` (Fedora, RHEL) or `sudo zypper remove paperwing` (openSUSE) |
| Linux, AppImage | Delete the AppImage file. |

### Where your settings live

Uninstalling removes the app but leaves your settings, in case you install
Paperwing again. To remove them too, delete this folder after uninstalling:

| System | Settings folder |
| --- | --- |
| Windows, installed | `%APPDATA%\Paperwing` (type it into File Explorer's address bar) |
| Windows, portable | **Paperwing Data**, beside `Paperwing.exe` |
| macOS | `~/Library/Application Support/Paperwing` (in Finder, choose **Go ▸ Go to Folder…** and type it) |
| Linux | `~/.config/Paperwing` |

The folder holds your preferences, recent and starred files, pinned tools,
saved signatures, downloaded engines and copies of unsaved documents. Deleting
it never touches your PDFs.
