---
title: Signing
summary: Sign PDFs the simple way with a picture of your signature, or with a digital signature that proves who signed and that nothing changed since.
keywords: [sign, signature, e-sign, esign, digital signature, electronic signature, certificate, digital id, timestamp, validate]
---

Paperwing can sign a PDF in two quite different ways. Both are in the
**E-Sign** panel tab (and in **All tools**). Which one you need depends on who
asks for the signature and what they do with it.

## Two kinds of signing

### A picture of your signature: Fill & Sign

[](tool:sign-pdf) puts your signature on the page as a picture: you type it,
draw it with the mouse, pen or finger, or use a photo of your signature on
paper. You can add text, dates, initials and check marks too.

This is what most everyday forms need: a rental form, a permission slip, an
order you send back by email. It looks like a signature on paper, and it's
quick. But it proves nothing by itself: anyone could copy the picture, and
anyone can change the document after you sign it.

### A digital signature: Use a certificate

[](tool:digital-sign-pdf) adds a [digital signature](glossary:digital-signature)
made with your [Digital ID](glossary:digital-id). A Digital ID is like an
electronic passport: a [certificate](glossary:certificate) that says who you
are, and a secret [private key](glossary:private-key) only you have. It might
be on your computer, on a smart card or USB token, or in a file.

A digital signature is maths stored in the PDF, shown on the page in a box you
draw. Anyone who opens the document can check two things:

- *Who signed it*, from the certificate.
- *That nothing changed* since it was signed. Change one letter and the
  signature no longer checks out.

Businesses, governments and courts often ask for this kind. If someone asks you
to "digitally sign" or "sign with your certificate", this is it.

{{diagram signing | How a digital signature works: your key signs a fingerprint of the document, and anyone can check it with your certificate.}}

## Getting someone else to sign

[](tool:request-signature) marks where someone signs and emails them the PDF.
They sign in their web browser and email it back, and Paperwing tells you
whether only the marked fields were filled in. Nothing is uploaded, and neither
of you needs an account.

## Timestamps

A [timestamp](glossary:timestamp) proves *when*: a trusted
[timestamp server](glossary:timestamp-server) on the internet confirms that the
document existed, exactly as it is, at that moment. You can add one while you
sign, or add one on its own with [](tool:timestamp-pdf). A timestamp also keeps
a signature checkable after your certificate expires, because it shows you
signed while the certificate was still valid.

## Checking signatures

[](tool:validate-signature-pdf) checks every digital signature and timestamp in
a PDF you received, and tells you in plain words whether it's valid, whether
the document changed after signing, and whether you can trust who signed it.

## Which one do I need?

| You want to… | Use |
| --- | --- |
| Sign and send back a form, quickly | [](tool:sign-pdf) |
| Get a PDF signed by someone else | [](tool:request-signature) |
| Fill in a form's fields | [](tool:form-filler), or [](tool:sign-pdf) for forms without fields |
| Sign so others can prove it was you and nothing changed | [](tool:digital-sign-pdf) |
| Prove a document existed on a certain date | [](tool:timestamp-pdf) |
| Check a signed PDF someone sent you | [](tool:validate-signature-pdf) |

::: tip The E-Sign tab
The **E-Sign** panel tab on the left lists all the signing tools together, so
you don't have to search for them.
:::

## In this chapter

{{chapter-pages}}
