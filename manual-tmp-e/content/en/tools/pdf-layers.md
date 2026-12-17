---
title: "Layers"
summary: "See the layers of a PDF, such as the parts of a technical drawing or a map, show or hide them, and add or delete layers."
tools: [pdf-layers]
keywords: [layers, optional content, OCG, show hide layers, toggle layers, CAD drawing, map layers, add layer, delete layer, sublayer]
---

Some PDFs keep parts of their content on [layers](glossary:layer): the
dimensions of a drawing, the labels of a map, or the text of each language in
a leaflet. Each layer can be shown or hidden as a whole. Layers lists them in
a **Layers** panel on the right, where you show or hide each one, add new
layers and delete layers.

Every change goes straight into the open document as one step you can take
back with **Undo** {{key undo}}, and the page is drawn again so you see the
result. Whether a layer is shown is saved in the file, so it opens that way
next time.

## When to use it

- A drawing is too busy and you want to hide its grid or annotations layer
  before printing.
- A leaflet has a layer per language and you want only one showing.
- You want to check what layers a PDF has.
- You're preparing a PDF and want empty layers to organize it.

## How to use it

1. Open the PDF.
2. Choose **Layers** in **All tools ▸ Organize & manage**, or search for
   "layers". The **Layers** panel opens on the right; the left panel says how
   many layers there are and how many are hidden.
3. Click the {{icon eye}} beside a layer to hide it, or {{icon hide}} to show
   it again. The page changes at once.
4. To show or hide every layer, click **Show all** or **Hide all** in the left
   panel.
5. To add a layer, type its name at the bottom of the Layers panel and click
   **Add layer** (or press {{kbd Enter}}).
6. To add a layer inside another one, click {{icon plus}} on that layer, type
   the name and press {{kbd Enter}} ({{kbd Esc}} cancels).
7. To delete a layer, click {{icon close}} on it, or click it and press
   {{kbd Delete}}.
8. Save the document with **Save** {{key save}}.

## Options

The left panel and the Layers panel have these controls:

| Option | Default | What it does |
|---|---|---|
| **Show the Layers panel** | | Opens the Layers panel again if you closed it. |
| **Show all** | | Shows every layer that isn't locked. One Undo step. |
| **Hide all** | | Hides every layer that isn't locked. One Undo step. |
| {{icon eye}} / {{icon hide}} beside a layer | As saved in the file | Shows or hides that layer on the pages. It stays in the PDF either way. |
| {{icon plus}} on a layer | | Adds a sublayer inside it. |
| {{icon close}} on a layer | | Deletes the layer. There's no question first: **Undo** brings it back. |
| **New layer name** and **Add layer** | Empty | Adds a new layer, shown, at the top level. |

Layers are listed in the PDF's own order, sublayers indented under their
layer. A layer marked {{icon lock}} is locked by the PDF: it can't be shown,
hidden or deleted here. Some PDFs also have headings in the list that group
layers; they aren't layers themselves and can't be changed.

## Limits

- A new layer is empty: Paperwing can't move existing content onto a layer.
- Deleting a layer removes it from the list, but what was drawn on it stays on
  the pages, always shown.
- Layers can't be renamed or reordered here.
- Hiding a layer only hides it: the content is still in the file, and others
  can show it again. To remove content for good, use
  [Redact](tool:redact) or [Flatten PDF](tool:flatten-pdf).
- Layers of a password-protected PDF can't be changed here. Remove the
  password first with [](tool:unlock-pdf).

## Tips

- Hide the layers you don't want, then [print](page:getting-started/print) or
  export the PDF: hidden layers are usually left out (a PDF can mark a layer to
  print whether it's shown or not).
- If the left panel says the document has no layers, the tool can still add
  some for later use by other apps.

## Related tools

- [](tool:flatten-pdf): make everything part of the page.
- [Attachments](page:tools/attachments): other content a PDF can carry.
- [Metadata](page:tools/metadata): the document's hidden information.
