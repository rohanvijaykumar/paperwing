---
title: Digital IDs
summary: What a Digital ID is, where Paperwing finds yours (Windows, the macOS Keychain, smart cards, USB tokens and ID files), and how to make one of your own.
keywords: [digital id, certificate, certificates, pfx, p12, pem, smart card, usb token, token, keychain, certificate store, self-signed, private key, pin, x.509, pkcs#12, create certificate]
---

To make a digital signature with [](tool:digital-sign-pdf) you need a
[Digital ID](glossary:digital-id). This page explains what one is, where
Paperwing looks for yours, and how to get one if you don't have one yet.

## What a Digital ID is

A Digital ID has two parts:

- A [certificate](glossary:certificate): your name (and often your email
  address and organization), who issued it, and the dates it's valid. The
  certificate goes into every PDF you sign, so anyone can see who signed. It
  isn't secret. (Certificates follow a standard called X.509.)
- A [private key](glossary:private-key): the secret half that makes the
  signature. Whoever has it can sign as you, so it's protected by a password or
  a PIN, or kept on a card that never lets it out.

Most Digital IDs are issued by a [certificate authority](glossary:certificate-authority):
a company or government office that checks who you are before it issues the
ID. Your employer, your country's ID card, or a paid service may give you one.
You can also make your own, but then nobody has checked who you are (see
[Creating your own Digital ID](#create)).

::: privacy Your private key stays put
Paperwing never copies your private key. A Digital ID installed on your
computer, smart card or token signs through Windows or macOS itself:
Paperwing hands the system a fingerprint of the document, and gets the
signature back. A key from an ID file is read into memory while Paperwing
runs, used there, and never saved anywhere.
:::

## Where Paperwing finds your Digital IDs

When you sign, the **Sign with a Digital ID** dialog lists every Digital ID
Paperwing finds. A badge beside each one says where it is.

| Badge | Where it is |
| --- | --- |
| **Windows** | In your personal certificates in Windows (and the computer's own, if you can read them). IDs your organization installs for you are usually here. |
| **Keychain** | In the macOS Keychain. |
| **Smart card** | On a smart card in a card reader, or an ID card. |
| **USB token** | On a USB security key or token that keeps its key on the device. |
| **File** | In a Digital ID file you added (see below). |

### Smart cards and USB tokens

Insert the card or token before you sign, and install the driver or software
its issuer gives you, so that Windows or macOS can see it. If it isn't listed,
insert it and click **Refresh**.

When you sign, Windows or macOS asks for the card's PIN in its own window.
Paperwing never sees the PIN. If you type it wrong too many times, the card
locks itself: contact whoever issued it.

### Digital ID files (.pfx, .p12, .pem)

A Digital ID can also be a file, protected by a password. The usual kind ends
in .pfx or .p12 (a format called PKCS#12). Paperwing also reads .pem
files; if the certificate and the key are in separate files, choose them
together.

To use a file:

1. In the **Sign with a Digital ID** dialog, click **Configure new Digital
   ID…**.
2. Choose **Use a Digital ID from a file** and click **Continue**.
3. Choose the file (and its key file, if separate), enter its **Password** and
   click **Add**.

The ID is listed with a **File** badge until you quit Paperwing. Next time,
add the file again: Paperwing doesn't keep your key or password.

::: linux
On Linux, Paperwing can't use Digital IDs installed on the computer, smart
cards or tokens. Sign with a Digital ID file instead: export your ID as a
.pfx or .p12 file, or create one (below).
:::

## Which IDs can sign

By default the list shows only the IDs that can sign documents. Turn on
**Show all certificates** to see the others, greyed out, each with the reason
it can't sign:

- Its private key isn't on this computer (you have only the certificate).
- It's meant only for encryption, logging in or websites, not for signing.
- It has expired, or isn't valid yet.
- It uses a kind of key Paperwing can't sign with yet. RSA keys and the
  common elliptic-curve keys (P-256, P-384 and P-521) work.

Select an ID and click **View details** to see everything about it: who it's
issued to and by, the dates it's valid, what it's intended for, where it's
stored, and its fingerprints.

## Creating your own Digital ID {#create}

If you don't have a Digital ID, you can make one in Paperwing. It's a
[self-signed](glossary:self-signed) ID: you vouch for yourself, nobody else.
That's fine for practice, for your own records, or among people who know and
trust each other. Others can't confirm it's really yours, so their apps show
your signature as "identity not verified". For signatures that strangers,
businesses or courts rely on, get an ID from a certificate authority.

1. Open [](tool:digital-sign-pdf), click **Digitally sign** and draw a box on
   the page.
2. In the **Sign with a Digital ID** dialog, click **Configure new Digital
   ID…**.
3. Choose **Create a new Digital ID** and click **Continue**.
4. Fill in your **Name** (needed), and if you like your **Email address**,
   **Organization**, **Organizational unit** and **Country or region** (a
   two-letter code such as GB or US).
5. Leave **Key algorithm** on **2048-bit RSA**, which works almost everywhere,
   or choose **256-bit ECDSA (P-256)** for a smaller signature.
6. Choose a **Password** of at least 6 characters, type it again in
   **Confirm password**, and click **Save…**.
7. Choose where to save the new .pfx file. It's added to the list, ready to
   sign with.

The new ID is valid for five years. Keep the file and its password safe: with
both, anyone can sign as you. If you lose either, the ID can't be recovered;
create a new one.

## Problems

| What you see | What to do |
| --- | --- |
| "No Digital IDs were found on this computer." | Insert your smart card or token and click **Refresh**, use an ID file, or create a new ID. |
| "Wrong PIN. Try again." | Type the card's PIN again, carefully. |
| "Your card is locked." | Too many wrong PINs. Contact whoever issued the card. |
| "Insert your card and select Refresh." | The card was taken out. Put it back and click **Refresh**. |
| "The password is incorrect." | Check the ID file's password. |
| "There's no private key in this file" | The file has only the certificate. Export the ID again with its private key, or choose the key file together with it. |
| "Paperwing's certificate helper is missing." | Reinstall Paperwing (Windows and macOS). |
| "Your certificate has been revoked" | Whoever issued your ID has cancelled it. Ask them for a new one. |

## Related pages

- [](tool:digital-sign-pdf): sign with your Digital ID.
- [](tool:validate-signature-pdf): check signatures, and choose whose
  certificates you trust.
- [Signing](page:signing/index): the two kinds of signing.
