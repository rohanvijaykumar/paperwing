# Deploying Paperwing in an organization

Paperwing can be installed for every user of a computer without anyone clicking through an
installer, and an organization can lock settings so users can't change them. This works with any
management tool: Intune, Group Policy, Configuration Manager, Jamf, Iru, Mosyle, Ansible or a
script. Everything here applies to Paperwing 2.0 and later.

- [Installing silently](#installing-silently)
- [Policies](#policies)
- [Setting policies](#setting-policies): [Group Policy](#group-policy), [Intune](#intune),
  [any Windows tool](#any-windows-tool), [Jamf, Iru and other Mac MDMs](#jamf-iru-and-other-mac-mdms),
  [Linux](#linux)
- [Updates](#updates)

The templates are in [`desktop/policy/`](../desktop/policy/): `windows/Paperwing.admx` with
`windows/en-US/Paperwing.adml`, `macos/app.paperwing.desktop.mobileconfig` and
`linux/policies.json`.

## Installing silently

Download the files from the [releases page](https://github.com/rohanvijaykumar/paperwing/releases).

### Windows

`Paperwing-Setup-<version>-x64.exe` installs for all users of the computer (in
`C:\Program Files\Paperwing`) with no window and no questions:

```powershell
Paperwing-Setup-2.0.0-x64.exe /S /allusers
```

Run it as an administrator or as SYSTEM, as Intune and Configuration Manager do. (Without
`/allusers`, it installs for the current user only.) Running the installer of a newer version the
same way updates Paperwing in place; settings are kept.

To uninstall silently:

```powershell
& "C:\Program Files\Paperwing\Uninstall Paperwing.exe" /S /allusers
```

### macOS

`Paperwing-<version>-mac-arm64.pkg` (Apple silicon) or `…-mac-x64.pkg` (Intel) installs
`Paperwing.app` in `/Applications` for all users, replacing the version already there:

```bash
sudo installer -pkg Paperwing-2.0.0-mac-arm64.pkg -target /
```

MDMs run it this way. The package's identifier is `app.paperwing.desktop`. The `.pkg` isn't signed
with an Apple Developer ID yet: the system installer, which MDM agents use, installs it anyway, but
some MDM consoles won't accept an unsigned package when you upload it. If yours doesn't, please
[let us know](https://github.com/rohanvijaykumar/paperwing/issues).

To uninstall: `sudo rm -rf /Applications/Paperwing.app && sudo pkgutil --forget app.paperwing.desktop`

### Linux

```bash
sudo apt install ./Paperwing-2.0.0-linux-amd64.deb      # Ubuntu, Debian, Mint…
sudo dnf install ./Paperwing-2.0.0-linux-x86_64.rpm     # Fedora, RHEL
sudo zypper install ./Paperwing-2.0.0-linux-x86_64.rpm  # openSUSE
```

(`arm64` / `aarch64` for ARM computers.) Uninstall with `apt remove paperwing`,
`dnf remove paperwing` or `zypper remove paperwing`.

## Policies

A policy turns a feature off for everyone on the computer. Paperwing reads its policies when it
starts, so a change takes effect the next time Paperwing is opened.

| Policy                 | Type                                             | When it's on                                                                                                                                                                                                                                                                                                 |
| ---------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `DisableUpdateChecks`  | DWORD `1` (Windows), boolean `true` (Mac, Linux) | Paperwing never checks for new versions and never downloads or installs one. **Help ▸ Check for updates** says _Updates are managed by your organization_, and the **Check for updates** setting is locked off with the same note. See [Updates](#updates).                                                  |
| `DisableReportProblem` | DWORD `1` (Windows), boolean `true` (Mac, Linux) | **Report a problem**, **Suggest a feature** and **My reports** are gone from the Help menu, the command search and About, and error messages have no Report button. Paperwing doesn't offer to report a crash, doesn't send reports saved earlier and doesn't check on reports sent before. Nothing is sent. |

A policy that's off (`0` / `false`) or not set leaves the feature to the user. Anything else,
such as a value of the wrong type or a name Paperwing doesn't know, is ignored.

Where the policies live:

| System  | Location                                                                                                                                                                              |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows | Registry: `HKEY_LOCAL_MACHINE\SOFTWARE\Policies\Paperwing` (the computer) and `HKEY_CURRENT_USER\SOFTWARE\Policies\Paperwing` (a user). Where both set a policy, the computer's wins. |
| macOS   | Managed preferences for the domain `app.paperwing.desktop`, from a configuration profile (for the computer or for a user; the computer's wins).                                       |
| Linux   | `/etc/paperwing/policies.json`                                                                                                                                                        |

## Setting policies

### Group Policy

1. Copy `Paperwing.admx` to `C:\Windows\PolicyDefinitions` (or your domain's Central Store,
   `\\<domain>\SYSVOL\<domain>\Policies\PolicyDefinitions`) and `en-US\Paperwing.adml` to its
   `en-US` folder.
2. In the Group Policy editor, open **Computer Configuration ▸ Administrative Templates ▸
   Paperwing** (or the same under User Configuration) and enable the policies you want.

### Intune

**Installing:** wrap `Paperwing-Setup-<version>-x64.exe` with the Microsoft Win32 Content Prep
Tool (`IntuneWinAppUtil.exe`) and add it as a **Windows app (Win32)**:

- Install command: `Paperwing-Setup-2.0.0-x64.exe /S /allusers`
- Uninstall command: `"C:\Program Files\Paperwing\Uninstall Paperwing.exe" /S /allusers`
- Install behavior: **System**
- Detection rule: file `C:\Program Files\Paperwing\Paperwing.exe` exists (or, to detect a version,
  its version is greater than or equal to the one you deploy)

**Policies**, either way:

- **Import ADMX** (Devices ▸ Configuration ▸ **Import ADMX**): upload `Paperwing.admx` and
  `en-US\Paperwing.adml`. Then create a policy for **Windows 10 and later** from **Templates ▸
  Imported Administrative templates**, and enable the Paperwing policies under Computer
  Configuration (or User Configuration).
- **Custom profile (OMA-URI):** add these rows to a custom configuration profile:

  | OMA-URI                                                                                   | Data type | Value                                  |
  | ----------------------------------------------------------------------------------------- | --------- | -------------------------------------- |
  | `./Device/Vendor/MSFT/Policy/ConfigOperations/ADMXInstall/Paperwing/Policy/PaperwingAdmx` | String    | the whole contents of `Paperwing.admx` |
  | `./Device/Vendor/MSFT/Policy/Config/Paperwing~Policy~Paperwing/DisableUpdateChecks`       | String    | `<enabled/>`                           |
  | `./Device/Vendor/MSFT/Policy/Config/Paperwing~Policy~Paperwing/DisableReportProblem`      | String    | `<enabled/>`                           |

### Any Windows tool

The policies are plain registry values, so a script, Configuration Manager or any other tool can
set them:

```powershell
reg add "HKLM\SOFTWARE\Policies\Paperwing" /v DisableUpdateChecks /t REG_DWORD /d 1 /f
reg add "HKLM\SOFTWARE\Policies\Paperwing" /v DisableReportProblem /t REG_DWORD /d 1 /f
```

### Jamf, Iru and other Mac MDMs

Upload `app.paperwing.desktop.mobileconfig` as a custom configuration profile, or create a custom
settings payload for the preference domain `app.paperwing.desktop` with the keys you want:

```xml
<key>DisableUpdateChecks</key>
<true/>
<key>DisableReportProblem</key>
<true/>
```

The sample profile turns both off; delete a key to leave that feature to users. If you edit the
file, use your own `PayloadIdentifier` and `PayloadUUID` values. To check what a Mac received:

```bash
defaults read "/Library/Managed Preferences/app.paperwing.desktop"
```

### Linux

Write `/etc/paperwing/policies.json` (readable by everyone, writable only by root):

```json
{
  "DisableUpdateChecks": true,
  "DisableReportProblem": true
}
```

## Updates

When you deploy Paperwing yourself, turn update checks off (`DisableUpdateChecks`) and deploy each
new version the same way:

- **Intune:** add the new version as a Win32 app that supersedes the old one, or update the app's
  content and detection rule. The silent installer updates Paperwing in place.
- **Mac MDMs:** deploy the new version's `.pkg`; it replaces the app in `/Applications`.
- **Linux:** the new `.deb` or `.rpm` through your package management.

Per-machine installs on Windows should always have update checks off: there, installing an update
from inside Paperwing needs an administrator, so users without admin rights would be asked for an
administrator's password.

New versions are listed on the [releases page](https://github.com/rohanvijaykumar/paperwing/releases),
which has an [Atom feed](https://github.com/rohanvijaykumar/paperwing/releases.atom) you can
subscribe to.

Paperwing doesn't yet have an updater that installs new versions in the background on its own
(running as SYSTEM or root). It will need the app to be code-signed first.
