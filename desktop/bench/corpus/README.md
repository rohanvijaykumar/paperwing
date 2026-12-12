# Test corpus

A generator for a folder of test PDFs of every kind (plus non-PDF inputs for
the convert-to-PDF tools), with an `INDEX.md` that lists every file, what is in
it, which tools it exercises and its passwords, and a `manifest.json` that the
verifier checks. Everything is fictional (555 phone numbers, example.com
addresses, test card numbers) and generated locally: no downloads.

The generated files are not committed. Build them wherever you like.

## Build

```sh
cd desktop
npx electron bench/corpus/make-corpus.mjs D:/path/to/test-pdfs            # everything (about 2 minutes, ~200 MB)
npx electron bench/corpus/make-corpus.mjs D:/path/to/test-pdfs forms security   # rebuild only some sections
```

The output folder can also come from `PW_CORPUS` instead of the first
argument. Rebuilding a section deletes and rewrites that section's folder (only
folders named after sections are touched) and keeps the other sections'
manifest entries. Electron windows stay hidden. Output is deterministic apart
from timestamps inside signatures, Chromium's IDs and encryption salts.

Some sections reuse files from others (structure reads `documents/` and
`basic/`, security and signatures read `forms/`), so build those first, or
build everything.

## Verify

```sh
node bench/corpus/verify-corpus.mjs D:/path/to/test-pdfs [section ...]
VERBOSE=1 node bench/corpus/verify-corpus.mjs D:/path/to/test-pdfs   # print every check
```

The verifier opens every file with pdf.js (and pdf-lib where useful) and checks
what the manifest promises: page counts, page labels, text present or absent
per page, word counts, bookmarks, links, annotations, form fields, JavaScript,
attachments, passwords (fails without, opens with), encryption, permissions,
signature fields and whether each signature's digest still matches its byte
range (so tampered files must fail and valid ones pass), revision counts, and
file signatures for non-PDF inputs. Damaged files under `broken/` are reported,
not failed: the note says whether pdf.js opens them.

## Sections

| Folder               | What for                                                                                                                                |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| basic                | Page sizes, orientations, rotation, page boxes, page labels, fonts, PDF versions, blank pages                                           |
| documents            | Realistic documents: invoice, résumé, contract, report, newsletter, paper, slides, statement, receipt, certificate                      |
| text-and-search      | Find and redact: PII, card numbers, dates, ligatures, hyphenation, scripts, word counts, hidden-text traps (answer key in `ANSWERS.md`) |
| large                | A 500+ page book, a 2000-page file, a ~90 MB image file, heavy vector pages                                                             |
| links-and-navigation | Every link and action type, named destinations, deep Unicode bookmarks                                                                  |
| annotations          | Every annotation type, replies, flags, missing appearances, attachments, a portfolio                                                    |
| forms                | Every field type, filled and flattened copies, FDF/XFDF/XML data, calculations, tab order                                               |
| security             | Open and permission passwords, AES/RC4, Unicode and long passwords                                                                      |
| signatures           | Test digital IDs, valid/tampered/expired/certified/two-signature files, empty signature fields                                          |
| scanned              | Image-only scans: skewed, rotated, noisy, low contrast, 1-bit, handwriting, already OCR'd                                               |
| images-and-graphics  | Image kinds, colour spaces, transparency, gradients, patterns, vector art                                                               |
| structure            | Metadata, JavaScript, layers, PDF/A, tagged vs untagged, revisions, xref forms, linearized, viewer preferences, a bloated file          |
| compare              | Contract v1/v2 with listed differences, identical re-save, reflowed copy, floor plan revisions (`CHANGES.md`)                           |
| merge-split          | Chapter files, bookmarked sections, numbered pages, duplicates, blanks, shuffled pages, duplex halves                                   |
| broken               | Truncated, bad xref, bad startxref, junk before/after, corrupt streams, loops, zero bytes, renamed non-PDFs                             |
| batch                | Nested folder of small PDFs with awkward names, a locked, a damaged and an already-compressed file                                      |
| convert-inputs       | Images, text, Markdown, HTML, CSV/JSON/XML, XLSX/XLS/ODS, minimal DOCX/ODT/ODP, RTF, EML, EPUB, FB2, CBZ, PSD                           |

## Using it from a bench

Benches can read the corpus location from `PW_CORPUS` and skip when it is not
set, for example:

```js
const corpus = process.env.PW_CORPUS;
if (!corpus) return skip('set PW_CORPUS to a built test corpus');
const manifest = JSON.parse(
  readFileSync(join(corpus, 'manifest.json'), 'utf8')
);
const forms = manifest.entries.filter((e) => e.section === 'forms');
```

Each manifest entry has `file`, `section`, `desc`, `tools`, `expect` (what the
verifier checks), `size`, `pages` and, where relevant, `password` and
`ownerPassword`.

## Layout

- `make-corpus.mjs`: entry point; `sections/*.mjs`: one builder per folder.
- `lib/`: shared helpers (pdf-lib low-level helpers, Chromium printing and a
  hidden canvas window for generated photos/scans/signatures, qpdf and
  Ghostscript WebAssembly, small image-format writers, INDEX.md writer).
- `verify-corpus.mjs`: the checker (plain Node).

## Not included

No RFC 3161 timestamped signatures (needs a network timestamp authority), no
JPEG 2000 / JBIG2 / CCITT images (no encoders), no XFA forms, no CMYK or
progressive JPEGs, no PPTX/DOC/HEIC and other formats without a local writer
(see `convert-inputs/NOT-INCLUDED.md`). The PDF/A file is made with the app's
Ghostscript recipe but has not been through a validator.
