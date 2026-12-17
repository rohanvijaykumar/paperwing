---
title: "Add page labels"
summary: "Give pages the numbers readers expect, such as i, ii, iii for the front matter and 1, 2, 3 from chapter 1, so page numbers in PDF apps match the printed ones."
tools: [add-page-labels]
keywords: [page labels, page numbering, roman numerals, front matter, logical page numbers, prefix, appendix numbering, A-1, renumber pages]
options:
  rules: "The list of rules. Each rule labels a set of pages; **Add rule** adds another. Where two rules cover the same page, the later one wins."
  rules.pages: "The pages this rule labels, such as `1-4` or `5-`. Blank means every page. You can also write `odd`, `even` and `end` (the last page)."
  rules.style: "How the pages are numbered: **1, 2, 3**; **i, ii, iii**; **I, II, III**; **a, b, c**; **A, B, C**; or **Prefix only** (the prefix alone, with no number, such as \"Cover\")."
  rules.prefix: "Text put before each number, such as `A-` to make A-1, A-2, A-3. Optional."
  rules.start: "The number the first page of the rule gets. 5 with **i, ii, iii** starts at v."
  rules.continue: "When the rule's pages aren't next to each other (`1-3, 7-9`, or `odd`), each run normally starts again at **Start at**. On, the numbering carries on across the gaps: 1, 2, 3, then 4, 5, 6."
  removeExisting: "On, the document's old labels are removed first, so only your rules count. Off, your rules are added to the old labels, and pages your rules don't cover keep theirs."
---

A PDF's pages are numbered 1, 2, 3… by their place in the file. A printed book
often isn't: the title page and contents are numbered i, ii, iii, and page 1 is
where chapter 1 starts. [Page labels](glossary:page-label) tell PDF apps which
number to show for each page. Paperwing shows them under the page thumbnails
and in the page grid of [Organize pages](tool:pdf-multi-tool).

Page labels don't print anything on the pages. To put visible numbers on the
pages, use [Page numbers](tool:page-numbers).

The open document changes; take it back with **Undo** {{key undo}}.

## When to use it

- A book's PDF shows "page 12" where the printed page says 1, which makes
  "go to page 1" confusing.
- You want the front matter numbered i, ii, iii and the rest 1, 2, 3.
- An appendix should be numbered A-1, A-2, A-3.
- You combined several documents and want each part numbered its own way.

## How to use it

Example: a 40-page report with 4 pages of front matter.

1. Open the PDF.
2. Choose **Add page labels** in **All tools ▸ Edit**, or search for "labels".
3. In the first rule, type `1-4` in **Pages** and choose **i, ii, iii** in
   **Style**.
4. Click **Add rule**. In the new rule, type `5-40` (or `5-end`), choose
   **1, 2, 3** and leave **Start at** at 1.
5. Leave **Remove existing labels first** on.
6. Click **Add page labels**.
7. Check the numbers under the [page thumbnails](page:organizing/thumbnails),
   then save with **Save** {{key save}}.

Pages 1 to 4 now show as i to iv, and page 5 as 1.

## Options

{{options}}

## Limits

- Labels are only names for the pages: nothing is drawn on them. Use
  [Page numbers](tool:page-numbers) or [Header & footer](tool:header-footer)
  for numbers you can see and print.
- Some PDF apps ignore page labels and show plain page numbers.
- Paperwing's tools that take page numbers (such as **Pages** boxes) use the
  pages' places in the file, not their labels.

## Tips

- To label only a few pages without touching the rest, turn off **Remove
  existing labels first**.
- The **Page labels** task in [Organize pages](tool:pdf-multi-tool) sets one
  rule at a time and shows a sample of the labels before you apply it.
- When you combine files, [Combine files](tool:merge-pdf) can keep each file's
  labels (**Keep each file's page labels**).

## Related tools

- [](tool:page-numbers): print page numbers on the pages.
- [](tool:pdf-multi-tool): set labels with a preview, in the **Page labels** task.
- [](tool:bates-numbering): number pages for legal documents.
