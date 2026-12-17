---
title: "Unlock PDF"
summary: "Take the password off a PDF you can open, so it opens without one from now on."
tools: [unlock-pdf]
keywords: [unlock, remove password, decrypt, unprotect, open without password, password removal]
options:
  password: The password that opens the document. If you opened it in Paperwing with a password, it's filled in for you.
  files: More password-protected PDFs to unlock at the same time, with the same password. Each opens in its own tab.
---

Unlock PDF removes the password from the open document. You need to know the
password: Unlock PDF doesn't guess or break passwords. It saves you typing the
password every time you open the file, and lets other tools work on it.

## When to use it

- You keep a password-protected bank statement or payslip and are tired of
  typing the password.
- A tool, or Paperwing's page changes, need the document without its
  password.
- You want to change the password: unlock it, then protect it again with
  [](tool:protect-pdf).

## How to use it

1. Open the PDF. Paperwing asks for its password; type it.
2. Choose **Unlock PDF** in **All tools ▸ Protect**.
3. The **Password** is filled in with the one you opened it with. (Type it if
   it isn't.)
4. To unlock other PDFs with the same password, add them to **PDFs to unlock**.
5. Click **Remove password**. {{key undo}} puts it back.
6. Save the document with **Save** {{key save}}. From then on it opens
   without a password. Other PDFs you added open in new tabs; save each one.

## Options

Paperwing passes the password to the tool and then forgets it; it's never
stored.

{{options}}

## Limits

- You must know the password. If it's lost, the PDF can't be unlocked:
  Paperwing has no way to recover or get round it.
- All the PDFs in one run must use the same password.
- Unlocking a digitally signed document changes it, so its signatures are no
  longer valid.

## Tips

- Think twice before unlocking a document that holds private information:
  without the password, anyone who gets the file can read it.
- If a PDF opens without a password but won't let you print or copy, it has
  permissions, not a password. Use [](tool:remove-restrictions).

## Related tools

- [](tool:protect-pdf): add a password.
- [](tool:remove-restrictions): remove printing, copying and editing limits.
- [](tool:change-permissions): change the password or the permissions.
