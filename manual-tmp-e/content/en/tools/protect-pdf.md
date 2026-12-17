---
title: "Protect PDF"
summary: "Lock a PDF with a password, so nobody can open it without one."
tools: [protect-pdf]
keywords: [password, password protect, encrypt, encryption, lock, secure, aes, private, confidential, protect a pdf]
options:
  userPassword: The password anyone needs to open the PDF. It's what keeps the document private, so make it long. You'll need it yourself too.
  ownerPassword: Optional. With it, people who open the PDF are blocked from printing, copying and editing it, unless they know this password. Use a different password from the one to open. Without it, there are no limits once the PDF is open.
---

Protect PDF puts a password on the open document. The whole file is
[encrypted](glossary:encryption) with 256-bit AES, a strong, modern method, so
the PDF can't be opened or read without the password, in Paperwing or any
other app.

You can also give an owner password, which blocks printing, copying and
editing for everyone who opens the PDF with the first password. For finer
control over what's allowed, use [](tool:change-permissions) instead.

## When to use it

- You email a payslip, a medical report or a contract and only the person
  you send it to should open it.
- You keep private documents on a shared computer, a USB stick or in the
  cloud.
- A client asks you to send documents password-protected.

## How to use it

1. Open the PDF.
2. Choose **Protect a PDF** in **All tools**, or **Protect PDF** in **All tools ▸ Protect**.
3. Type the **Password to open**.
4. If others shouldn't print, copy or change it, type an **Owner password**
   too.
5. Click **Protect**. The document is now protected; {{key undo}} takes the
   password off again.
6. Save it. Use **Save as…** {{key saveAs}} to keep an unprotected original
   for yourself.

Paperwing keeps the document open while you work: it knows the password you
just set, so you aren't asked for it. The next time the file is opened,
Paperwing (or any app) asks for the password.

::: tip Send the password another way
Don't put the password in the same email as the document. Send it by text
message, say it on the phone, or agree on it beforehand.
:::

## Options

Both passwords are forgotten as soon as the tool has used them: Paperwing
doesn't store them anywhere.

{{options}}

## Limits

- If you forget the password, the document can't be opened. Paperwing can't
  recover it, and nobody else can either. Keep an unprotected copy somewhere
  safe, or keep the password in a password manager.
- A password is only as strong as you make it. A short word can be guessed
  by trying many passwords quickly; a short sentence, or 12 or more mixed
  characters, can't be guessed in any practical time.
- The owner password's limits are rules PDF apps are asked to follow, not a
  lock: someone who can open the PDF can remove them with the right tool,
  Paperwing's own [](tool:remove-restrictions) included.
- With an owner password, everything is blocked at once. To allow some things
  (such as printing) and not others, use [](tool:change-permissions).
- Paperwing can't move, rotate, delete or copy the pages of a protected PDF.
  Do that before protecting it, or remove the password with
  [](tool:unlock-pdf) first and protect it again afterwards.
- Protecting a digitally signed document changes it, so its signatures are no
  longer valid.

## Tips

- Use a password you can say aloud, such as four random words: easy to share,
  hard to guess.
- Redact and sanitize first ([](tool:redact), [](tool:sanitize-pdf)), then
  protect: those tools work best on unprotected files.
- To change the password later, open the PDF with the old one and use
  [](tool:change-permissions).

## Related tools

- [](tool:unlock-pdf): take the password off.
- [](tool:change-permissions): choose exactly what's allowed.
- [](tool:remove-restrictions): remove printing and copying limits.
- [Security and privacy](page:security/index): passwords and permissions explained.
