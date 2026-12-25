# Installing Paperwing

Download Paperwing from **[paperwingapp.com](https://paperwingapp.com/#download)**, which picks the
right file for your computer, or from the
**[latest release](https://github.com/rohanvijaykumar/paperwing/releases/latest)** on GitHub.

- [Windows](#windows)
- [macOS](#macos)
- [Linux](#linux)
- [Updating](#updating)
- [Uninstalling](#uninstalling)

---

## Windows

Windows 10 or 11, 64-bit. There are two versions with the same features: an installer, and a
portable version that runs without installing.

### Installer (recommended)

1. Download `Paperwing-Setup-<version>-x64.exe` and run it.
2. If **Windows protected your PC** appears, click **More info ▸ Run anyway**. (Paperwing isn't
   code-signed yet; the warning appears for any unsigned app.)
3. Choose where to install and finish the setup.

The installer adds Start-menu and desktop shortcuts and offers Paperwing as an app for opening PDFs.

To make it your default PDF app, choose **Menu ▸ Preferences…** in Paperwing and click **Make default**.
Windows Settings opens: choose Paperwing for `.pdf` there. On Windows 10 it's under **Set defaults by app ▸
Paperwing ▸ Manage**. Or right-click any PDF ▸ **Open with ▸ Choose another app** ▸ **Paperwing**, then
**Always** (Windows 11) or **Always use this app to open .pdf files** and **OK** (Windows 10).

### Portable (.zip)

`Paperwing-Portable-<version>-win-x64.zip` runs without installing anything — handy on a USB stick or
a computer where you can't install software.

1. Unzip it anywhere (right-click ▸ **Extract All…**).
2. Run `Paperwing.exe` inside the folder.

Settings, recent files and downloaded engines are kept in a **Paperwing Data** folder inside it, so
the whole folder can move between computers. (If the folder isn't writable, for example under
`C:\Program Files`, Paperwing uses your user profile instead.)

Windows doesn't list it for opening PDFs until you click **Make default** in its Preferences.

### First Office conversion

To keep the download small, the LibreOffice engine used by **Word / Excel / PowerPoint → PDF** isn't
included. The first time you use one of those tools, Paperwing downloads it (about 75 MB) and keeps
it for next time, so you need an internet connection once. Everything else works offline from the
start.

---

## macOS

macOS 12 Monterey or later.

| Your Mac                        | Download                            |
| ------------------------------- | ----------------------------------- |
| Apple Silicon (M1, M2, M3, M4…) | `Paperwing-<version>-mac-arm64.dmg` |
| Intel                           | `Paperwing-<version>-mac-x64.dmg`   |

Not sure? Apple menu ▸ **About This Mac** — "Chip: Apple…" means Apple Silicon.

1. Open the `.dmg` and drag **Paperwing** into **Applications**.
2. The first time, **right-click (or Control-click) Paperwing in Applications and choose Open**, then
   click **Open** in the dialog. You only need to do this once.

If macOS says the app **"is damaged and can't be opened"**, that is Gatekeeper's message for
downloaded apps that aren't notarised by Apple. Run this once in Terminal and open it again:

```bash
xattr -cr /Applications/Paperwing.app
```

To open PDFs with Paperwing by default: select any PDF in Finder ▸ **File ▸ Get Info** ▸
**Open with: Paperwing** ▸ **Change All…**

---

## Linux

64-bit Intel/AMD (x86_64) or ARM (arm64). Three versions with the same features:

| Your system                               | Download                               |
| ----------------------------------------- | -------------------------------------- |
| Ubuntu, Debian, Linux Mint, Pop!\_OS…     | `Paperwing-<version>-linux-amd64.deb`  |
| Fedora, RHEL, AlmaLinux, Rocky, openSUSE… | `Paperwing-<version>-linux-x86_64.rpm` |
| Any other distribution, or no installing  | `Paperwing-linux-x86_64.AppImage`      |

(On ARM: `…-linux-arm64.deb`, `…-linux-aarch64.rpm` or `Paperwing-linux-arm64.AppImage`.)

### .deb or .rpm (recommended)

Open the file with your software app, or in a terminal:

```bash
sudo apt install ./Paperwing-<version>-linux-amd64.deb      # Ubuntu, Debian, Mint…
sudo dnf install ./Paperwing-<version>-linux-x86_64.rpm     # Fedora, RHEL
sudo zypper install ./Paperwing-<version>-linux-x86_64.rpm  # openSUSE
```

Paperwing appears with your other apps and is offered for opening PDFs. These versions use
Chromium's sandbox, a wall between the PDFs you open and the rest of your computer. They also
bring, unless you opt out, what scanning (SANE) and read aloud (speech-dispatcher and the system's
voices) need.

### AppImage

1. Download `Paperwing-linux-x86_64.AppImage`.
2. Make it runnable: right-click ▸ **Properties** ▸ **Allow executing file as program**, or
   `chmod +x Paperwing-linux-x86_64.AppImage`.
3. Double-click it.

To open PDFs with it by default, and to have it in your apps menu, choose **Menu ▸ Preferences…** and click
**Make default**.

It needs nothing installed (not even libfuse2). Keep it in a folder you can write to, such as
`~/Applications`, so it can update itself. Some systems (Ubuntu 24.04 and later) don't let an
AppImage use Chromium's sandbox; Paperwing then runs without it and says so once. The `.deb` and
`.rpm` use it.

### Scanning and read aloud

- **Scanning** works with scanners SANE supports, and with network scanners that need no driver
  (AirScan, eSCL). If yours isn't listed, install your distribution's `sane-utils` (Debian,
  Ubuntu) or `sane-backends` (Fedora, openSUSE), and the driver from the scanner's maker if SANE
  needs one.
- **Read aloud** uses the system's voices through speech-dispatcher. If it offers no voices,
  install `speech-dispatcher` and a voice such as `espeak-ng`.

### If Paperwing doesn't start

On Wayland, Paperwing runs as a Wayland app when your session says it's Wayland (as GNOME, KDE
and most desktops do). On a setup without XWayland that doesn't say so, start it with
`paperwing --ozone-platform=wayland` (the AppImage:
`./Paperwing-linux-x86_64.AppImage --ozone-platform=wayland`).

---

## Updating

Paperwing checks this project's GitHub Releases every time it starts and every two hours while it's
open. You can turn this off in **Menu ▸ Preferences**, and check any time from
**Help ▸ Check for updates**.

- **Windows installer (1.1 and later):** Paperwing tells you a new version is available (a notice,
  and a dot on **Help**). From 1.2.1 nothing downloads until you choose **Update**; 1.1 and 1.2.0
  download it in the background first. When it's ready, Paperwing offers **Restart now** or
  **Later**; if you choose Later, it installs the next time you quit. Your settings, recent files
  and pinned tools are kept.
- **Windows portable and macOS:** Paperwing shows a notice that stays until you choose **Download**
  or **Later** (Later holds it back for a day), and a dot on the **Help** button until you've updated (**Help ▸ Download
  Paperwing …**). Download fetches the file for your computer: the DMG for your Mac's chip, or the
  portable zip. Install it over the old one (macOS), or unzip it and copy your **Paperwing Data**
  folder into it (portable).
- **Linux AppImage:** as on Windows: **Update**, then **Restart now** or **Later**. (An AppImage
  in a folder you can't write to downloads the new one instead.)
- **Linux .deb and .rpm:** Paperwing shows a notice; **Download** fetches the new package, which
  you open with your software app or install as above.
- **Coming from 1.0.x:** install 1.1 once by hand; updates are automatic from then on.

## Uninstalling

- **Windows installer:** Settings ▸ Apps ▸ Installed apps ▸ Paperwing ▸ Uninstall.
- **Windows portable:** delete the folder.
- **macOS:** drag Paperwing from Applications to the Bin. Settings live in
  `~/Library/Application Support/Paperwing` if you want to remove them too.
- **Linux:** `sudo apt remove paperwing`, `sudo dnf remove paperwing` or
  `sudo zypper remove paperwing`, or delete the AppImage. Settings live in `~/.config/Paperwing`.
