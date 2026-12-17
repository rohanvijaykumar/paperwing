---
title: "Policies"
summary: "The settings an organization can lock on every computer it manages, where Paperwing reads them, and what users see."
keywords: [policy, policies, group policy, registry, managed preferences, configuration profile, lock settings, turn off updates, disable updates, disable report a problem, DisableUpdateChecks, DisableReportProblem, policies.json, HKLM, HKCU]
---

A [policy](glossary:policy) is a setting an organization makes for a whole
computer, which the people using it can't change. Each of Paperwing's policies
turns one feature off for everyone on the computer.

Paperwing reads its policies once, when it starts. A change takes effect the
next time Paperwing is opened, so after you set a policy, people need to quit
Paperwing completely and open it again. (On a Mac, closing the window isn't
enough: Paperwing has to be quit.)

## The policies {#the-policies}

A policy that's off (`0` or `false`) or not set at all leaves the feature to
the user, as if there were no policy.

{{policies}}

## Where policies live

Paperwing looks for its policies where management tools put them on each
system:

| System  | Where                                                                                                                                                                                                                                             |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Windows | The [registry](glossary:registry): `HKEY_LOCAL_MACHINE\SOFTWARE\Policies\Paperwing` for the whole computer, and `HKEY_CURRENT_USER\SOFTWARE\Policies\Paperwing` for one user. Group Policy and Intune write here.                                  |
| macOS   | Managed preferences for the domain `app.paperwing.desktop`, which a [configuration profile](glossary:configuration-profile) from your MDM sets: `/Library/Managed Preferences/app.paperwing.desktop.plist` for the computer, or the same file in `/Library/Managed Preferences/<user>/` for one user. |
| Linux   | The file `/etc/paperwing/policies.json`, for the whole computer.                                                                                                                                                                                   |

### When the computer and a user disagree

Where a policy is set both for the computer and for the user, *the computer's
value wins*, even when it's off. For example, if Group Policy sets
**Turn off update checks** to **Disabled** under **Computer Configuration**
and to **Enabled** under **User Configuration**, the computer's **Disabled**
wins and users can check for updates. To leave the choice to the user setting,
leave the computer's policy **Not Configured**.

Linux has no per-user policies: the file in `/etc/paperwing` applies to
everyone.

## Values Paperwing accepts

Every policy is an on/off switch. Paperwing accepts these values:

| Turns the policy on | Turns it off  | Where                                            |
| ------------------- | ------------- | ------------------------------------------------ |
| `1`                 | `0`           | A registry DWORD (`REG_DWORD`) or `REG_QWORD`, a number in a profile or in `policies.json` |
| `true`              | `false`       | A boolean in a profile (`<true/>`, `<false/>`) or in `policies.json` |
| `"true"` or `"1"`   | `"false"` or `"0"` | Text: a registry string (`REG_SZ`), or a string in a profile or in `policies.json`. Capitals and spaces around it don't matter. |

What Paperwing ignores, as if the policy weren't set:

- A value of any other type or content, such as `2`, `"yes"` or `"on"`.
- A name Paperwing doesn't know. Policy names must be spelled exactly as
  shown, with the same capitals: `DisableUpdateChecks`, not
  `disableupdatechecks`.
- A `policies.json` that isn't valid JSON, or that Paperwing can't read. (Then
  none of its policies apply.)
- Anything outside the places listed above, such as Paperwing's own settings
  files.

A policy can never stop Paperwing from starting. If a place can't be read,
Paperwing starts as if it held no policies.

## What users see

Paperwing makes it clear when something is managed, so nobody wonders
whether it's broken.

### With update checks turned off

When `DisableUpdateChecks` is on:

- In **Preferences** {{key prefs}}, the **Check for updates** switch is off,
  greyed out, and its note reads *Managed by your organization.*
- **Help ▸ Check for updates…** shows the message *Updates are managed by your
  organization.*
- No update notice appears, and the **Help** button never shows the dot that
  means a new version is out. A notice found before the policy was set is
  dropped too.

### With Report a problem turned off

When `DisableReportProblem` is on:

- **Report a problem…**, **Suggest a feature…** and **My reports** are gone
  from the **Help** menu (and, on a Mac, from the menu bar's Help menu).
- They're also gone from [Search tools & commands](page:reference/command-search)
  and from **About Paperwing**.
- Error messages appear without their **Report** button.
- After a crash, Paperwing doesn't offer to report it the next time it starts.
- Reports someone wrote earlier but couldn't send yet stay unsent, and
  Paperwing stops checking on reports sent before.

### With any policy

**About Paperwing** adds the line *Some features are
managed by your organization.*

::: note Update checks and My reports
The status of reports sent earlier, and the maintainer's replies, are checked
online together with updates. With update checks turned off but reports
allowed, **My reports** still lists what was sent, but can't show what became
of it. Its note asks people to turn on **Check for updates**, which they can't
do on a managed computer.
:::

## Next steps

- [Setting policies](page:admin/set-policies): step by step for Group Policy,
  Intune, any Windows tool, Mac MDMs and Linux.
- [Deploying updates](page:admin/updates): what to do once update checks are
  off.
