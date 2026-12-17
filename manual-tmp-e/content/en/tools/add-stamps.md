---
title: "Add stamps"
summary: "Stamp APPROVED, PAID, DRAFT and other marks on your pages where you click, or make your own stamp with your name and the date."
tools: [add-stamps]
keywords: [stamp, rubber stamp, approved, paid, draft, received, void, urgent, custom stamp, image stamp, logo stamp, date stamp]
options:
  username: "The name a stamp you make shows. In Add stamps you type it in **Create stamp…** ▸ **Name**, with **Name** ticked under **Add**. Empty shows Unknown User."
---

Add stamps puts a picture stamp on the page wherever you click, like an
office rubber stamp. Paperwing has twelve ready-made stamps (Approved, Paid,
Draft, Received, Void and more), and you can make your own with your text,
colours, name and the date, or use a picture such as a signature or a logo.

## When to use it

- Mark an invoice as PAID or a form as RECEIVED.
- Show that a document is a DRAFT, or that it's been APPROVED or VERIFIED.
- Add a stamp with your name and today's date to show who checked a page and
  when.
- Put your company seal or a scanned stamp picture on a page.

## How to use it

1. Open the PDF.
2. Choose **Add stamps** in the **Edit** panel tab, or in **All tools** ▸
   **Edit**. The stamp picker opens.
3. Click a stamp, in the picker or under **Stamps** in the left panel.
4. Click the page where it should go. Click again to put down another copy, as
   often as you like.
5. Press {{kbd Esc}} to stop stamping.
6. Each stamp goes into the document as you place it, as one step that **Undo**
   {{key undo}} takes back. Save the document with **Save** {{key save}}.

{{shot tool-add-stamps | Add stamps, with the stamp picker open over the page.}}

To move or resize a stamp afterwards, click **Select** in the floating toolbar,
click the stamp and drag it or its handles. Press {{kbd Delete}} to remove it.
A stamp is a markup, so it also shows in the **Comments** panel and its look
can be changed in **Annotation style**.

### Make your own stamp

1. Click **Create stamp…** in the left panel or the picker.
2. Type the stamp's **Text**, and pick its **Text colour**, **Style** and
   **Font**.
3. Pick a **Background** and a **Border** colour (or none) and a **Border
   style**.
4. Under **Add**, tick **Name** and **Date** to add a second, smaller line with
   your name and the date or time. Type your **Name** and pick a **Date format**.
5. Type any **Extra text** for the second line.
6. Check the preview at the top, then click **OK**. Your stamp is picked, ready
   to place.

### Use a picture as a stamp

1. Click **Upload image…** in the left panel or the picker.
2. Choose a PNG, JPEG or BMP file under 5 MB.
3. Click the page to place it.

Stamps you make or upload are listed under **Your stamps** (and in the picker's
**Custom** tab) until you close Paperwing.

## Options

The left panel shows every stamp: the twelve under **Stamps**, and yours under
**Your stamps**, with **Create stamp…** and **Upload image…**. The floating
toolbar's **Stamp** button opens the picker with the same stamps, in **Default**
and **Custom** tabs. **Create stamp…** has these settings:

| Option | Default | What it does |
| --- | --- | --- |
| **Text** | Draft | The stamp's main words. |
| **Text colour** | White | The colour of the words. |
| **Style** | None | **Bold**, **Italic**, **Underline** and **Strikethrough**. |
| **Font** | Arial | The typeface, from common fonts and three Chinese fonts. |
| **Background** | Green | The fill colour of the stamp, or none. |
| **Border** | None | The colour of the line round the stamp, or none. |
| **Border style** | **Solid** | A **Solid** or **Dashed** border line. |
| **Add** | **Name** and **Date** on | Adds a second line with your name and the date. |
| **Name** | Empty | The name on the second line. Empty shows Unknown User. |
| **Date format** | YYYY-MM-DD | How the date (or time) is written, for example 2026-12-17, 17/12/2026, 14:30 or a date and time. |
| **Extra text** | Empty | More words on the second line, after the name and date. |

The tool's settings, as read from its panel:

{{options}}

## Limits

- A stamp is placed at most about 4.2 cm (120 points) on its longer side. Drag a
  handle to make it bigger.
- A stamp is a picture: its words can't be searched or edited. To change one,
  delete it and make a new stamp.
- Stamps you make or upload aren't kept after you close Paperwing. Make them
  again, or keep the picture file to upload.
- Uploaded pictures must be PNG, JPEG or BMP and under 5 MB; large pictures are
  reduced to 800 pixels on their longer side.
- The date is the date you make the stamp, not the date you place it.
- Stamps are markups. [Remove annotations](tool:remove-annotations) or
  [Flatten](tool:flatten-pdf) affect them like any other.

## Tips

- The quick **Stamp** tool {{key toolStamp}} in the floating toolbar works on
  any document, without opening this tool.
- To make a stamp that can't be moved or deleted, place it, then use
  [](tool:flatten-pdf).
- For a stamp in the same place on every page, [](tool:add-watermark) with an
  image is quicker.

## Related tools

- [](tool:add-watermark): text or a logo on every page at once.
- [](tool:sign-pdf): sign the document with your handwriting or initials.
- [Markups](page:comments/markup): highlights, drawings and other marks.
- [](tool:flatten-pdf): make stamps part of the page.
