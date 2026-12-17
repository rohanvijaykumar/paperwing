---
title: "Deploying updates"
summary: "Keep Paperwing up to date on managed computers by turning off its own update checks and rolling out each new version with your tools."
keywords: [update, upgrade, new version, patch, rollout, supersede, supersedence, Intune update, pkg update, apt upgrade, dnf upgrade, release feed, Atom, RSS, notifications, auto update, background updater]
---

On its own, Paperwing checks for new versions when it starts and every two
hours, and offers each person the update (see
[Updates](page:getting-started/updates)). On computers you manage, it's
usually better to deploy new versions yourself, the same way you deployed the
first one. Then everyone gets the version you've tested, when you choose.

## Turn off update checks

Set the [`DisableUpdateChecks`](page:admin/policies#the-policies) policy (see
[Setting policies](page:admin/set-policies)). Paperwing then never looks for
new versions, never downloads one and never shows an update notice. The
**Check for updates** switch in **Preferences** is locked off, and
**Help ▸ Check for updates…** says *Updates are managed by your organization.*

::: warning Per-machine installs on Windows need this
On a Windows computer where Paperwing was installed for all users
(`/allusers`), installing an update from inside Paperwing needs an
administrator. People without admin rights would be offered the update and
then asked for an administrator's password. Always turn update checks off for
per-machine installs.
:::

## Deploy each new version

Every new installer updates Paperwing in place. Settings, recent files and
pinned tools are kept. Use the same files and commands as for the first
install ([Installing silently](page:admin/silent-install)).

### Intune {#intune}

Either way works:

- *Supersede the old app.* Add the new version as a new **Windows app (Win32)**, with the same commands, and under **Supersedence** add the old
  Paperwing app. Don't choose to uninstall the old version first: the new
  installer updates it in place.
- *Update the existing app.* Upload the new `.intunewin` file to the app you
  already have, change the install command to the new file name, and change
  the detection rule's version to the new one.

A detection rule that checks the version of `Paperwing.exe` (**String (version)**, **Greater than or equal to**) is what makes Intune see the older
version as out of date.

### Configuration Manager and other Windows tools

Deploy the new installer with the same command,
`Paperwing-Setup-<version>-x64.exe /S /allusers`, and update the detection
method to the new version. No uninstall is needed first.

### Mac MDMs

Deploy the new version's `.pkg`. It replaces `Paperwing.app` in
`/Applications`.

### Linux

Install the new `.deb` or `.rpm` through your package management, the same
way as the first one. Paperwing doesn't have a package repository yet, so
your tools need the downloaded file.

::: warning Paperwing is closed during an install
On Windows, if Paperwing is open while the installer runs, it's closed, and
changes that weren't saved are lost. Roll out updates when people aren't
working, or tell them first.
:::

## Find out about new versions

- Every version is listed, with what changed, on the
  [releases page](https://github.com/rohanvijaykumar/paperwing/releases).
- The releases page has an
  [Atom feed](https://github.com/rohanvijaykumar/paperwing/releases.atom):
  add it to a feed reader, or to a tool that posts new items to your team's
  chat, to hear about each release.
- On GitHub, **Watch ▸ Custom ▸ Releases** on the project page emails you when
  a version comes out (you need a GitHub account).

## What Paperwing can't do yet

Paperwing doesn't yet have an updater that installs new versions in the
background on its own, running as SYSTEM or root. That needs the app to be
code-signed first. Until then, deploy updates with your management tool as
described above.

## Related pages

- [Installing silently](page:admin/silent-install): the commands for every
  system.
- [Policies](page:admin/policies): what `DisableUpdateChecks` changes.
- [Updates](page:getting-started/updates): how updates work when nothing is
  managed.
