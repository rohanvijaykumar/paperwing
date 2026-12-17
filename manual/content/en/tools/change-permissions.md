---
title: Change permissions
summary: Choose what people may do with a PDF (print it, copy from it, change it, comment, fill in forms), change its passwords, or remove all protection.
tools: [change-permissions]
keywords: [permissions, restrict printing, prevent copying, disable editing, owner password, permissions password, change password, security settings, restrictions, no print, no copy]
options:
  userPassword: A password needed to open the PDF. Leave it empty if anyone may open it. If you fill it in, you need a **Permissions password** too.
  ownerPassword: The password that guards the permissions. Fill it in to set the permissions below; whoever knows it can change them again. Leave both passwords empty to remove all protection from the document.
  printing:
    text: Lets people print the PDF.
    when: Shown when a **Permissions password** is filled in.
  copying:
    text: Lets people copy text and pictures, and take pages out into another file.
    when: Shown when a **Permissions password** is filled in.
  modifying:
    text: Lets people change the document's content.
    when: Shown when a **Permissions password** is filled in.
  annotating:
    text: Lets people add comments and markups.
    when: Shown when a **Permissions password** is filled in.
  forms:
    text: Lets people fill in the form's fields.
    when: Shown when a **Permissions password** is filled in.
  assembly:
    text: Lets people insert, delete, rotate and reorder pages.
    when: Shown when a **Permissions password** is filled in.
---

Change permissions sets what people are allowed to do with the open PDF once
it's open: print it, copy from it, change it, comment on it, fill in its form,
or rearrange its pages. It can also set or change the password to open, or
take all protection off.

Permissions are guarded by a permissions password (also called the owner
password). Whoever knows it can change them again.

## When to use it

- People may read and print a document, but shouldn't copy its text.
- A form should be filled in, but nothing else changed.
- You want a new password on a protected PDF: open it with the old one and
  set the new one here.
- You want to remove all passwords and permissions from a PDF you can open.

## How to use it

1. Open the PDF. If it has a password, Paperwing asks for it.
2. Choose **Change permissions** in **All tools ▸ Protect**.
3. Type a **Permissions password**. The permissions appear, all allowed.
4. Untick what people shouldn't do, such as **Allow printing** or **Allow
   copying text and extracting pages**.
5. To make people type a password to open it too, fill in **Password to
   open**.
6. Click **Change permissions**. {{key undo}} takes it back.
7. Save the document with **Save** {{key save}}.

### Removing all protection

Leave both passwords empty: the button becomes **Remove protection**. Click
it, and the document has no password and no limits. Save it to keep the
change.

## Options

The permissions start all allowed each time you open the tool; they don't
show the document's current settings.

{{options}}

## Limits

- Permissions are rules PDF apps are asked to follow, not a lock. Most apps
  follow them, but some don't, and anyone who can open the PDF can remove them
  with the right tool. Use them to discourage, not to keep secrets. To keep a
  document private, give it a **Password to open**.
- You can't set a password to open without a permissions password.
- The permissions start all allowed; to keep some of a document's current
  limits, untick them again.
- Changing permissions on a digitally signed document changes it, so its
  signatures are no longer valid.

## Tips

- Use different passwords for opening and for permissions. Someone who knows
  the permissions password can do anything with the file.
- To block everything at once with less to set, use [](tool:protect-pdf) with
  an **Owner password**.
- Paperwing itself honours permissions: if a document doesn't allow comments
  or form filling, those tools tell you so.

## Related tools

- [](tool:protect-pdf): a password to open, quickly.
- [](tool:remove-restrictions): take permissions off.
- [](tool:unlock-pdf): take the password to open off.
- [Security and privacy](page:security/index): passwords and permissions explained.
