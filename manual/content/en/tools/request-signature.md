---
title: Request signature
summary: Mark where someone signs, email them the PDF, and see at once whether only the marked fields were filled in when it comes back.
tools: [request-signature]
keywords: [request signature, get signed, send for signature, ask for a signature, e-sign, esign, contract, client signs, signature block, initials, date signed, signing page, signed pdf, check signed]
---

Request signature gets a PDF signed by someone else. You mark where they sign
and what they fill in, and email it to them. They sign in their web browser and
email it back. When you open it, Paperwing tells you whether anything else in it
changed.

There's no account for either of you, and the PDF is never uploaded: it only
travels by email, between you and the people who sign.

::: note What the signature is
The person who signs types, draws or adds a picture of their signature. It
doesn't prove who they are the way a [digital signature](glossary:digital-signature)
does. See [Signing](page:signing/index) for the difference.
:::

## When to use it

- A client, tenant or colleague has to sign something you wrote.
- You want their name, title, a date or other answers along with the signature.
- They don't have Paperwing, or any PDF app.

## How to use it

### Send it

1. Open the PDF.
2. Choose **Request signature** in the **E-Sign** panel tab or in **All tools**,
   or **Share ▸ Request signature…**.
3. Under **Who signs**, type their **Name** and **Email**. Both are optional: the
   name fills itself in where they sign, and the email is addressed for you.
4. Under **From you**, type your own name and email the first time. They see who
   asks, and the signed PDF is emailed back to that address. Paperwing remembers
   both.
5. Pick a field, such as **Signature block**, then click the page where it goes,
   or drag a box.
6. Click **Email request**.
7. A new email opens in your email app with the PDF attached and the message
   written. Change it if you like, and send it.

{{shot request-signature | Request signature: the fields to place are in the panel on the left, and a selected field's settings in Form fields on the right.}}

If your email app can't take the PDF or the message by itself (email in a web
browser, for example), Paperwing copies it and says what to paste.

### The person who signs

The email tells them to save the PDF, go to **paperwingapp.com/sign** and open it
there. The page works in any up-to-date browser, also on a phone.

- A pointer shows where to start, then goes to the next field that has to be
  filled in ("Sign here").
- Each empty field says what it's for. Fields marked * have to be filled in, and
  the others say they're optional.
- The bar at the bottom shows your instructions for the field they're on and how
  many required fields are left. It also says when an answer isn't right, such as
  a date that isn't one.
- **Start over** clears everything they filled in. **I won't sign…** opens an
  email to you, with their reason if they give one.
- When everything required is filled in, **Send back** saves the signed PDF and
  opens an email to you to attach it to. On a phone it opens the share menu.
- Their fields are locked in the signed PDF, so nobody changes an answer by
  accident. To correct something, they open the PDF from the email again.

The PDF stays on their device until they email it.

### More than one signer

1. Click **Add another signer** and type their name and email. The arrows change
   who signs first.
2. Under **Fields for**, choose the person, then place their fields. Each person's
   fields have their own color. **Filled in by**, in Form fields, changes whose a
   field is.
3. Click **Email request**. The email goes to the first signer.

Each person fills in only their own fields, then emails the PDF to the next one
from the signing page. The last one emails it back to you.

### When it comes back

Open the signed PDF from their email. Paperwing compares it with the copy it
kept when you sent it, and a banner says what it found:

| The banner | What it means |
| --- | --- |
| "Sam Lee filled in everything. Nothing else changed." | Only the marked fields were filled in. |
| "Sam Lee hasn't filled in Date signed. Nothing else changed." | Fields marked * are still empty. With several signers, it names who hasn't finished. |
| "Name was changed after first being filled in." | With several signers, an answer that was already in the PDF was changed later on. |
| "Sam Lee filled in everything, and changed what was in Price." | A marked field you had filled in yourself has something else in it now. |
| "This isn't only signed: page 2 is different from what you sent." | Something outside the marked fields changed. Click **Compare** to see it beside what you sent. |
| "Another app saved this PDF, and nothing else looks different." | It was saved again by another app. Paperwing compared how each page looks. |
| "This PDF was changed in another way than by filling it in." | Outside the marked fields the pages look the same, but there's something in the file that the signing page doesn't put there. |
| "This signed PDF can't be checked" | The copy of what you sent isn't on this computer. |

**Save next to the original** puts the signed PDF in the folder of the document
you sent. It never replaces another file.

## Options

The fields to place are in the panel on the left, and the ones used most in the
floating toolbar.

Fields work as they do in [Prepare a form](tool:form-creator): move, resize, copy and
line them up the same way.

| Field | What it's for |
| --- | --- |
| **Signature block** | Signature, name, title and date signed, placed together. |
| **Signature**, **Initials** | Where they sign. |
| **Name**, **Email**, **Company**, **Title** | Typed once, filled in everywhere the same thing is asked for. |
| **Date signed** | Fills itself in with the day they sign. |
| **Text field**, **Checkbox** | Anything else they type or tick. |
| **Date**, **Radio**, **Dropdown**, **List**, **Button**, **Image**, **Barcode** | As in Prepare a form. **Button**, **Image** and **Barcode** fields aren't filled in on the signing page. |

### What each field asks for

Select a field to see **For the signer** in **Form fields** on the right.

| Setting | What it does |
| --- | --- |
| **Required** | It has to be filled in before the PDF can be sent back. Every field is required (it shows a *), except **Title**. Select several fields to change them together. |
| **Label** | What it says in the empty field, such as "Purchase order number". |
| **Instructions** | A sentence they see while they fill it in. |
| **Ask for it** | Always, or only when another field is filled in, left empty or has a certain answer. |
| **How many they tick** | With several checkboxes selected: at least, and at most, how many. |
| **Filled in by** | Whose field it is, with more than one signer. |

The usual properties are below that. The signing page follows them too: a number,
date, time, phone or ZIP code **Format**, a range under **Validate**, a longest
length, and a sum, product, average, minimum or maximum under **Calculate**. It
doesn't run custom scripts.

### With the request

| Setting | What it does |
| --- | --- |
| **Message** | A note to them, in the email and at the top of the signing page. |
| **Sign by** | A day they see. Paperwing doesn't send reminders, and they can still sign after it. |
| **Copies to** | Email addresses that get the signed PDF when you do. |

Already placed the fields in Prepare a form? Choose **Request signature…** there,
and they come along.

## The copies Paperwing keeps

Paperwing keeps a copy of each PDF you send, to check the signed one against. The
copies stay on this computer for a year, then they're deleted. **Menu ▸
Preferences… ▸ Signatures** lists them, to delete one or all, and has your name
and email.

## Limits

- Up to ten people can sign, one after the other. They can't sign at the same
  time.
- The person who signs can't add files on the signing page. They can attach them
  to the email.
- A password-protected PDF can't be sent: remove its password first
  ([Unlock PDF](tool:unlock-pdf)). Apply any redactions first too.
- Sending a PDF that's already digitally signed changes it, so that digital
  signature is no longer valid. Paperwing asks first.
- The check needs the computer the request was sent from.
- Paperwing can't see whether the email was sent, opened or signed.

## Tips

- Sign your own part first with [](tool:sign-pdf), then request the other
  signature: the banner tells you if anything above your signature changed.
- Send the finished PDF to everyone who signed, so you all have it.
- To ask for the same things again, save the PDF with its fields before you send
  it, and start from that file.

## Related tools

- [](tool:sign-pdf): sign a PDF yourself.
- [](tool:form-creator): make a form without sending it.
- [](tool:compare-pdfs): see every difference between two PDFs.
- [](tool:digital-sign-pdf): a digital signature that proves who signed.
