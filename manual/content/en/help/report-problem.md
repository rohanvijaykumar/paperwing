---
title: Reporting a problem
summary: Tell the maintainer about a problem or suggest a feature from inside Paperwing, with no account, and follow what becomes of it in My reports.
keywords:
  [
    report a problem,
    bug,
    bug report,
    crash,
    freeze,
    feedback,
    suggest a feature,
    feature request,
    question,
    issue,
    github,
    screenshot,
    screen recording,
    my reports,
    reply,
    contact,
    support,
    help,
  ]
help: [report, my-reports#my-reports]
---

Found something that doesn't work, or have an idea? You can tell the
maintainer straight from Paperwing. You don't need an account: your report is
posted on Paperwing's GitHub page for you, where the maintainer works on it.

::: privacy Reports are public
Reports are posted publicly on GitHub, with any screenshots and recordings you
add. Paperwing never sends your documents, their names or where they're kept.
Don't write or show anything private.
:::

## Send a report

1. Choose **Help ▸ Report a problem…**, or **Help ▸ Suggest a feature…** for
   an idea.
2. **What's it about?** Choose the kind of report (see below).
3. **Tell us more.** Write a **Summary**: one line that becomes the report's
   title. Then answer the questions, and add screenshots or a recording if
   they help. Click **Next**.
4. **Check and send.** Look over the preview, untick any details you'd rather
   not send, and click **Send**.

When it's sent, Paperwing says "Sent. Thank you!" with the report's number,
**Copy link** and **Open on GitHub**. It's kept in
[My reports](#my-reports).

{{shot report-problem | Help ▸ Report a problem…}}

### What's it about?

| Choice                         | For                                                                                                                      |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| **Something doesn't work**     | A button, tool or feature misbehaves.                                                                                    |
| **Crash or freeze**            | Paperwing closed, froze or went blank. Also asks **Does it happen again?**                                               |
| **A tool gave a wrong result** | The PDF came out wrong. Also asks **Which tool?**                                                                        |
| **Something looks wrong**      | Layout, text or colours are off. A screenshot helps most here.                                                           |
| **It's slow**                  | Opening, scrolling or a tool takes too long. Also asks **How big is the PDF?**                                           |
| **Printing or scanning**       | A printer or scanner problem. Also asks for the **Printer or scanner model**.                                            |
| **Signing and certificates**   | Digital IDs, signatures, timestamps. Don't attach certificates, Digital ID files or PINs, and cover names on signatures. |
| **Suggest a feature**          | Something Paperwing should do.                                                                                           |
| **Ask a question**             | How do I…?                                                                                                               |
| **Something else**             | Anything that fits nowhere above.                                                                                        |

For a problem, Paperwing asks **What happened?** (what you saw, and what you
expected instead) and **How can we make it happen?** (the steps). For a
feature, it asks **What are you trying to do?** and **How would you like it to work?**.

::: tip Clear steps get problems fixed
"1. Open a PDF with a form. 2. Fill in the date. 3. Save. The date is gone" is
far more useful than "forms don't work". If it only happens with one document,
describe what's special about it (made by which app, how many pages, scanned or
not), since the document itself isn't sent.
:::

## Screenshots and a screen recording

You can add up to 5 screenshots and one recording of up to 60 seconds.

- **Take a screenshot**: set up the Paperwing window as you want to show it,
  then click **Capture**. Only Paperwing's window is captured; menus from the
  system and other windows aren't.
- **Add a picture**: add a picture you already have. You can also paste a
  picture, or drop it onto the report.
- **Record the screen**: records the Paperwing window, with the pointer and
  your clicks, but no sound. A small window with **Stop** floats over the app
  and isn't part of the recording. Afterwards you can **Trim** it to the part
  that matters, **Record again**, or remove it.

After each screenshot, an editor opens so you can hide anything private:

| Tool          | What it does                                                  |
| ------------- | ------------------------------------------------------------- |
| **Box**       | Covers an area with solid black. (It's chosen to start with.) |
| **Blur**      | Blurs an area so it can't be read.                            |
| **Arrow**     | Points at something.                                          |
| **Highlight** | Draws an outline around an area.                              |
| **Crop**      | Keeps only part of the screenshot.                            |

What you cover is burned into the picture; the original is never sent. Click
**Done** when you're finished. To edit a screenshot again later, click **Mark up** on it.

Recordings can't be edited, so close anything private before you record.

## What's sent, and what isn't

On the last step, **Preview** shows the report exactly as it will appear on
GitHub. Under **Included automatically**, Paperwing lists the details it adds
to help find the problem. Untick any you'd rather not send:

- Paperwing's version, and where it was installed from
- your system, and the screen and window size
- the theme and language
- which tool was open, and how many documents
- recent error messages, if there were any

Paperwing never sends your documents, their names or where they are.

### Credit, and your email address

**Want credit if this gets fixed? (optional)** lets you add:

- **Name to credit**: shown on the issue and in the thank-yous.
- **GitHub username**: mentioned on the issue, so you can follow it there.
- **Email**: private. Only the maintainer sees it, to ask about the problem;
  it isn't posted.

Leave them empty to report anonymously. **Remember on this computer** fills
them in next time; **Forget** clears them.

### Is it one of these?

While update checks are on, Paperwing looks for reports with a similar summary
before you send. If one is the same problem, choose it: your report is added
to that issue instead of opening a new one. Otherwise leave **No, it's a new problem** chosen.

## If it can't be sent

- No internet connection: your report is saved and sent as soon as you're
  back online. Until then it's in **My reports**, with **Send now**.
- Another reason, such as reporting being paused or too many reports from
  one computer in a day: Paperwing says why, and keeps your report as a draft.
  **Report on GitHub instead** opens the report on GitHub in your browser,
  filled in, with your pictures in a folder to drag into it. That needs a
  GitHub account.

If you close the report before sending it, Paperwing keeps what you wrote.
Next time, it offers to **Continue** it or **Discard** it.

## My reports

**Help ▸ My reports** lists the reports you've sent from this computer, newest
first, with what became of each one:

| Status                  | Means                                                                        |
| ----------------------- | ---------------------------------------------------------------------------- |
| **Open**                | The maintainer has it and it isn't finished yet.                             |
| **Fixed in …**          | Fixed in that version, which you have.                                       |
| **Fixed, coming in …**  | Fixed, in a version that isn't out yet or that you haven't updated to.       |
| **Closed**              | Closed without a fix (for example, answered, or not a problem in Paperwing). |
| **No longer on GitHub** | The issue was removed.                                                       |

Each report has buttons to open it on GitHub, and to remove it from the list
(it stays on GitHub). Reports waiting to be sent show **Send now** and
**Delete this report**.

Statuses and replies are checked online, so they need **Check for updates**
turned on in **Preferences**. With it off, My reports shows only what you sent.

### Replies from the maintainer

When the maintainer replies to one of your reports, Paperwing tells you ("The
maintainer replied to your report.") with **View**. Until you've read it,
{{icon help}} **Help** at the top right has a blue dot, and **My reports** in
its menu says how many replies are new. In **My reports**, the report shows **New
reply**; open it to read the replies.

Paperwing looks for replies when it starts and about every three hours while
it's open. Opening **My reports** looks right away.

To answer, write in the box under the replies and click **Send** (or press
{{kbd Ctrl+Enter}}). Before anyone has replied, the same box is **Add details**, for anything you've found out since. Your reply is posted on the
report's public page on GitHub, without your name.

When a problem you reported is fixed in the version you have, Paperwing says
so once: "The problem you reported (#…) is fixed in this version. Thank you!"

## When something goes wrong

### An error message

When something fails in a way that may be a problem in Paperwing, the message
has **Report**. It opens Report a problem with **Something doesn't work**
chosen and the error message already in **What happened?**.

### A crash

If Paperwing closed unexpectedly, the next time it starts it asks "Paperwing
closed unexpectedly last time. Report it?" **Report** opens a **Crash or freeze** report. Your unsaved documents come back as well; see
[If Paperwing closes unexpectedly](page:getting-started/open-save#if-paperwing-closes-unexpectedly).

## In an organization

An organization can turn reports off for everyone. **Report a problem…**,
**Suggest a feature…** and **My reports** are then gone from the **Help**
menu, error messages have no **Report** button, and nothing is ever sent. Ask
your IT department how to report problems instead.
