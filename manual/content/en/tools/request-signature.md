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
travels by email, between the two of you.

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
4. Pick a field, such as **Signature block**, then click the page where it goes,
   or drag a box.
5. Click **Email request**. The first time, Paperwing asks for your name and
   email: the person signing sees your name, and sends the PDF back to that
   address.
6. A new email opens in your email app with the PDF attached and the message
   written. Change it if you like, and send it.

{{shot request-signature | Request signature: the fields to place are in the panel on the left, and a selected field's settings in Form fields on the right.}}

If your email app can't take the PDF or the message by itself (email in a web
browser, for example), Paperwing copies it and says what to paste.

### The person who signs

The email tells them to save the PDF, go to **paperwingapp.com/sign** and open it
there. The page works in any up-to-date browser, also on a phone. It leads them
from field to field, counts what's left, and helps them email the signed PDF
back to you. The PDF stays on their device.

### When it comes back

Open the signed PDF from their email. Paperwing compares it with the copy it
kept when you sent it, and a banner says what it found:

| The banner | What it means |
| --- | --- |
| "Sam Lee filled in everything. Nothing else changed." | Only the marked fields were filled in. |
| "Sam Lee hasn't filled in Date signed. Nothing else changed." | Fields marked * are still empty. |
| "Sam Lee filled in everything, and changed what was in Price." | A marked field you had filled in yourself has something else in it now. |
| "This isn't only signed: page 2 is different from what you sent." | Something outside the marked fields changed. Click **Compare** to see it beside what you sent. |
| "Another app saved this PDF, and nothing else looks different." | It was saved again by another app. Paperwing compared how each page looks. |
| "Something besides the marked fields was added to this PDF." | The pages look the same, but there's something in the file that wasn't there. |
| "This signed PDF can't be checked" | The copy of what you sent isn't on this computer. |

**Save next to the original** puts the signed PDF in the folder of the document
you sent. It never replaces another file.

## Options

The fields to place are in the panel on the left, and the ones used most in the
floating toolbar.

Every field has to be filled in (it shows a *), except **Title**. To change that,
or a field's name and look, select it and use **Form fields** on the right. Fields
work as they do in [Prepare a form](tool:form-creator): move, resize, copy and
line them up the same way.

| Field | What it's for |
| --- | --- |
| **Signature block** | Signature, name, title and date signed, placed together. |
| **Signature**, **Initials** | Where they sign. |
| **Name**, **Email**, **Company**, **Title** | Typed once, filled in everywhere the same thing is asked for. |
| **Date signed** | Fills itself in with the day they sign. |
| **Text field**, **Checkbox** | Anything else they type or tick. |
| **Date**, **Radio**, **Dropdown**, **List**, **Button**, **Image**, **Barcode** | As in Prepare a form. **Button**, **Image** and **Barcode** fields aren't filled in on the signing page. |

Already placed the fields in Prepare a form? Choose **Request signature…** there,
and they come along.

## The copies Paperwing keeps

Paperwing keeps a copy of each PDF you send, to check the signed one against. The
copies stay on this computer for a year, then they're deleted. **Menu ▸
Preferences… ▸ Signatures** lists them, to delete one or all, and has your name
and email.

## Limits

- One person signs each request. For a second signature, send the signed PDF to
  the next person.
- A password-protected PDF can't be sent: remove its password first
  ([Unlock PDF](tool:unlock-pdf)). Apply any redactions first too.
- Sending a PDF that's already digitally signed changes it, so that digital
  signature is no longer valid. Paperwing asks first.
- The check needs the computer the request was sent from.
- Paperwing can't see whether the email was sent, opened or signed.

## Tips

- Sign your own part first with [](tool:sign-pdf), then request the other
  signature: the banner tells you if anything above your signature changed.
- Send the finished PDF to the other person too, so you both have it.

## Related tools

- [](tool:sign-pdf): sign a PDF yourself.
- [](tool:form-creator): make a form without sending it.
- [](tool:compare-pdfs): see every difference between two PDFs.
- [](tool:digital-sign-pdf): a digital signature that proves who signed.
