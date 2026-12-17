---
title: "Frequently asked questions"
summary: "Short answers about price, accounts, offline use, scanners, smart cards, redaction, safety, the licence and more."
keywords: [faq, questions, free, cost, price, account, sign in, offline, internet, scanner, smart card, usb token, redaction, libreoffice, safe, virus, unsigned, open source, licence, license, agpl, download, language, feedback, contact]
---

## Is Paperwing really free?

Yes. Every feature is free, for everyone. There's no trial, no paid version, no
adverts and no sign-in.

## Do I need an account?

No. Paperwing has no accounts. You don't even need one to
[report a problem](page:help/report-problem).

## Does it work offline?

Yes. Everything you do to your documents happens on your computer. A few things
need the internet once: the engine for converting Word, Excel and PowerPoint
files (downloaded the first time you use it), text recognition in languages
other than English, and fonts for some languages. Update checks and problem
reports also go online. [Privacy](page:getting-started/privacy) lists
everything.

## Are my documents uploaded anywhere?

No. Your documents never leave your computer, and Paperwing doesn't track what
you do. See [Privacy](page:getting-started/privacy).

## Which scanners work?

Almost all of them: scanners with a WIA or TWAIN driver on Windows, anything
Image Capture can use on a Mac, anything SANE supports on Linux, and network
scanners that need no driver at all (AirScan, eSCL, Mopria), which are found
automatically or added by their IP address. For a scanner that only works with
its own app, scan there and use **Import from a scanner app**. See
[Scanners](page:scanning/scanners).

## Can I sign with my smart card, USB token or company certificate?

Yes. On Windows and macOS, Paperwing lists the Digital IDs in your computer's
certificate store (the Windows certificate store or the Mac Keychain),
including those on smart cards and USB tokens. The system does the signing, so
the private key never leaves the card or the store. You can also sign with a
Digital ID file (`.pfx` or `.p12`), which is how you sign on Linux, or create
your own. See [Digital IDs](page:signing/digital-ids).

## Does redaction really remove the content?

Yes. [Redacting](tool:redact) deletes the text and pictures under the redaction
from the page; it doesn't just cover them with a black box. To also remove
hidden information, such as the author's name, use [](tool:sanitize-pdf).

## Do I need to install LibreOffice to convert Office files?

No. The first time you convert a Word, Excel or PowerPoint file, Paperwing
downloads the engine it needs once (about 75 MB) and checks that it arrived
unchanged. It's left out of the installer only to keep the download small.

## Why does Windows or macOS warn me when I first open it? Is it safe?

Paperwing isn't code-signed yet, and Windows and macOS warn about every app
that isn't, the first time you open it. The warning doesn't mean something is
wrong. Paperwing is open source, so anyone can read all of its code, and you
can even build it yourself. The install pages show how to get past the
warning: [Windows](page:getting-started/install-windows),
[macOS](page:getting-started/install-mac).

## Where can I download Paperwing safely?

Only from [paperwingapp.com](https://paperwingapp.com) and the project's
[GitHub releases](https://github.com/rohanvijaykumar/paperwing/releases).
Paperwing isn't published anywhere else, so a copy from another site may have
been changed.

## Is it open source? What's the licence?

Yes. Paperwing is open source under the GNU Affero General Public License,
version 3 (AGPL-3.0). You can use it for anything, at home or at work, and
read, change and share its code under that licence. The code is on
[GitHub](https://github.com/rohanvijaykumar/paperwing). Paperwing is built on
the BentoPDF project; **About Paperwing** credits it, and **Third-party
notices** lists the other open-source software inside.

## Can I use Paperwing at work?

Yes, it's free for businesses too. IT departments can install it silently for
everyone, and turn off update checks and problem reports with
[policies](page:admin/policies). See [For organizations](page:admin/index).

## Which languages does Paperwing come in?

The interface is in English. Paperwing works with documents in any language,
recognizes text in many languages, and can edit text in scripts such as Arabic,
Hindi and Thai.

## Which computers does it run on?

Windows 10 and 11 (64-bit), macOS 12 Monterey or later (Apple silicon and
Intel), and 64-bit Linux (Intel/AMD and ARM). See the install pages for
[Windows](page:getting-started/install-windows),
[macOS](page:getting-started/install-mac) and
[Linux](page:getting-started/install-linux).

## Can I run it without installing?

On Windows, yes: use the portable version. See
[Portable mode](page:getting-started/portable). On Linux, the AppImage runs
without installing.

## How do I suggest a feature or give feedback?

Choose **Help ▸ Suggest a feature…** or **Help ▸ Report a problem…**. Your
message is posted on Paperwing's GitHub page for you, with no account needed,
and **Help ▸ My reports** shows what becomes of it. See
[Reporting a problem](page:help/report-problem).

## How do I keep Paperwing up to date?

Paperwing tells you when there's a new version. The Windows installer and the
Linux AppImage update themselves when you choose **Update**. See
[Updates](page:getting-started/updates).
