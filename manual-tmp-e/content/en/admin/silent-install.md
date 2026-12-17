---
title: "Installing silently"
summary: "Install, update and remove Paperwing on many computers with no windows and no questions, on Windows, macOS and Linux."
keywords: [silent install, unattended, quiet install, mass deployment, msi, exe switches, /S, allusers, per-machine, per-user, Intune Win32, intunewin, detection rule, Configuration Manager, SCCM, MECM, pkg, MDM, Jamf, apt, dnf, zypper, uninstall silently]
---

Paperwing can be installed on every computer in your organization without
anyone clicking through an installer: a [silent install](glossary:silent-install). Download the files from the
[releases page](https://github.com/rohanvijaykumar/paperwing/releases). The
examples below use version 2.0.0: put in the version you're deploying.

## Windows {#windows}

The Windows installer is `Paperwing-Setup-<version>-x64.exe`. It's for 64-bit
Windows 10 and 11.

::: note There's no .msi
Paperwing comes as an `.exe` installer only, not an `.msi` package. Every
management tool that can run a command can deploy it, including Intune and
Configuration Manager: use the switches below.
:::

### Install for all users

This installs Paperwing in `C:\Program Files\Paperwing` for everyone who uses
the computer, with no window and no questions:

```powershell
Paperwing-Setup-2.0.0-x64.exe /S /allusers
```

- `/S` runs the installer silently. (It's a capital S.)
- `/allusers` installs for every user of the computer.

Run it as an administrator, or as SYSTEM, the way Intune and Configuration
Manager do. The installer adds Start-menu and desktop shortcuts and offers
Paperwing as an app for opening PDFs. It doesn't make Paperwing the default
PDF app: Windows leaves that choice to each user, in Windows **Settings ▸ Apps ▸ Default apps**.

### Per-user or per-machine

A [per-machine install](glossary:per-machine-install) is for everyone who uses
the computer; a per-user install is for one person.

| How you run it              | Who gets Paperwing          | Where it goes                            | Needs an administrator |
| --------------------------- | --------------------------- | ---------------------------------------- | ---------------------- |
| `/S /allusers`              | Every user of the computer  | `C:\Program Files\Paperwing`             | Yes                    |
| `/S` (without `/allusers`)  | Only the user who runs it   | `%LOCALAPPDATA%\Programs\Paperwing`      | No                     |

Pick one and use the same switches every time, for updates too. Mixing them
leaves two copies of Paperwing on the computer.

::: tip Turn update checks off for per-machine installs
On a per-machine install, installing an update from inside Paperwing needs an
administrator, so people without admin rights would be asked for an
administrator's password. Turn update checks off with the
[`DisableUpdateChecks`](page:admin/policies#the-policies) policy
and deploy new versions yourself. See [Deploying updates](page:admin/updates).
:::

### Update

Run the newer version's installer the same way. It updates Paperwing in place,
and everyone's settings, recent files and pinned tools are kept.

::: warning Paperwing is closed during an install
If Paperwing is open while its installer runs, the installer closes it, and
changes that weren't saved are lost. Deploy updates when people aren't
working, or let them know first.
:::

### Uninstall silently

For an all-users install:

```powershell
& "C:\Program Files\Paperwing\Uninstall Paperwing.exe" /S /allusers
```

For a per-user install, run as that user:

```powershell
& "$env:LOCALAPPDATA\Programs\Paperwing\Uninstall Paperwing.exe" /S
```

Uninstalling leaves each user's settings in their profile
(`%APPDATA%\Paperwing`), so they're back if Paperwing is installed again.

### Intune {#intune}

Add Paperwing as a **Windows app (Win32)**:

1. Wrap `Paperwing-Setup-<version>-x64.exe` with the Microsoft Win32 Content
   Prep Tool (`IntuneWinAppUtil.exe`). It makes an `.intunewin` file.
2. In the Intune admin center, add a new app of the type **Windows app (Win32)** and upload the `.intunewin` file.
3. Under **Program**, set:
   - **Install command**: `Paperwing-Setup-2.0.0-x64.exe /S /allusers`
   - **Uninstall command**: `"C:\Program Files\Paperwing\Uninstall Paperwing.exe" /S /allusers`
   - **Install behavior**: **System**
4. Under **Detection rules**, choose **Manually configure detection rules** and
   add a **File** rule:
   - **Path**: `C:\Program Files\Paperwing`
   - **File or folder**: `Paperwing.exe`
   - **Detection method**: **File or folder exists**. To detect a version
     instead, choose **String (version)**, **Greater than or equal to**, and
     the version you're deploying (such as `2.0.0`).
5. Assign the app to your devices or groups.

A version detection rule is the better choice once you deploy updates: Intune
then sees an older Paperwing as "not installed" and installs the new one. See
[Deploying updates](page:admin/updates#intune).

### Configuration Manager and other tools

Any tool that can run a command as SYSTEM or an administrator works the same
way. In Configuration Manager, create an application with a script installer
deployment type:

- Install program: `Paperwing-Setup-2.0.0-x64.exe /S /allusers`
- Uninstall program: `"C:\Program Files\Paperwing\Uninstall Paperwing.exe" /S /allusers`
- Detection: the file `C:\Program Files\Paperwing\Paperwing.exe`, optionally
  with its version.
- Installation behaviour: install for the system, whether or not a user is
  logged on.

The same commands work in a startup script, a remote management tool or a
software catalogue that runs installers.

## macOS {#macos}

For a Mac, use the `.pkg` installer, not the `.dmg`:

| Mac                                   | File                                  |
| ------------------------------------- | ------------------------------------- |
| Apple silicon (M1, M2, M3, M4 and later) | `Paperwing-<version>-mac-arm64.pkg` |
| Intel                                 | `Paperwing-<version>-mac-x64.pkg`     |

The package installs `Paperwing.app` in `/Applications` for all users of the
Mac, and replaces the version already there. To install it from Terminal or a
script:

```bash
sudo installer -pkg Paperwing-2.0.0-mac-arm64.pkg -target /
```

[MDMs](glossary:mdm) (Jamf, Iru, Mosyle, Intune and others) install packages this way. The
package's identifier is `app.paperwing.desktop`, which is also the app's
bundle identifier and the policies' preference domain.

::: warning The .pkg isn't signed yet
Paperwing's package isn't signed with an Apple Developer ID yet. The system
installer, which MDM agents use, installs it anyway, but some MDM consoles
won't accept an unsigned package when you upload it. If yours doesn't, please
[let us know](https://github.com/rohanvijaykumar/paperwing/issues).
:::

To update, deploy the newer version's `.pkg` the same way. Settings are kept.

To uninstall:

```bash
sudo rm -rf /Applications/Paperwing.app
sudo pkgutil --forget app.paperwing.desktop
```

Each user's settings stay in `~/Library/Application Support/Paperwing`.

## Linux {#linux}

Install the package for the distribution with its package manager:

```bash
sudo apt install ./Paperwing-2.0.0-linux-amd64.deb      # Ubuntu, Debian, Mint…
sudo dnf install ./Paperwing-2.0.0-linux-x86_64.rpm     # Fedora, RHEL
sudo zypper install ./Paperwing-2.0.0-linux-x86_64.rpm  # openSUSE
```

On ARM computers the files end in `-linux-arm64.deb` and
`-linux-aarch64.rpm`. Add `-y` (apt, dnf) or `--non-interactive` (zypper) to
run without questions in a script, Ansible or another configuration tool. The
package manager installs what Paperwing needs with it.

To update, install the newer package the same way. To uninstall:

```bash
sudo apt remove paperwing       # or: sudo dnf remove paperwing
                                # or: sudo zypper remove paperwing
```

Each user's settings stay in `~/.config/Paperwing`.

There's also an AppImage, which runs without installing. It updates itself
unless update checks are turned off, so for managed computers the `.deb` or
`.rpm` is usually the better choice.

## Where installing isn't allowed

On Windows computers where people can't install software, the portable
version runs from a folder: unzip `Paperwing-Portable-<version>-win-x64.zip`
anywhere (a network share or a USB stick, for example) and run
`Paperwing.exe`. It reads the same [policies](page:admin/policies) as the
installed app. See [The portable version](page:getting-started/portable).

## Next steps

- [Policies](page:admin/policies): what you can turn off.
- [Setting policies](page:admin/set-policies): Group Policy, Intune, Mac MDMs
  and Linux.
- [Deploying updates](page:admin/updates): keeping every computer up to date.
