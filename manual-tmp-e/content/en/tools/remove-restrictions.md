---
title: "Remove restrictions"
summary: "Remove the limits on printing, copying and editing from a PDF you're allowed to change, along with its password."
tools: [remove-restrictions]
keywords: [remove restrictions, remove permissions, allow printing, allow copying, enable editing, owner password, secured pdf, locked pdf, cannot print, cannot copy]
options:
  ownerPassword: The document's owner (permissions) password, if you know it. Usually you can leave it empty. If the document needed a password to open, it's filled in for you.
---

Remove restrictions takes all the security off the open document: its
password, and its limits on printing, copying, editing and filling in forms.
It also removes the lock a [certified](glossary:certified) signature can put
on a document. Afterwards, every app and every tool can work on it normally.

Only use it on documents you have the right to change: your own, or ones
whose owner agrees.

## When to use it

- An old document of yours won't print or copy, and nobody remembers the
  permissions password.
- A form you received blocks filling in or comments, and the sender says
  it's fine to remove the limits.
- Other tools stop because the document's permissions don't allow changes.

## How to use it

1. Open the PDF. If it needs a password to open, Paperwing asks for it.
2. Choose **Remove restrictions** in **All tools ▸ Optimize & repair**.
3. Fill in the **Owner password (optional)** if you know it. Otherwise leave
   it empty.
4. Click **Remove restrictions**. {{key undo}} takes it back.
5. Save the document with **Save** {{key save}}.

## Options

{{options}}

## Limits

- It can't open a document whose password to open you don't know. Paperwing
  can't recover or get round that kind of password.
- Removing restrictions changes the document, so any digital signatures in
  it are no longer valid. That's also why a certified document's lock goes
  with it: the certification no longer holds.
- If it says the PDF may need the correct owner password, type that password
  and try again.

## Tips

- Check whether a document has limits in **Document properties**
  {{key properties}}.
- To set new, different limits afterwards, use [](tool:change-permissions).

## Related tools

- [](tool:unlock-pdf): take just the password to open off.
- [](tool:change-permissions): choose the permissions yourself.
- [Security and privacy](page:security/index): passwords and permissions explained.
