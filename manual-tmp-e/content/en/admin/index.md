---
title: "For organizations"
summary: "What IT teams can do with Paperwing: install it silently on every computer, turn off update checks and Report a problem, and roll out new versions themselves."
keywords: [IT, administrator, admin, deploy, deployment, enterprise, business, company, school, managed, MDM, Intune, Group Policy, Jamf, Configuration Manager, SCCM, mass install, rollout]
---

This chapter is for the people who look after computers in a company, school
or other organization. It explains how to put Paperwing on many computers at
once, without anyone clicking through an installer, and how to turn off the
features that reach the internet on their own. Everything here works with
Paperwing 2.0 and later, and with any management tool: Intune, Group Policy,
Configuration Manager, Jamf, Iru, Mosyle and other [MDMs](glossary:mdm),
Ansible, or a plain script.

If you're installing Paperwing on your own computer, you don't need this
chapter: see [Installing on Windows](page:getting-started/install-windows),
[on a Mac](page:getting-started/install-mac) or
[on Linux](page:getting-started/install-linux) instead.

## What you can do

- *Install silently, for every user.* The Windows installer installs for
  all users of a computer with two switches and no window. There's no `.msi`:
  the `.exe` installer works with Intune, Configuration Manager and any other
  tool that runs a command. On a Mac, a `.pkg` installs Paperwing in
  `/Applications` for everyone. On Linux, the `.deb` and `.rpm` packages
  install like any other package. See [Installing silently](page:admin/silent-install).
- *Use the portable version* where software can't be installed at all: it
  runs from a folder, with nothing to install. See
  [The portable version](page:getting-started/portable).
- *Turn features off with policies.* A [policy](glossary:policy) is a
  setting you make for a whole computer, which users can't change. Paperwing
  has two: one turns off update checks, the other turns off Report a problem.
  See [Policies](page:admin/policies).
- *Set policies with the tools you already use*: Group Policy, Intune,
  a registry script, a Mac configuration profile, or a file on Linux. See
  [Setting policies](page:admin/set-policies).
- *Deploy updates yourself.* Turn update checks off and push each new
  version the way you pushed the first one. See
  [Deploying updates](page:admin/updates).

## What users see when something is managed

Paperwing tells people plainly when their organization has made a choice for
them, so nobody wonders whether something is broken:

- **About Paperwing** (in the **Help** menu) says *Some features are managed by
  your organization.*
- With update checks turned off, the **Check for updates** switch in
  **Preferences** is off and can't be turned on, with the note *Managed by
  your organization.* **Help ▸ Check for updates…** says *Updates are managed
  by your organization.*
- With Report a problem turned off, **Report a problem**, **Suggest a feature** and **My reports** aren't in the menus or the command search at
  all, and error messages have no **Report** button.

Everything else works as usual. Policies never stop Paperwing from starting:
if a policy can't be read, Paperwing simply starts without it.

::: privacy Nothing to turn off for privacy
Paperwing doesn't collect usage data, and documents never leave the computer.
The only things that reach the internet on their own are the update check and
reports a person chooses to send. The policies let you switch both off. See
[Privacy and what goes online](page:getting-started/privacy).
:::

## Downloads

Every file for organizations is on the
[releases page](https://github.com/rohanvijaykumar/paperwing/releases): the
Windows installer and portable zip, the Mac `.pkg` files, and the Linux
packages. The policy templates are in the
[`desktop/policy` folder](https://github.com/rohanvijaykumar/paperwing/tree/main/desktop/policy)
of the source code: `windows/Paperwing.admx` with
`windows/en-US/Paperwing.adml`, `macos/app.paperwing.desktop.mobileconfig` and
`linux/policies.json`.

## In this chapter

{{chapter-pages}}
