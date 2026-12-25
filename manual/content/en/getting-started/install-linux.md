---
title: Install on Linux
summary: Choose the Linux version for your distribution, install it, and set up scanning and read aloud.
keywords: [install, linux, ubuntu, debian, mint, fedora, rhel, opensuse, deb, rpm, appimage, apt, dnf, zypper, arm64, aarch64, wayland, sandbox, sane, speech-dispatcher, espeak]
---

Paperwing runs on 64-bit Linux, on Intel and AMD computers (x86_64) and on
ARM computers (arm64). There are three versions with the same features:

| Your system | Download |
| --- | --- |
| Ubuntu, Debian, Linux Mint, Pop!\_OS and others based on them | `Paperwing-<version>-linux-amd64.deb` |
| Fedora, RHEL, AlmaLinux, Rocky Linux, openSUSE | `Paperwing-<version>-linux-x86_64.rpm` |
| Any other distribution, or if you'd rather not install | `Paperwing-linux-x86_64.AppImage` |

On an ARM computer, download `…-linux-arm64.deb`, `…-linux-aarch64.rpm` or
`Paperwing-linux-arm64.AppImage` instead.

Download from [paperwingapp.com](https://paperwingapp.com/#download) or from
the [latest release on GitHub](https://github.com/rohanvijaykumar/paperwing/releases/latest).
These are the only two places Paperwing is published.

## Install the .deb or .rpm (recommended)

Open the file you downloaded with your software app (such as Software or
Discover) and choose to install it. Or install it in a terminal, from the
folder you downloaded it to:

```bash
sudo apt install ./Paperwing-<version>-linux-amd64.deb      # Ubuntu, Debian, Mint…
sudo dnf install ./Paperwing-<version>-linux-x86_64.rpm     # Fedora, RHEL
sudo zypper install ./Paperwing-<version>-linux-x86_64.rpm  # openSUSE
```

Paperwing then appears with your other apps, and is offered for opening
PDFs. Unless you opt out, the package also installs what scanning and read
aloud need (see [below](#scanning-and-read-aloud)).

These versions use Chromium's [sandbox](glossary:sandbox), a wall between the
PDFs you open and the rest of your computer.

## Run the AppImage

An AppImage is a single file that runs without installing anything (it doesn't
even need libfuse2).

1. Download `Paperwing-linux-x86_64.AppImage`.
2. Make it runnable: right-click it, choose **Properties**, and turn on
   **Allow executing file as program**. Or, in a terminal:

   ```bash
   chmod +x Paperwing-linux-x86_64.AppImage
   ```

3. Double-click it.

Keep the AppImage in a folder you can write to, such as `~/Applications`, so it
can update itself. In a folder you can't write to, Paperwing downloads each new
version for you instead.

::: note The sandbox and AppImages
Some systems, such as Ubuntu 24.04 and later, don't let an AppImage use
Chromium's sandbox. Paperwing then runs without it, and says so once. If you'd
like the sandbox, use the `.deb` or `.rpm` instead.
:::

## Make Paperwing your default PDF app

In Paperwing, choose **Menu ▸ Preferences…**. Next to **Default PDF app**,
click **Make default**. With the AppImage, this also adds Paperwing to your
apps menu and to **Open With**. If you move the AppImage, click it again.

Most desktops also let you choose in their settings, under **Default applications**. Or right-click a PDF in your file manager, choose **Open With…** (or **Properties ▸ Open With**), pick **Paperwing** and set it as the
default.

## Scanning and read aloud

- Scanning works with any scanner SANE supports, and with network scanners
  that need no driver (AirScan, eSCL). The `.deb` and `.rpm` bring what's
  needed. If your scanner isn't listed, install your distribution's
  `sane-utils` (Debian, Ubuntu) or `sane-backends` (Fedora, openSUSE), and the
  driver from the scanner's maker if SANE needs one. See
  [Scanners](page:scanning/scanners).
- Read aloud uses the system's voices through speech-dispatcher. If it
  offers no voices, install `speech-dispatcher` and a voice such as
  `espeak-ng`. See [Read aloud](page:viewing/read-aloud).
- Signing with a certificate uses a Digital ID file (`.pfx` or `.p12`). See
  [Digital IDs](page:signing/digital-ids).

## The first Office conversion

The engine that converts Word, Excel and PowerPoint files to PDF isn't
included, to keep the download small. The first time you use one of
[those tools](tool:word-to-pdf), Paperwing downloads it once (about 75 MB), so
you need an internet connection that one time. Everything else works offline
from the start.

## If Paperwing doesn't start

On [Wayland](glossary:wayland), Paperwing runs as a Wayland app when your
session says it's Wayland, as GNOME, KDE and most desktops do. On a setup
without XWayland that doesn't say so, start Paperwing from a terminal with:

```bash
paperwing --ozone-platform=wayland
```

For the AppImage:

```bash
./Paperwing-linux-x86_64.AppImage --ozone-platform=wayland
```

More fixes are in [Troubleshooting](page:help/troubleshooting).

## Next steps

- [Take the window tour](page:getting-started/window-tour).
- [Updates](page:getting-started/updates): how each version updates, and how to
  uninstall Paperwing.
