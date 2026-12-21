---
title: OCR PDF
summary: Recognize the text in a scanned PDF so you can search, select and copy it, while the pages look exactly the same.
tools: [ocr-pdf]
keywords: [OCR, text recognition, searchable PDF, make searchable, scanned PDF, copy text from scan, recognize text, image to text, extract text from scan, Tesseract, languages]
options:
  languages: The languages the text is written in. Pick every language that appears in the document, but no more, since each extra one slows recognition and can cause misreadings. English is chosen to start with and works offline; any other language is downloaded the first time you use it.
  resolution: How sharp the picture of each page is when Paperwing reads it. **High (288 DPI)** suits most scans. Try **Ultra (384 DPI)** for small print; **Standard (192 DPI)** is faster.
  binarize: Turns each page into pure black and white before reading it. It can help with clean, evenly lit scans of printed text; leave it off for grey, coloured or uneven pages, where it can wipe out faint letters.
  embedFullFonts: The invisible text uses a font stored in the file. Normally only the letters used are stored. Tick this to store the whole font, which makes the file larger but lets more PDF apps search and copy the text correctly.
  preset: Limits recognition to a set of characters, so lookalikes aren't confused (a zero read as the letter O, for example). **Letters and numbers**, **Numbers and currency**, **Letters only**, **Numbers only**, **Invoice or receipt** and **Forms** fill in **Allowed characters** for you; **Custom** lets you type your own; **All** recognizes every character.
  redoTextPages: Off at first, so pages that already have text (typed text, or text from an earlier OCR) are left as they are and only scanned pages are read. Tick it to read those pages too, for example when their earlier OCR text is poor. Their old text stays, so the words may then be in the file twice.
  whitelist: The characters recognition may use. A **Characters** choice fills it in (read-only); with **All** or **Custom** you can type your own. Leave it blank to recognize every character.
---

**OCR PDF** finds the text in scanned pages and makes it searchable and
selectable. A scanned page is only a picture of text: you can read it, but
you can't search it, select a sentence or copy it.
[OCR](glossary:ocr) (text recognition) reads the picture, works out each
word and where it sits, and lays the words over the page as an invisible
[text layer](glossary:text-layer). The page looks exactly the same, but now
Find finds its words, you can select and copy them, and read aloud can read
them.

{{diagram ocr-flow | OCR adds an invisible text layer over the picture of each page.}}

## When to use it

- Find says nothing was found in a document you can plainly read.
- You can't select text in a scanned PDF to copy it into an email.
- You're keeping scans and want to search them later.
- A screen reader or read aloud can't read a scanned document.

## How to use it

1. Open the scanned PDF.
2. Choose **OCR PDF** in **All tools** (under **Organize & manage**), or
   **Scan & OCR ▸ Select a file**, or search for "OCR".
3. Choose the **Languages** of the text. English is chosen to start with.
4. Click **Start OCR**. Paperwing reads each page that has no text yet; this
   takes a few seconds a page. Pages that already have text are skipped, and
   the message at the end says how many ("Recognised text. Skipped 2 pages
   that already have text").
5. The text is added to the open document, which keeps its bookmarks, form
   fields, links and properties. The text that was found also
   shows in the panel under **Recognised text**, where you can copy it, or
   save it as a text file.
6. Check it, for example with **Find text** {{key find}}. **Undo**
   {{key undo}} takes it back. Save the document with **Save** {{key save}}.

{{shot tool-ocr-pdf | OCR PDF beside the document, with the languages to recognize.}}

::: privacy Your pages stay on your computer
Text recognition runs inside Paperwing. Nothing is uploaded. The only thing
downloaded is the language data for a language other than English, the
first time you choose it.
:::

## Options

Most documents need only **Languages**. **More options** holds the rest.

{{options}}

## Limits

- Recognition is good with clear, printed text. Handwriting, very small or
  faint print, decorative fonts, and text on busy backgrounds are often
  misread or missed. It can't be perfect: check important numbers.
- Pages that already have text are skipped, so running OCR twice, or on a
  document that's partly typed, doesn't add the text again. A page with only
  a few characters on it (fewer than 20, such as a page number on a scan) counts
  as having no text and is read. So does a scan with only a stamp, a Bates
  number, a header or a footer typed on it; that typed text is kept as it is
  and isn't added a second time.
  When every page already has text, nothing is added and the message says
  "Every page already has text, so no text was added".
- The picture of the page isn't changed: OCR doesn't straighten or clean up
  pages. Do that first with [](tool:enhance-scan) or [](tool:deskew-pdf).
- Languages other than English need an internet connection the first time.
- Pages turned sideways or upside down are read poorly. Turn them the right
  way up first with [](tool:rotate-pdf).

## Tips

- Clean up first: straight, white pages are read much better than grey,
  crooked ones. [Enhance scanned pages](tool:enhance-scan) does both.
- For a document in two languages, tick both, such as English and French.
- To recognize text while you scan, tick **Recognize text (OCR)** in the
  [scan window](tool:scanner).
- To make many scanned files searchable, use the built-in batch action
  [Optimize scanned documents](page:workflows/built-in-actions#optimize-scanned-documents).

## Related tools

- [](tool:scan-ocr): scan and recognize in one go.
- [](tool:enhance-scan): clean up pages before recognizing them.
- [](tool:deskew-pdf): straighten crooked pages.
- [](tool:compress-pdf): make the file smaller afterwards.
