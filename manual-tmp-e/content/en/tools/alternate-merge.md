---
title: "Alternate & mix pages"
summary: "Combine PDFs by taking one page from each in turn, such as a file of front sides and a file of back sides."
tools: [alternate-merge]
keywords: [alternate, interleave, mix pages, shuffle, collate, fronts and backs, odd and even, zip pages, merge alternately]
options:
  files: "The PDFs to mix, in order: the result takes page 1 of the first file, then page 1 of the second, and so on, then the page 2s. The open document is one of the files and can be moved. You need at least two."
  keepLabels: "Off numbers the result's pages 1, 2, 3… straight through. On keeps each file's own [page labels](glossary:page-label), which then repeat and jump about, so leave it off unless you need them."
---

Alternate & mix pages makes one new PDF from two or more files by taking a
page from each in turn: page 1 of the first file, page 1 of the second, page 2
of the first, page 2 of the second, and so on. When a file runs out of pages,
the others carry on. The result opens in a new, unsaved tab; your files aren't
changed. Bookmarks from the files are kept.

## When to use it

- You scanned the front sides of a stack into one PDF and the back sides into
  another, and need them as front, back, front, back.
- You want to put each page of a translation right after the original page.
- You're mixing questions from one file with answers from another.

## How to use it

1. Open the first PDF (or start with no document open).
2. Choose **Alternate & mix pages** in **All tools ▸ Organize & manage**, or
   search for "alternate".
3. Add the other PDFs under **Files**. The open document is already in the
   list.
4. Put the files in order: the first file gives the first page.
5. Click **Mix pages**.
6. The mixed file opens in a new tab. Check it, then save it with
   **Save as…** {{key saveAs}}.

## Options

{{options}}

## Limits

- Pages are taken one at a time from each file. You can't take two pages from
  one file for every page of another.
- If the back sides were scanned last page first, reverse that file first with
  [Reverse pages](tool:reverse-pages), or use
  [Duplex collate](tool:duplex-collate) on a single file instead.
- Only PDFs can be mixed. A file with a password has to be unlocked first with
  [](tool:unlock-pdf).

## Tips

- If fronts and backs are already in one PDF (all fronts, then all backs),
  [Duplex collate](tool:duplex-collate) is the tool for you.
- To put another PDF's pages between the pages of the open document without
  making a new file, use the **Alternate merge** task in
  [Organize pages](tool:pdf-multi-tool).

## Related tools

- [](tool:duplex-collate): put a two-sided scan in one file in order.
- [](tool:merge-pdf): join files one after another.
- [](tool:reverse-pages): reverse a file's page order first.
