---
title: "Validate signatures"
summary: "Check the digital signatures and timestamps in a PDF, and see in plain words whether you can rely on them."
tools: [validate-signature-pdf]
keywords: [verify signature, check signature, validate, signature valid, signature invalid, trusted, certificate, signed by, tampered, changed after signing, timestamp check]
options:
  certificate: Your organization's own root certificate (a .pem, .crt, .cer or .der file). Signatures whose certificates lead back to it show as trusted.
  systemTrust:
    text: Trusts the root certificates your computer already trusts (Windows' certificate store, or the macOS Keychain), so signatures from well-known certificate authorities, and from your organization if its certificate is installed, show as trusted. Any root certificate added to the computer counts, so turn it on only if you trust them all.
    when: Under **More options**.
---

Validate signatures checks every [digital signature](glossary:digital-signature)
and document [timestamp](glossary:timestamp) in the open PDF. For each one it
tells you who signed and when, whether the document has changed since, and
whether the signer's [certificate](glossary:certificate) leads to one you
trust. It explains each result in plain words, with what to do about it.

## When to use it

- You received a signed contract, certificate or official letter and want to
  know it's genuine and unchanged.
- You signed a document and want to check the signature came out right.
- Someone says a document was timestamped and you want to see when.

## How to use it

1. Open the signed PDF. Don't change it first: checking works on the file
   exactly as it was saved.
2. Choose **Validate signatures** in the **E-Sign** panel tab, or in **All tools**. It's also in the bar that [](tool:digital-sign-pdf) opens.
3. The check starts by itself. The results show in the panel: how many
   signatures were found and how many are valid, then a card for each
   signature and each document timestamp.
4. To check again (after changing the trust options, for example), click
   **Check signatures**.

Validate signatures only reads the document; it doesn't change it.

{{shot validate | Validate signatures showing a valid signature, with who signed, when, and the certificate's dates.}}

### What each card shows

Each signature's card shows its result in words, then **Signed By**,
**Issuer** (who issued the certificate), **Signed On**, the certificate's
**Valid From** and **Valid Until** dates, and the **Reason** and **Location**
if the signer gave them. A badge says how much of the document it covers.
**Technical Details** shows the certificate's serial number and the methods
used.

## What the results mean

| Result | What it means | What to do |
| --- | --- | --- |
| **Valid Signature** | Nothing has changed since it was signed, and the signer's certificate leads to a certificate you trust. | You can rely on it. |
| **Signature Intact: Signer Identity Not Verified** | Nothing has changed since it was signed, but Paperwing can't confirm who issued the certificate, because it doesn't lead to a certificate you trust. | Turn on **Trust the root certificates on this computer**, or add your organization's certificate, and check again. |
| **Self-Signed: Signer Identity Not Verified** | Nothing has changed, but the signer made the certificate themselves, so anyone could make one with that name. | Trust it only if you know the certificate is theirs, for example by comparing its fingerprint with them. |
| **Changed after signing** | What was signed is intact, but something was added or changed afterwards (the card says what). What you see isn't exactly what was signed. | Ask whether the changes were expected. |
| **Invalid: the document was changed after it was signed** | The signed content no longer matches the signature: the file was altered or damaged. | Don't rely on it. Ask the sender for the original. |
| **Invalid signature** | The signature doesn't check out. | Don't rely on it. |
| **Certificate Expired** | Nothing has changed, but the certificate had expired (or wasn't valid yet) when it was signed, or has expired and there's no timestamp to prove it was signed before then. | Ask the signer to sign again with a current certificate. |
| **Insecure Digest (MD5 / SHA-1)** | It was made with an old method that can be forged. | Ask the signer to sign again with a current app. |
| **Signature valid, timestamp not** | The signature is fine, but its timestamp can't be relied on. | The signing time may not be proven. |
| **Couldn't check this signature** | It uses a kind of signature Paperwing can't check yet. | Check it in another app that checks signatures. |

Document timestamps have their own results: **Valid timestamp**, **Timestamp intact: authority not verified** (the timestamp server's certificate doesn't
lead to one you trust), **Changed after the timestamp** and **Invalid timestamp**.

Notes under a result add more: when it was timestamped and by whom, that more
signatures or timestamps were added after it (which is normal when several
people sign), or that the certificate has expired since but the timestamp
proves it was valid when signed.

::: note "Not verified" isn't "fake"
By default Paperwing trusts no certificate authority at all, so signatures
from real, paid certificates show as **Signature Intact: Signer Identity Not Verified** until you tell Paperwing whom to trust. "Intact" is the important
part: the document hasn't changed.
:::

## Choosing whom to trust

A certificate is trusted when it leads back, through its issuers, to a
[root certificate](glossary:root-certificate) you trust. You can choose two
ways:

- **Trusted certificate (optional)**: choose your organization's own root
  certificate file. Use this when your company issues its own certificates.
- **Trust the root certificates on this computer** (under **More options**):
  trusts what Windows or macOS already trusts, which includes the well-known
  certificate authorities. Paperwing remembers this choice.

## Options

{{options}}

## Limits

- Paperwing doesn't ask the certificate authority whether a certificate has
  been revoked (cancelled) since it was issued. If that matters, check with
  the signer's organization.
- On Linux, **Trust the root certificates on this computer** has no effect
  yet, because Paperwing can't read the system's certificates there. Choose a
  **Trusted certificate (optional)** instead.
- A document with unsaved changes is checked as it is now, which breaks its
  signatures. Close it without saving and open it again to check the
  original.
- Fill & Sign signatures are pictures, not digital signatures: Validate
  signatures doesn't find them.
- Some rare kinds of signature can't be checked yet; their card says so.

## Tips

- Turn on **Trust the root certificates on this computer** once, and most
  signatures from businesses and governments show as **Valid Signature**.
- A **Changed after signing** result is normal for a form signed by one
  person and then filled in by another. Read what changed before you decide.
- Use it right after you sign with [](tool:digital-sign-pdf) to check your
  own signature.

## Related tools

- [](tool:digital-sign-pdf): sign a PDF with your Digital ID.
- [](tool:timestamp-pdf): add a timestamp.
- [Digital IDs](page:signing/digital-ids): certificates explained.
