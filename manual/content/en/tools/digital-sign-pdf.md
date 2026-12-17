---
title: Use a certificate
summary: Digitally sign a PDF with your Digital ID, so anyone can check who signed it and that nothing changed since.
tools: [digital-sign-pdf]
keywords: [digital signature, digitally sign, certificate, digital id, sign with certificate, smart card, token, pfx, p12, pades, cryptographic signature, certify, lock document, signature appearance]
options:
  cert: The Digital ID file (.pfx, .p12 or .pem) to sign with.
  password: The ID file's password. A .pem file needs one only if its key is encrypted.
  reason: Why you're signing, saved in the signature. Optional.
  location: Where you're signing, saved in the signature. Optional.
  contact: How to reach you, saved in the signature. Optional.
  visible: Draws the signature in a box on the page. Off, the signature is invisible.
  image: A picture shown in the signature's box.
  page: Which page the box goes on.
  pageNumber: { text: The page the box goes on., when: "Shown when **Page** is **Page number**." }
  x: How far the box is from the page's left edge, in points.
  y: How far the box is from the page's top edge, in points.
  width: The box's width, in points.
  height: The box's height, in points.
  addText: Writes text in the box.
  text: { text: "The text in the box. Left empty with no image, it says \"Digitally signed by\" your name, and the date.", when: "Shown when **Add text** is on." }
  textColor: { text: The colour of the text in the box., when: "Shown when **Add text** is on." }
  textSize: { text: The size of the text in the box., when: "Shown when **Add text** is on." }
---

Use a certificate adds a [digital signature](glossary:digital-signature) to the
open PDF, made with your [Digital ID](glossary:digital-id). You draw a box on
the page where the signature shows, choose your ID, and save the signed
document.

Anyone who opens it can then check who signed it (from your
[certificate](glossary:certificate)) and that it hasn't changed since. You can
add a [timestamp](glossary:timestamp) to prove when you signed, and lock the
document so nobody can change it afterwards.

Need a Digital ID first? See [Digital IDs](page:signing/digital-ids): where
Paperwing finds yours, and how to create one.

## When to use it

- An employer, client, bank or government office asks you to sign "digitally"
  or "with your certificate".
- You want to prove a document is the one you approved, unchanged.
- You sign with an ID card or a smart card your organization gave you.
- You're the last to sign and want to lock the document.

## How to use it

1. Open the PDF. If you've made changes, save them first (see
   [Limits](#limits)).
2. Choose **Use a certificate** in the **E-Sign** panel tab, or in **All tools**. A bar opens above the document.
3. Click **Digitally sign**.
4. Drag a box on the page where the signature should show. A click without
   dragging places a box of the usual size. Press {{kbd Esc}} or **Cancel** to
   stop.
5. In the **Sign with a Digital ID** dialog, choose your Digital ID and click
   **Continue**. (If yours isn't listed, see
   [Digital IDs](page:signing/digital-ids).)
6. In the next dialog (titled "Sign as" and your name), check the preview. Pick
   an **Appearance**, and fill in a **Reason** and **Location** if you like.
7. Choose a **Timestamp server** if you want a timestamp (recommended), and
   turn on **Lock document after signing** if nobody should change the
   document after you.
8. Click **Sign**. If your ID is on a smart card, a token or in the system,
   Windows or macOS asks for your PIN or to confirm.
9. Choose where to save the signed document. Paperwing suggests the same name
   with "(signed)" added. The signed document opens in place of the original.

The document isn't signed until it's saved: signing and saving are one step.
If you cancel saving, nothing is signed.

{{shot sign-dialog | Sign with a Digital ID lists the IDs on this computer, with a badge saying where each one is.}}

### The signature's appearance

The box on the page shows the signature's **Appearance**. **Standard text**
shows your name large on the left, and on the right "Digitally signed by" your
name, the date, and the reason and location if you gave them.

To make your own, click **Create** (or **Edit** to change one you made) in the
"Sign as" dialog:

- **Title**: a name for the appearance, such as "With logo".
- **Graphic**, on the left of the box: your **Name**, an **Image** (click
  **Choose image…** for a PNG or JPEG, such as a picture of your handwritten
  signature or a logo), or **No graphic**.
- **Text**, on the right: tick what to show: **Name**, **Date**, **Reason**,
  **Location**, **Distinguished name** (the full name from your certificate,
  with organization and country) and **Labels** (words like "Reason:" before
  each line).

Click **Save**. Your appearances are kept on this computer for next time, and
Paperwing picks the one you used last. **Delete** removes one you made.

{{shot sign-appearance | After choosing a Digital ID: the preview, appearance, reason, location, lock and timestamp server.}}

### Lock document after signing

Turn on **Lock document after signing** when you're the last to sign. The
signature then says that no more changes are allowed: if anyone changes the
document afterwards, apps that check signatures show it as changed. Paperwing
also won't add another signature to a locked document.

### Adding a timestamp while you sign

The **Timestamp server** list chooses a free public [timestamp
server](glossary:timestamp-server), or **Custom server…** for your
organization's own (with a username and password if it asks for one: see
[](tool:timestamp-pdf)). **None** signs without a timestamp. The signature
then carries only your computer's clock time, which anyone could set.

A timestamp needs an internet connection. It proves when you signed, and keeps
the signature checkable after your certificate expires.

### Checks Paperwing makes while signing

With an ID from a certificate authority, Paperwing asks the authority (over
the internet) whether your certificate is still good, and stores the answers
in the PDF. Then the signature can still be checked years later, when the
certificate has expired or the authority's servers are gone (this is called
long-term validation). If a server can't be reached, Paperwing signs anyway
without that answer. If your certificate has been
[revoked](glossary:revoked) (cancelled by whoever issued it), Paperwing
doesn't sign. Self-signed IDs skip these checks.

### Signing again, or as the second signer

A signed document can be signed again by someone else: each signature covers
the document as it was when that person signed, so the earlier signatures stay
valid. Open the signed file without changing it, and sign as above.

## Options

These are the choices in the "Sign as" dialog (after you choose your Digital
ID), and in the dialogs it opens.

| Option | Default | What it does |
| --- | --- | --- |
| **Appearance** | Standard text, or the one you used last | How the signature looks in its box. **Create** makes a new appearance; **Edit** changes the one picked. |
| **Reason** | Empty | Why you're signing, such as "I am approving this document" (pick one from the list or type your own). Saved in the signature and shown in its box. |
| **Location** | Empty | Where you're signing, such as a city. Saved in the signature and shown in its box. |
| **Lock document after signing** | Off (remembered) | Allows no more changes after your signature. Nobody can sign it again without breaking yours. |
| **Timestamp server** | None (remembered) | Adds a timestamp from this server. **Custom server…** shows **Server address**, **Username**, **Password**, **Remember the password on this computer** and **Send the login over http:// (not encrypted)**, as in [](tool:timestamp-pdf). |
| **Show all certificates** (Sign with a Digital ID) | Off | Lists the certificates that can't sign too, greyed out, with the reason. |
| **View details** (Sign with a Digital ID) | | Everything about the selected ID: names, issuer, dates, key, intended use, where it's stored, fingerprints. |
| **Refresh** (Sign with a Digital ID) | | Looks for Digital IDs again, for example after you insert a card. |
| **Configure new Digital ID…** (Sign with a Digital ID) | | Adds an ID file, or creates a new self-signed ID. See [Digital IDs](page:signing/digital-ids). |
| **Graphic** (appearance) | Name | The left of the box: your **Name**, an **Image** or **No graphic**. |
| **Text** (appearance) | Name, Date, Reason, Location, Labels | What the right of the box shows. **Distinguished name** is off at first. |

Signatures Paperwing makes follow the PAdES standard for PDF signatures, so
other apps that check signatures can check them too.

### The panel version

The desktop app always signs with the dialogs above. Use a certificate also
has a simpler panel, used only where those dialogs aren't available, which
signs with an ID file and places the box by numbers. Its options are listed
here for reference; you won't normally see them.

{{options}}

## Limits

- Signing a document with unsaved changes includes the changes. If the
  document was already signed, Paperwing warns you first, because the earlier
  signatures would no longer be valid; undo your changes to keep them.
- A document locked by an earlier signature (**Lock document after signing**,
  or a certification that allows no changes) can't be signed again.
- On Linux, only Digital ID files can sign; IDs installed on the computer,
  smart cards and tokens can't be used.
- Paperwing signs with RSA keys and elliptic-curve keys on the P-256, P-384
  and P-521 curves. Other kinds of key can't sign yet.
- A self-signed ID proves the document hasn't changed, but not who you are:
  others see "identity not verified".
- Timestamps and the certificate checks need an internet connection. Without
  one, choose **None** for the timestamp; the signature is still made.
- The "Sign as" dialog doesn't ask for contact details or offer to certify the
  document with a choice of allowed changes; **Lock document after signing**
  is the one lock it offers.

## Tips

- Choose a timestamp server: it's free, and it keeps your signature good after
  your certificate expires.
- Fill in forms and add any text *before* you sign. Afterwards, every change
  shows up as a change since signing.
- Check the result with [](tool:validate-signature-pdf) (in the same bar).
- Save an appearance with a picture of your handwritten signature, so the
  digital signature also looks signed on paper when printed.

## Related tools

- [Digital IDs](page:signing/digital-ids): where your ID comes from, and making one.
- [](tool:timestamp-pdf): add a timestamp on its own.
- [](tool:validate-signature-pdf): check signatures.
- [](tool:sign-pdf): a picture of your signature, for everyday forms.
