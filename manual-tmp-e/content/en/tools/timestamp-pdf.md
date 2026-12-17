---
title: "Add a timestamp"
summary: "Prove that a PDF existed, exactly as it is, at a certain date and time, with a trusted timestamp from the internet."
tools: [timestamp-pdf]
keywords: [timestamp, time stamp, date proof, proof of existence, tsa, timestamp server, timestamp authority, rfc 3161, document timestamp, long-term validation]
options:
  server: The timestamp server that vouches for the time. Any of the listed public servers works and is free. **Custom server…** uses your organization's own.
  customUrl: The address of your organization's timestamp server, such as https://timestamp.example.com. If you leave out https://, Paperwing adds it.
  username: The username for a server that asks for a login. Leave it empty if it doesn't.
  password:
    text: The password for the server's login. Leave it empty to use the one Paperwing remembered.
    when: Shown when **Server** is **Custom server…** and a **Username** is filled in.
  rememberPassword:
    text: Keeps the password on this computer, encrypted by Windows, macOS or Linux, so you don't type it each time. It's never put in the document. Turn it off to forget it.
    when: Shown when **Server** is **Custom server…** and a **Username** is filled in.
  allowHttp:
    text: Lets Paperwing send the login to a server whose address starts with http://. That isn't encrypted, so anyone on the network could read the password. Use the server's https:// address if it has one.
    when: Shown when there's a **Username** and the **Server address** starts with http://.
---

Add a timestamp asks a trusted [timestamp server](glossary:timestamp-server)
on the internet to confirm the date and time, and adds that confirmation to
the PDF. From then on, anyone can check that the document existed, exactly as
it is now, at that moment, and that nothing has changed since.

You don't need a Digital ID: the timestamp server signs, not you. Paperwing
sends the server only a fingerprint of the document (a short code worked out
from it), never the document itself.

{{diagram timestamp | A fingerprint of the document goes to the timestamp server, which signs it with the exact time. The signed time is added to the PDF.}}

## When to use it

- You want proof that a contract, an invention, a design or a report existed
  on a certain date.
- A signed document should stay checkable for years: a timestamp added after
  the signatures shows they were made while the certificates were still valid.
- You're sending a document and want to be able to show later that it wasn't
  changed after it left you.

## How to use it

1. Open the PDF. If it has unsaved changes, save them first.
2. Choose **Add a timestamp** in the **E-Sign** panel tab, or in **All tools**. It's also in the bar that [](tool:digital-sign-pdf) opens.
3. Leave **Server** as it is, or choose another. For your organization's own
   server, choose **Custom server…** and fill in its address (and login, if it
   has one).
4. Click **Add timestamp**. Paperwing contacts the server, which takes a
   moment.
5. The timestamp is added to the document. {{key undo}} takes it off again.
6. Save the document with **Save** {{key save}} to keep the timestamp.

To check the timestamp afterwards, use [](tool:validate-signature-pdf). It's
listed as a document timestamp, with the time and who vouched for it.

### A server that needs a login

Some organizations run their own timestamp server and ask for a username and
password. Choose **Custom server…**, fill in the **Server address** and the
**Username**, and the **Password** box appears. Turn on **Remember the password on this computer** if you don't want to type it each time. It's kept
encrypted by your system; if your computer can't encrypt it, Paperwing says
so and forgets it when you quit.

Paperwing sends the login only to that exact address: never to another
server, never to another page on the same server, and never on to an address
the server redirects to. It isn't stored in the document. If the server's
address starts with http://, Paperwing asks you to agree before it sends the
password unencrypted.

If the timestamp fails, Paperwing says why in plain words: the server couldn't
be reached, it wants a login, it didn't accept the login, or it has nothing at
that address.

## Options

The public servers in the **Server** list are all free and need no account.

{{options}}

## Limits

- It needs an internet connection.
- A timestamp proves *when*, not *who*. To prove who approved the document,
  sign it with [](tool:digital-sign-pdf), which can add a timestamp at the
  same time.
- Adding a timestamp to a document with unsaved changes writes the whole
  document anew first. If it was digitally signed, those signatures would no
  longer be valid. Save (or undo) your changes before adding the timestamp.
- Any change after the timestamp (except more signatures and timestamps) shows
  up as a change when the timestamp is checked.
- Whether others trust the timestamp depends on whether their computer trusts
  the server's certificate. The listed public servers are widely trusted.

## Tips

- To keep signatures valid for a long time, add a timestamp after the last
  person has signed.
- Each timestamp you add is kept: adding one every few years keeps a
  document's proof going even as older certificates expire.
- Paperwing remembers the server you chose for next time.

## Related tools

- [](tool:digital-sign-pdf): sign, with a timestamp in the same step.
- [](tool:validate-signature-pdf): check timestamps and signatures.
- [Signing](page:signing/index): signatures and timestamps explained.
