---
title: "Remove annotations"
summary: "Take every comment, markup, link and form field out of a document in one step."
tools: [remove-annotations]
keywords: [remove comments, delete comments, strip annotations, clear markups, delete highlights, remove links, clean pdf]
---

Remove annotations deletes every [annotation](glossary:annotation) on every
page of the open document: notes and their replies, highlights and other text
markups, drawings, shapes, text boxes, stamps, links, and also form fields.
The pages' own text and pictures stay exactly as they are.

## When to use it

- You're sending out a final copy and the review comments must not go with it.
- A document came back covered in markups and you want a clean start.
- You want to remove links and form fields as well as comments.

## How to use it

1. Open the PDF.
2. Choose **Remove annotations** in **All tools ▸ Edit**, or in the **Edit**
   panel tab.
3. Click **Remove annotations**.
4. Everything is removed from the open document. Check it, then save it with
   **Save** {{key save}}, or keep your original and use **Save as…**
   {{key saveAs}}. Changed your mind? **Undo** {{key undo}} brings it all back.

## Options

There's nothing to choose: the tool always removes every annotation on every
page.

{{options}}

## Limits

- It can't remove only some kinds (for example, comments but not links) or
  only some pages. To remove a few, select them on the page and press
  {{kbd Delete}}, or delete them in the [Comments panel](page:comments/manage).
- Form fields go too, with what's typed in them. To keep what's filled in as
  text on the page, use [Flatten PDF](tool:flatten-pdf) instead.
- Markups that are already part of the page (flattened, or scanned) aren't
  annotations any more, so they can't be removed this way.

## Tips

- To keep the comments' look but make them impossible to change, use
  [Flatten PDF](tool:flatten-pdf).
- To remove hidden information as well (metadata, scripts, attachments), use
  [Sanitize PDF](tool:sanitize-pdf).

## Related tools

- [](tool:flatten-pdf): make comments and form fields part of the page instead.
- [](tool:sanitize-pdf): remove hidden data, scripts and more.
- [Managing comments](page:comments/manage): delete comments one at a time.
