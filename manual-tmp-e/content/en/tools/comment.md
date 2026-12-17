---
title: "Add comments"
summary: "Put sticky notes on a page, comment on selected words, and reply to other people's comments, with the Comments panel beside the document."
tools: [comment]
keywords: [comment, note, sticky note, annotate, review, feedback, reply, discussion, remark, pop-up note]
---

Add comments opens the **Comments** panel beside the document and picks the
sticky-note tool, ready for you to click where a note should go. You can also
comment on exact words: select them and choose **Add comment**. Each comment
keeps your name and the time you wrote it, and anyone can reply to it.

Comments are saved in the PDF the standard way, so other PDF apps show them
too, with their replies.

## When to use it

- You're reviewing a draft and want to leave remarks for the author.
- You want to ask a question about one sentence of a contract.
- Someone sent you a PDF with comments, and you want to answer them.
- You're keeping your own notes on a document you're reading.

## How to use it

1. Open the PDF you want to comment on.
2. Choose **Add comments** in **All tools** (or in the **Edit** panel tab), or
   press {{key toolNote}}, or click **Add a comment** on the floating toolbar.
3. The **Comments** panel opens on the right. If this is your first comment,
   type your name under **Commenting as**: it's saved with each comment.
4. Click on the page where the note should go. A small speech-bubble note
   appears and its comment field opens in the panel.
5. Type your comment and press {{kbd Enter}} (or click the send button) to
   post it. {{kbd Shift+Enter}} starts a new line.
6. Save the document with **Save** {{key save}} to keep your comments. Until
   then, **Undo** {{key undo}} takes each one back.

{{shot comments-panel | Add comments: a note on the page and its comment in the Comments panel.}}

### Comment on some words

1. With **Select** {{key toolSelect}}, drag across the words you want to comment
   on.
2. In the small menu over the selection, choose **Add comment**.
3. The words are highlighted in a soft lilac, with a small comment mark at their
   start, and a comment box opens beside them.
4. Type your comment and press {{kbd Enter}}. If you press {{kbd Esc}}
   without writing anything, the highlight goes away again.

### Comment on a markup

Any markup can carry a comment: a highlight, a shape, a drawing, a stamp.
Click the markup to select it, then click **Comment** in the small menu beside
it. Its comment box opens, ready for you to type.

### Read and reply to a comment

- *Point* at a note, a commented highlight or its comment mark: a card shows
  who wrote it, when, what it says and how many replies it has.
- *Click* it to open its comment box: the comment, every reply, and an **Add a
  reply…** field. Type your reply and press {{kbd Enter}}.
- In the box, each comment and reply has a **More** {{icon more}} menu with
  **Edit** and **Delete** (or **Delete reply**). Deleting a comment also deletes
  its replies.
- {{kbd Esc}} or **Close** closes the box.

While the **Comments** panel is open, clicking a comment picks its card in the
panel instead of opening a box on the page. See
[Managing comments](page:comments/manage).

## Options

Add comments has no panel of its own. These are the settings it uses:

| Option | Default | What it does |
| --- | --- | --- |
| **Commenting as** (top of the **Comments** panel) | Guest | The name saved as the author of each new comment and reply. Paperwing remembers it for next time. Comments you've already made keep the name they were made with. |
| Note's style (**Annotation style** on the right rail) | Paperwing's note bubble | Select a note and open **Annotation style** to change its colour and how see-through it is. |
| **Add a comment** button's tool | **Add a comment** | The floating toolbar button also holds **Stamp** {{key toolStamp}}. The one you picked last stays on the button. |
| **Single-key accelerators** ([Preferences](page:reference/preferences)) | On | Lets {{key toolNote}} start a note. Turn it off if you'd rather not have one-key shortcuts. |

## Limits

- A note's comment can only be plain text: no bold, pictures or attachments.
- Replies don't show on the page or in print on their own; they're part of
  their comment. They do show in a [comment summary](page:getting-started/print#print-a-summary-of-the-comments).
- A PDF whose security doesn't allow comments can't be commented on. See
  [Change permissions](tool:change-permissions).
- Paperwing doesn't keep a review status (such as accepted or rejected) on
  comments, and doesn't import or export comments as separate files.

## Tips

- Set your name under **Commenting as** before you start, so reviewers can
  tell your comments apart.
- Note icons don't print unless you ask for them: turn on **Print note icons**
  in the print dialog. See [Printing](page:getting-started/print#comments-forms).
- To comment on a part of a drawing or a photo, draw a rectangle or an oval
  round it first ({{key toolShapes}}), then add a comment to the shape.

## Related tools

- [Markup tools](page:comments/markup): highlight, draw, add text boxes, shapes and stamps.
- [Managing comments](page:comments/manage): the Comments panel, replies and printing a summary.
- [](tool:edit-pdf): every markup tool in one panel.
- [](tool:remove-annotations): take all comments out of a document.
