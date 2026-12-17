---
title: "Security and privacy"
summary: "Remove private information for good, protect PDFs with passwords, control what others may do with them, and clean out hidden data."
keywords: [security, privacy, password, encrypt, protect, redact, black out, hide text, remove information, permissions, restrictions, sanitize, hidden data, flatten]
---

Before you share a PDF, you may want to take something out of it, lock it, or
make sure it carries nothing you didn't mean to send. The tools in this
chapter do that. Most are in **All tools ▸ Protect**.

## What you can do

- *Take information out for good.* [](tool:redact) removes text, pictures
  and whole pages, not just covers them up.
  [Find text & redact](page:security/find-redact) finds every name, phone
  number or card number for you.
- *Lock a PDF with a password.* [](tool:protect-pdf) encrypts it, so nobody
  can open it without the password. [](tool:unlock-pdf) takes the password off
  again.
- *Say what others may do with it.* [](tool:change-permissions) allows or
  blocks printing, copying, changes and comments.
  [](tool:remove-restrictions) takes those limits off.
- *Clean out hidden data.* [](tool:sanitize-pdf) removes metadata,
  comments, attachments, scripts, links and more.
- *Make it final.* [](tool:flatten-pdf) turns form fields and comments into
  plain page content that can't be edited.

## Passwords and permissions, simply

A PDF can have two kinds of password, and they protect very different things.

| | Password to open | Permissions (owner) password |
| --- | --- | --- |
| What it does | Nobody can open the PDF without it. | People can open the PDF, but their app is asked not to let them print, copy or change it. |
| How it works | The whole file is [encrypted](glossary:encryption) with 256-bit AES, a strong, modern lock. | The file is encrypted, but anyone can open it; the limits are rules that PDF apps are expected to follow. |
| How strong | As strong as the password. A long password (a short sentence, or 12 or more mixed characters) can't be guessed in any practical time. | Weak. Apps that ignore the rules, Paperwing's own [](tool:remove-restrictions) included, can take the limits off without the password. |
| Use it for | Keeping a document private. | Discouraging casual copying or editing, not stopping a determined person. |

::: warning A lost password can't be recovered
Paperwing has no back door and can't guess or reset a password to open. If
you forget it, the document can't be opened, by you or anyone else. Keep a
copy of important documents without a password somewhere safe, or keep the
password in a password manager.
:::

## Covering isn't removing

Drawing a black box over text with a shape or a highlight only hides it: the
text is still in the file, and anyone can copy it or remove the box. Only
[](tool:redact) takes the text and pictures under the marks out of the
document. A PDF can also carry information you don't see on the page:
metadata (author, the software used), comments, attachments, scripts and
hidden layers. Redact's **Sanitize and remove hidden information** option, or [](tool:sanitize-pdf), removes those too.

::: privacy Everything stays on your computer
All of these tools work on your computer. Your documents and passwords aren't
sent anywhere.
:::

## In this chapter

{{chapter-pages}}
