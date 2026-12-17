---
title: "Markdown to PDF"
summary: "Write or open Markdown, see the finished page as you type, and export it as a PDF with headings, tables, code, maths and diagrams."
tools: [markdown-to-pdf]
keywords: [markdown, md, readme, notes, github markdown, commonmark, code highlighting, math, katex, mermaid, diagram, table of contents, write a document]
---

Markdown to PDF is a small writing tool. Markdown is plain text with a few
marks for formatting: `# Heading`, `**bold**`, `- list item`. Type or open
Markdown on the left of the document area, see it laid out as an A4 page on
the right, and export it as a PDF.

The Default preset understands a lot more than plain Markdown: tables, task
lists, footnotes, emoji, code with colours, maths and diagrams (see
[What you can write](#what-you-can-write)).

## When to use it

- You keep notes or documentation in Markdown (a README, meeting notes) and
  want to share them as a PDF.
- You want a nicely formatted document quickly, without a word processor.
- You need a PDF with code samples, formulas or a simple diagram.

## How to use it

1. Choose **Create ▸ From Markdown** (or [](tool:markdown-to-pdf) in the
   **Convert** panel tab). It opens in a new tab, with the editor and the
   preview side by side.
2. Type in the **Markdown** pane, or click **Open file…** in the left panel to
   load a .md, .markdown or .txt file. The file's text replaces what's in the
   editor.
3. Watch the **Preview** pane: it shows the page as it will be in the PDF.
   Turn on **Sync scroll** to scroll the editor and the preview together.
4. Click **Export PDF** (or press {{kbd Ctrl+S}} while you type).
5. The PDF opens in a new tab. Check it, then save it with **Save as…**
   {{key saveAs}}.

{{shot tool-markdown-to-pdf | The Markdown editor and its preview side by side.}}

Your text is kept: close the tool and open it again, and it's still there.
The first time, the editor shows an example that uses every feature.

### Editing keys

- {{kbd Tab}} inserts two spaces (for indented lists and code).
- To leave the editor with the keyboard, press {{kbd Esc}}, then {{kbd Tab}}.
- {{kbd Ctrl+S}} exports the PDF.
- In the preview, links in the table of contents jump to their heading. Other
  links open in your web browser.

## Options

The left panel has the options. **Preset** decides how the Markdown is read;
the four switches under **Options** only show (and only apply) with the
**Default (GitHub style)** preset.

| Option | Default | What it does |
| --- | --- | --- |
| **Open file…** | | Loads a .md, .markdown or .txt file into the editor, replacing its text. |
| **Preset** | **Default (GitHub style)** | **Default (GitHub style)** reads Markdown the way GitHub does and adds every extra below. **CommonMark (strict)** follows the CommonMark standard only: no tables, task lists, maths or diagrams. **Minimal** keeps only paragraphs and line breaks: everything else stays as typed. |
| **Allow HTML tags** | On | Lets you mix HTML tags (such as `<br>` or `<sub>`) into the Markdown. Unsafe HTML, such as scripts, is always removed. |
| **Line breaks become new lines** | Off | When on, every line break in the editor starts a new line in the PDF. When off (the Markdown way), lines next to each other join into one paragraph; leave an empty line to start a new paragraph. |
| **Turn URLs into links** | On | Web addresses typed as text (like `www.example.com`) become links. |
| **Smart quotes and dashes** | On | Turns straight quotes into curly ones, `--` into a dash and `(c)` into ©. |

**Reset to defaults** at the bottom of the panel puts the options back.

## What you can write {#what-you-can-write}

With the **Default (GitHub style)** preset:

| You type | You get |
| --- | --- |
| `# Title`, `## Section` … | Headings, six levels |
| `**bold**`, `*italic*`, `~~struck~~` | Bold, italic and struck-through text |
| `==marked==`, `++inserted++` | Highlighted and underlined text |
| `H~2~O`, `x^2^` | Subscript and superscript |
| `- item`, `1. item` | Lists |
| `- [ ] to do`, `- [x] done` | Task lists with tick boxes |
| Rows with `\|` between cells, and a `---` line under the first | A table |
| ```` ```python ```` … ```` ``` ```` | A code block, coloured for its language |
| `$E = mc^2$`, `$$ … $$` | Maths formulas, in a line or on their own |
| ```` ```mermaid ```` … ```` ``` ```` | A diagram (flowchart, sequence, Gantt…) drawn from text |
| `[^1]` and `[^1]: Note` | Footnotes, listed at the end |
| `${toc}` or `[[toc]]` on its own line | A table of contents of the headings, with links |
| `:smile:` | An emoji 😄 |
| `*[PDF]: Portable Document Format` | An abbreviation, marked wherever it appears |
| `Term` then `: definition` | A definition list |

## Limits

- The page is always A4 with 16 mm margins, black text on white. Page size,
  margins, fonts and colours can't be changed.
- Each export makes a file called Markdown.pdf. Give it its own name when you
  save it.
- Pictures saved on your computer next to a Markdown file don't show: the
  editor only has the text, not the folder it came from.
- **CommonMark (strict)** and **Minimal** ignore the four options, and have no
  tables, maths, diagrams or code colours.
- The PDF has real, searchable text, but no bookmarks. Add them afterwards with
  [](tool:bookmark) if you need them.

## Tips

- Start from the example the first time you open the tool: it shows each
  feature. Copy what you need, then replace it with your own text.
- Headings never end up alone at the bottom of a page, and code blocks,
  tables and diagrams aren't split if they fit on one page.
- Add page numbers or a header to the exported PDF with [](tool:page-numbers)
  or [](tool:header-footer).

## Related tools

- [](tool:txt-to-pdf): plain text, without formatting.
- [](tool:pdf-to-markdown): the opposite direction, a PDF as Markdown.
- [](tool:header-footer): adds headers and footers to the result.
- [](tool:page-numbers): numbers the pages.
