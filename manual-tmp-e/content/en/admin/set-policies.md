---
title: "Setting policies"
summary: "Step by step, how to set Paperwing's policies with Group Policy, Intune, a registry script, Jamf and other Mac MDMs, or a file on Linux, and how to check they arrived."
keywords: [group policy, GPO, ADMX, ADML, central store, PolicyDefinitions, Intune, import ADMX, OMA-URI, custom profile, reg add, registry, Configuration Manager, Jamf, Iru, Mosyle, mobileconfig, configuration profile, custom settings, defaults read, policies.json, Ansible]
---

This page shows how to set Paperwing's [policies](page:admin/policies) with
the tool you already use. Pick the section for your tool. The templates are in
the [`desktop/policy` folder](https://github.com/rohanvijaykumar/paperwing/tree/main/desktop/policy)
of Paperwing's source code:

| Template                                                        | For                                  |
| --------------------------------------------------------------- | ------------------------------------ |
| `windows/Paperwing.admx` and `windows/en-US/Paperwing.adml`     | Group Policy and Intune              |
| `macos/app.paperwing.desktop.mobileconfig`                      | Jamf, Iru, Mosyle and other Mac MDMs |
| `linux/policies.json`                                           | Linux                                |

Policies take effect the next time Paperwing starts.

## Group Policy {#group-policy}

The [ADMX template](glossary:admx) adds Paperwing's policies to the Group
Policy editor.

1. Copy `Paperwing.admx` to `C:\Windows\PolicyDefinitions` on the computer
   where you edit policies, or to your domain's Central Store,
   `\\<domain>\SYSVOL\<domain>\Policies\PolicyDefinitions`.
2. Copy `en-US\Paperwing.adml` to the `en-US` folder inside that folder.
3. Open the Group Policy Management Editor (or the Local Group Policy Editor,
   `gpedit.msc`, for one computer).
4. Go to **Computer Configuration ▸ Administrative Templates ▸ Paperwing**.
   The same policies are also under **User Configuration ▸ Administrative Templates ▸ Paperwing**, to set them for users instead.
5. Double-click **Turn off update checks** or **Turn off Report a problem**,
   choose **Enabled**, and click **OK**.

**Disabled** and **Not Configured** both leave the feature to users. They
differ in one way: a computer policy set to **Disabled** also overrides the
same policy turned on for a user (see
[When the computer and a user disagree](page:admin/policies#when-the-computer-and-a-user-disagree)).

## Intune {#intune}

There are two ways to set the policies in Intune. Importing the ADMX is the
easier one.

### Import the ADMX

1. In the Intune admin center, go to **Devices ▸ Configuration** and open the
   **Import ADMX** tab.
2. Click **Import**, and choose `Paperwing.admx` and its language file,
   `en-US\Paperwing.adml`. Paperwing's template doesn't need any other ADMX
   files. Wait until its status shows that it's available.
3. Create a policy: **Create ▸ New policy**, platform **Windows 10 and later**, profile type **Templates**, then **Imported Administrative templates**.
4. Under **Computer Configuration ▸ Paperwing** (or **User Configuration ▸ Paperwing**), set **Turn off update checks** or **Turn off Report a problem** to **Enabled**.
5. Assign the policy to your devices or groups.

### Custom profile (OMA-URI)

Create a custom configuration profile for **Windows 10 and later**, and add
these rows. The first row gives the computer the template; the others turn the
policies on. Leave out a policy's row to leave that feature to users.

| OMA-URI                                                                                   | Data type | Value                                  |
| ----------------------------------------------------------------------------------------- | --------- | -------------------------------------- |
| `./Device/Vendor/MSFT/Policy/ConfigOperations/ADMXInstall/Paperwing/Policy/PaperwingAdmx` | String    | The whole contents of `Paperwing.admx` |
| `./Device/Vendor/MSFT/Policy/Config/Paperwing~Policy~Paperwing/DisableUpdateChecks`       | String    | `<enabled/>`                           |
| `./Device/Vendor/MSFT/Policy/Config/Paperwing~Policy~Paperwing/DisableReportProblem`      | String    | `<enabled/>`                           |

## Any Windows tool {#any-windows-tool}

The policies are plain [registry](glossary:registry) values, so Configuration
Manager, a script, a remote management tool or anything else that can write
the registry can set them. Run this as an administrator to turn both features
off for the whole computer:

```powershell
reg add "HKLM\SOFTWARE\Policies\Paperwing" /v DisableUpdateChecks /t REG_DWORD /d 1 /f
reg add "HKLM\SOFTWARE\Policies\Paperwing" /v DisableReportProblem /t REG_DWORD /d 1 /f
```

Use `HKCU` instead of `HKLM` to set a policy for the current user only (no
administrator needed). To remove a policy again:

```powershell
reg delete "HKLM\SOFTWARE\Policies\Paperwing" /v DisableUpdateChecks /f
```

## Jamf, Iru and other Mac MDMs {#mac-mdms}

On a Mac, policies come from a [configuration profile](glossary:configuration-profile)
that your MDM installs. Either way below works with Jamf, Iru, Mosyle,
Intune and other MDMs.

### Upload the sample profile

1. Download `app.paperwing.desktop.mobileconfig`. It turns both features off.
2. To leave a feature to users, open the file in a text editor and delete that
   policy's two lines (its `<key>` line and the `<true/>` below it).
3. Upload the file to your MDM as a custom configuration profile, and assign
   it to your Macs.

The sample profile installs for the whole computer. If you edit it, change its
two `PayloadIdentifier` values and its two `PayloadUUID` values to your own
(each UUID must be unique; `uuidgen` in Terminal makes one), so it can't clash
with anyone else's copy.

### Or make a custom settings payload

Most MDMs can also make a payload for any app's settings (in Jamf Pro, the
**Application & Custom Settings** payload). Use the preference domain
`app.paperwing.desktop` and these keys:

```xml
<key>DisableUpdateChecks</key>
<true/>
<key>DisableReportProblem</key>
<true/>
```

### Check what a Mac received

In Terminal on the Mac:

```bash
defaults read "/Library/Managed Preferences/app.paperwing.desktop"
```

It lists the policies the computer received. A profile installed for one user
lands in `/Library/Managed Preferences/<user>/` instead. If the command says
the domain doesn't exist, the profile hasn't arrived yet.

## Linux {#linux}

Write the file `/etc/paperwing/policies.json`, with the policies you want set
to `true`:

```json
{
  "DisableUpdateChecks": true,
  "DisableReportProblem": true
}
```

Everyone must be able to read the file, and only root should be able to change
it:

```bash
sudo mkdir -p /etc/paperwing
sudo cp policies.json /etc/paperwing/policies.json
sudo chown root:root /etc/paperwing/policies.json
sudo chmod 644 /etc/paperwing/policies.json
```

Any configuration tool (Ansible, Puppet, Salt, a script) can put the file in
place. The file must be valid JSON: if it isn't, Paperwing ignores all of it.

## Check what Paperwing received

1. Quit Paperwing completely and open it again.
2. Choose **Help ▸ About Paperwing**. If any policy is in force, it says
   *Some features are managed by your organization.*
3. To check update checks: open **Preferences** {{key prefs}}. The **Check for updates** switch should be off and greyed out, with the note *Managed by
   your organization.*
4. To check Report a problem: open the **Help** menu. **Report a problem…**
   shouldn't be there.

If Paperwing doesn't show what you expect, look at the source:

- Windows: `reg query "HKLM\SOFTWARE\Policies\Paperwing"` (and the same with
  `HKCU`). Check that the value names are spelled exactly, with the same
  capitals, and that each is a DWORD of `1`.
- macOS: `defaults read "/Library/Managed Preferences/app.paperwing.desktop"`.
- Linux: `cat /etc/paperwing/policies.json`, and check that it's valid JSON and
  readable by everyone (`ls -l /etc/paperwing/policies.json`).

See [Values Paperwing accepts](page:admin/policies#values-paperwing-accepts)
for every value that counts.
