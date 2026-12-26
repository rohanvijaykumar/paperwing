---
title: Preferences
summary: Every setting in Paperwing's Preferences, what it does and its default, including the engine settings for special setups.
keywords: [preferences, settings, options, configure, setup, theme, default zoom, page layout, startup, updates, form scripts, engine settings, pymupdf, ghostscript, coherentpdf]
help: [prefs]
---

Preferences holds the settings that apply to all of Paperwing: its look, how
documents open, the keyboard, what happens at startup, forms and the engines
some tools use. Changes apply at once; there's no button to save them.

Your preferences are kept on your computer, for your user account. There's no
account or cloud sync.

## Open Preferences

- Choose **Menu ▸ Preferences…**.
- Or press {{key prefs}}.
- On a Mac, you can also choose **Paperwing ▸ Preferences…** in the menu bar.

Close it with its close button or Esc.

{{shot preferences | The Preferences dialog.}}

## The settings

{{settings}}

Settings for single tools (a tool's last options, the floating toolbar's
place, read aloud's voice, scanning presets) aren't in Preferences: Paperwing
remembers them where you set them.

## Signatures

The **Signatures** tab is for [Request signature](tool:request-signature):

- **Name** and **Email**: who the person signing sees, and where the signed PDF
  comes back to.
- **Copies of sent requests**: the PDFs you sent, kept on this computer for a year
  to check the signed ones against. The bin button deletes one, **Delete all…**
  deletes them all. A signed PDF can't be checked without its copy.

## Engine settings

At the bottom of Preferences, under **Advanced**, **Engine settings** says
where three helper [engines](glossary:pdf-engine) are loaded from. Some tools
use them:

| Engine | What uses it |
|---|---|
| **PyMuPDF** | PDF to text, Markdown, SVG, Word and Excel; extracting images and tables. |
| **Ghostscript** | PDF to PDF/A (PDF/A-1b, 2b and 3b), and fonts to outlines. |
| **CoherentPDF** | Splitting by bookmarks, editing bookmarks, and metadata. |

Paperwing comes with all three built in, and uses them unless you set your own.
Most people never need to change anything here. It's for special setups, such
as an organization that hosts the engines on its own server.

Each engine shows:

- Its status: **Built in** (the copy that comes with Paperwing), **Custom**
  (an address you saved), or **Not set up**.
- An address box. Empty means the built-in copy; the box shows where that is.
- **Test**: checks that the engine can be loaded from the address you typed,
  and says **Connected** or why it couldn't connect.
- **Recommended**: the engine's public address, with a button to copy it.

### Use your own address

1. Type the address in the engine's box.
2. Click **Test**, and wait for **Connected**.
3. Click **Save**. Paperwing says it saved the engine settings.

To go back to the built-in copy of one engine, empty its box and click
**Save**. To go back for all three, click **Reset to defaults** and confirm
with **Reset**: this also clears the engines Paperwing keeps downloaded.

::: note Licences
PyMuPDF, Ghostscript and CoherentPDF are licensed under AGPL-3.0 or similar
copyleft licences, as the section says.
:::

## Settings an organization locks {#locked}

An organization can set [policies](glossary:policy) on its computers that
switch features off for everyone. In Preferences, a setting a policy has
locked is greyed out and says **Managed by your organization.**

| Policy | What it changes |
|---|---|
| `DisableUpdateChecks` | **Check for updates** is locked off. **Help ▸ Check for updates…** says updates are managed by your organization. |
| `DisableReportProblem` | **Report a problem…**, **Suggest a feature…** and **My reports** are gone from the Help menu, and error messages have no **Report** button. (This isn't a setting in Preferences.) |

See [Policies](page:admin/policies) for how administrators set them.

## Tips

- To start afresh with a document's view, turn off **Reopen documents where I
  left off**: documents then open at the first page, with your
  **Default zoom** and **Page layout**.
- If you press single keys such as H or S by accident, turn off
  **Single-key accelerators**.
- If a form behaves oddly, try it with **Run form scripts** off.
