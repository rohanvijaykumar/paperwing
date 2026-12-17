---
title: Form field actions
summary: Make a button or any form field do something when it's clicked, pointed at, entered or left, such as go to a page, open a web address, reset the form or show and hide fields.
keywords: [actions, button action, trigger, mouse up, on focus, on blur, go to page, open web link, submit form, reset form, show hide field, menu item, run javascript, import form data, page actions, document actions]
---

Any form field can do things when something happens to it: a button that
resets the form, a checkbox that shows extra questions, a field that jumps to
another page. In [Prepare a form](tool:form-creator), select the field and
open its **Actions** tab.

## Add an action

1. Select the field (for a clickable button, place a **Button** field first).
2. Open the **Actions** tab in its properties.
3. Under **Select trigger**, choose when it happens (see below).
4. Under **Select action**, choose what happens, and click **Add…**.
5. Fill in the action's settings in the dialog that opens, and click **OK**.
6. Add more actions if you like: a trigger can run several, one after another.
7. Click **Apply fields** to put the field, with its actions, into the
   document.

The **Actions** list shows every trigger's actions in the order they run.
Select one and use **Move up** and **Move down** to change the order, **Edit…**
to change its settings (or press {{kbd Enter}}), and **Delete** to remove it
(or press {{kbd Delete}}). Each change is a step you can undo.

## Triggers

| Trigger | When it happens |
| --- | --- |
| **Mouse Up** | The mouse button is released over the field: an ordinary click. Use this for buttons. |
| **Mouse Down** | The mouse button is pressed on the field. |
| **Mouse Enter** | The pointer moves onto the field. |
| **Mouse Exit** | The pointer moves off the field. |
| **On Focus** | The field becomes the one being filled in (clicked, or reached with {{kbd Tab}}). |
| **On Blur** | The person leaves the field. |

## Actions

| Action | Settings | What it does |
| --- | --- | --- |
| **Run a JavaScript** | **JavaScript** | Runs a [form script](glossary:form-script) of your own. Runs in Paperwing and other apps that run form scripts. |
| **Go to a page view** | **Page**, **View** (**Fit page**, **Fit width**, **Fit height**, **Fit visible**, **Inherit zoom**, or **Zoom** with **Zoom (%)**) | Goes to a page of the document. |
| **Open a web link** | **Web address** | Opens a web page, or a `mailto:` email address. Paperwing shows the address first, with **Open link** and **Copy link**, as for links on the page. |
| **Submit a form** | **Web address (URL)**, **Export format** (**FDF**, **XFDF**, **HTML**, or **PDF, the complete document**), **Field selection** (**All fields**, **Only these fields**, **All fields but these**) and **Include empty fields** | Sends the form's data to a web server. |
| **Reset a form** | **Fields to reset**: all fields, only some, or all but some | Puts fields back to their default values. |
| **Show/hide a field** | **Show or hide** (**Hide** or **Show**) and **Fields** | Shows or hides other fields, such as extra questions. |
| **Execute a menu item** | **Menu item**: **Next page**, **Previous page**, **First page**, **Last page**, **Previous view**, **Next view**, **Print**, **Save as**, **Close**, **Full screen mode** or **Find** | Does what that menu command does in the app filling in the form. |
| **Import form data** | **Data file** (or **Browse…**) | Fills the form from a data file, looked for in the folder the PDF is in. |

### What Paperwing does when filling in

When someone fills in the form in Paperwing:

- **Run a JavaScript**, **Go to a page view**, **Open a web link** (after
  showing where it goes), **Reset a form** and **Show/hide a field** all run.
- **Execute a menu item** runs **Next page**, **Previous page**, **First page**, **Last page** and **Print**; the others are kept for other apps.
- **Submit a form** and **Import form data** don't run in Paperwing; they're
  kept in the file for apps that do them.
- Scripts run only when **Run form scripts** is on in
  [Preferences](page:reference/preferences).

## Other actions

A form made in another app may have actions Paperwing can't edit: playing a
sound, opening a file, a list's or checkbox's own scripts, actions when a page
opens or closes. Paperwing keeps them exactly as they were. The ones in a
trigger's list show there as kept; the rest are listed under **Other actions**
at the bottom of the tab, with "Kept as they are. Paperwing can't edit these
actions."

## Page and document actions

Actions can also belong to a page (when it opens or closes) or to the whole
document (when it opens, before it prints or saves). Paperwing doesn't add or
edit these, but keeps them when you change a form. When filling in, a form's
scripts that run when the document and its first page open do run (with **Run form scripts** on).

## Tab order

The order {{kbd Tab}} moves through the fields is set at the top of the
**Form fields** panel, under **Tab order**: **By row**, **By column**, **By structure**, **Manually** or **Unspecified**, with **Show tab numbers** to see
it on the page. See [Prepare a form](page:tools/form-creator#tab-order).

## Limits

- Actions run on fields only; you can't add an action to a page or to the
  document, and pictures and text on the page can't have actions (use a
  [link](page:comments/links) or a transparent **Button** field over them).
- Paperwing doesn't submit forms, so test **Submit a form** in the app that
  will be used to fill the form in.
- A **Run a JavaScript** action that needs files, the internet or other apps
  won't work in Paperwing, where scripts are sealed off.

## Related pages

- [Field properties](page:forms/field-properties): a button's **Label** and **Behaviour**.
- [Formats, checks and calculations](page:forms/calculations): scripts that format, check and calculate.
- [Form data](page:forms/form-data): data files.
- [Fill a form](tool:form-filler): how a form behaves when filled in.
