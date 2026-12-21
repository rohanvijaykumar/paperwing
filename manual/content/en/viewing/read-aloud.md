---
title: Read aloud
summary: Have a page, the rest of the document or selected text read out loud by your computer's voices, with each word highlighted as it's read.
keywords: [read aloud, text to speech, tts, speak, voice, listen, narrate, speech, audio, dyslexia, highlight words, speed, volume]
help: [read-aloud]
---

Read aloud reads the document to you with the voices installed on your
computer. The word being read is highlighted on the page, and the page follows
along. You choose the voice, the speed, the volume and the highlight colour.

::: privacy The text stays on your computer
Read aloud uses your computer's own voices (Windows, macOS or Linux speech).
Nothing is sent anywhere to be spoken.
:::

## Start reading

Open the document at the page you want, then:

| To read | Choose (in **Menu**) | Or press |
|---|---|---|
| The page you're on | **Read this page aloud** | {{key readPage}} |
| From this page to the end | **Read aloud to the end** | {{key readToEnd}} |

To read just part of a page, select the text first. The same items then say
**Read the selection aloud** (just the selected text) and **Read aloud from
the selection to the end**. The bar that appears over selected text also has a
read-aloud button, beside the copy button.

Reading starts at the first page with text, and the read-aloud bar appears
over the document.

{{shot read-aloud | Reading aloud: the word being read is highlighted, and the read-aloud bar is at the bottom.}}

## While it reads

- Click a word to read on from there. It works while paused too.
- The page scrolls to keep the word in view, and turns at the end of each
  page. If you scroll away, the page stops following the voice; it catches up
  when the word being read comes back into view.
- Switching to another tab stops the reading.

## The read-aloud bar

From the left:

| Control | What it does |
|---|---|
| {{icon previous}} **Read previous paragraph** | Back to the start of the paragraph being read. Press it again at the start of a paragraph to go back one more, to an earlier page if need be. |
| {{icon pause}} **Pause reading** / {{icon play}} **Go on reading** | Pauses the voice, then goes on from the same word. {{key readPause}} does the same. |
| {{icon next}} **Read next paragraph** | Skips to the next paragraph. After the last one, reading ends. |
| {{icon stop}} **Stop reading** | Stops and closes the bar. {{key readStop}} does the same. |
| The status | “Reading page 3 of 12”, or “Paused” with the page. |
| **Voice** | The voice to read with. Voices are grouped by language, your own language first. |
| **Speed** | From 0.5× (half speed) to 2× (twice as fast). 1× is normal. |
| {{icon volume}} Volume | Click it for a slider from 0 to 100%, and **Mute** (or **Unmute**). |
| **Highlight colour** | **Yellow**, **Green**, **Blue**, **Pink**, **Orange**, **Custom colour…** (any colour), or **No highlight**. |

A new voice, speed or volume takes effect at once, from the word being read.
Paperwing remembers your choices for next time.

While reading, **Menu** shows **Pause reading aloud** (or **Go on reading
aloud**) and **Stop reading aloud** in place of the items that start it.

## Scanned pages

A scanned page is a picture: there's no text in it to read. Paperwing then
says the page has no text to read, with a **Recognize text** button. It opens
[OCR PDF](tool:ocr-pdf), which recognizes the text on the pages. Run it, then
start reading again. A scan with only a stamp or a page number typed on it is
read as far as that text goes, and Paperwing says so, with the same button.

## Voices

Paperwing lists the voices your computer has. To get more, or better ones, add
them in your system's settings, then restart Paperwing:

::: windows Windows
**Settings ▸ Time & language ▸ Speech**: under **Manage voices**, choose
**Add voices**.
:::

::: mac Mac
**System Settings ▸ Accessibility ▸ Spoken Content**: open the
**System voice** list and choose **Manage Voices…**.
:::

::: linux Linux
Paperwing speaks through [speech-dispatcher](glossary:speech-dispatcher).
The .deb and .rpm packages bring it along. If Paperwing says no voices are
installed, install `speech-dispatcher` and a voice such as `espeak-ng` with
your distribution's package manager. On Linux, each language's voice is listed
once, not every variant of it.
:::

## Limits

- Read aloud reads the text in the order the PDF stores it. In some documents,
  such as pages with several columns or text boxes, that order may jump about.
- It reads the page's text, not comments, form fields or the words in
  pictures.
- How natural it sounds depends on the voices installed on your computer.
- If nothing is heard, Paperwing says the voice didn't start. Check your sound
  and speech settings, or choose another voice.
- On Linux, the highlight moves at the voice's measured pace rather than
  word by word as it's spoken, so it can run slightly ahead or behind.

## Tips

- Read aloud works in [read mode](page:viewing/read-mode) and full screen
  too: in full screen it turns the pages for you.
- To listen to a long document while you do something else, press
  {{key readToEnd}} on its first page.
- Slower speeds (0.75×) help with proofreading: you hear words that are
  missing or repeated.
