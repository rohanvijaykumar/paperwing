---
title: "Find text"
summary: "Find a word or phrase in a document, step through every place it appears, and match case or whole words."
keywords: [search, find, look for, word, phrase, ctrl f, find next, find previous, advanced search, case sensitive, whole word, results]
help: [find]
---

Find text searches the open document for a word or phrase. Every place it
appears is listed by page and highlighted on the pages, and you can step from
one to the next.

## Find a word

1. Press {{key find}}, or click {{icon search}} **Find text** on the right
   rail. The **Find text** panel opens beside the document.
2. Type what you're looking for in the box at the top. Paperwing searches every
   page as you type.
3. The panel says how many results it found and lists them by page, each with
   the words around it. Every match is highlighted on the pages.
4. Click a result to go to it. Or step through them with the panel's previous
   and next buttons, {{key findNext}} (**Find next**) and {{key findPrev}}
   (**Find previous**).
5. To close the panel, press {{key find}} again, or click {{icon search}}
   **Find text** on the rail.

{{shot find-bar | A word found: each match is highlighted on the page.}}

## Match case or whole words

Under the search box are two options:

- **Case sensitive**: finds only matches with the same capital and small
  letters. “Paris” then doesn't find “paris”.
- **Whole word**: finds the word only on its own, not inside longer words.
  “art” then doesn't find “start” or “artist”.

Press {{key findAdvanced}} (**Advanced search**) to open the same panel. These
two options are its advanced choices.

{{shot advanced-search | The Find text panel: the search box, its options and the results by page.}}

## Search from the top of the window

The **Find text or tools** box at the top of the window searches the document
too:

1. Click **Find text or tools**, or press {{key palette}}.
2. Type the word.
3. The first line says **Find “…” in document**. Press Enter, or click it.
   The **Find text** panel opens with the results.

The same box also finds tools and commands. See
[Search tools & commands](page:reference/command-search).

## Scanned documents

A scanned page is a picture of a page: there are no letters in it to find.
To make a scan searchable, run [OCR PDF](tool:ocr-pdf) on it first. It
recognizes the text and adds it, invisibly, behind the picture. Then save, and
Find text finds the words. (Documents you scan with Paperwing can be made
searchable as they're scanned: see [Scanning and OCR](page:scanning/index).)

## Limits

- Find text searches the document you're looking at. It doesn't search
  every open document at once, or files you haven't opened.
- Text that's part of a picture (a scan, a screenshot, a logo) can't be found
  until it's recognized with OCR.
- Text that was turned into outlines (shapes), as some print-ready PDFs are,
  can't be found.
- Some PDFs store letters in an unusual way (old or broken font data). Their
  text may look right but not be found.

## Tips

- To black out every place a word appears, such as a name or a number, use
  [Find text & redact](page:security/find-redact).
- Text in comments is listed in the **Comments** panel, not in Find text.
  See [Comments and markup](page:comments/index).
- Search for a short, unusual part of a phrase: it's more likely to match than
  a long one if the line breaks or hyphens in the document differ.
