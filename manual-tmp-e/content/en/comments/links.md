---
title: "Links"
summary: "Add a link that goes to a web address or another page, see where a link goes before it opens, and remove links you don't want."
keywords: [link, hyperlink, url, web address, website, go to page, internal link, email link, mailto, remove link, add link]
---

A link is an area of the page that takes you somewhere when it's clicked: a
web page, an email address, a phone number, or another page of the same
document. Paperwing lets you add links, shows where a link goes before
anything opens, and removes links you don't want.

## Add a link

### Draw a link over an area

1. Press {{key toolLink}}, or click **More tools** {{icon more}} on the floating
   toolbar and choose **Add a link**.
2. Drag a box over the part of the page that should be clickable: a word, a
   button in the design, a picture.
3. In **Insert link**, choose where it goes:
   - **URL**: type a web address under **Enter URL**, such as
     `https://example.com`. A `mailto:` address makes an email link.
   - **Page**: type a page number of this document.
4. Click **Link**. Clicking **Cancel** leaves no link behind.

### Make some words a link

1. With **Select** {{key toolSelect}}, drag across the words.
2. In the small menu over the selection, click the link button.
3. Fill in **Insert link** as above, and click **Link**.

### Make a markup a link

Select a shape, a stamp or another markup and click **Add link** in the small
menu beside it. Clicking the markup then follows the link. (Measurements
can't be links.)

Each link you add is a step in [Undo](page:editing/undo), and it's saved with
the document when you **Save** {{key save}}.

## Follow a link

Clicking a link in Paperwing never opens anything straight away:

- *A link to a page in this document* goes to that page at once.
- *A web link* shows a small bar under it with the address, the site's name in
  bold (a link's text can say one site and go to another), and **Open link**
  and **Copy link**. Press {{kbd Enter}} to open it in your web browser, or
  {{kbd Esc}} to close the bar.
- *An email link* offers **Send email** (in your email app) and **Copy
  address**.
- *A phone link* offers **Call** (or **Send text**) and **Copy number**.
- *A link to a file or another program* isn't followed: the bar says **Not
  opened**, and you can copy where it points with **Copy link**. Paperwing
  doesn't open files from links, so a PDF can't start a program on your
  computer.

## Change or remove a link

- *Remove*: click the link and choose **Remove link** {{icon trash}} in its
  bar. Or select the link's area and press {{kbd Delete}}.
- *Change where it goes*: remove the link and add it again with the new
  address or page. Paperwing doesn't edit a link's address in place.
- *Remove every link at once*: [Flatten PDF](tool:flatten-pdf) turns links
  (with comments and form fields) into plain page content, and
  [Remove annotations](tool:remove-annotations) removes them along with all
  other annotations.

## Limits

- A link goes to a web address, an email address, a phone number or a page of
  the same document. Paperwing can't make links that open another file or a
  page in another PDF, and doesn't follow such links in other PDFs.
- A link to a page goes to the top of that page; you can't choose a zoom or a
  spot on the page.
- Links on bookmarks are made with [Edit bookmarks](tool:bookmark), and a
  table of contents with links with [Table of contents](tool:table-of-contents).
- A form button can open a web link or go to a page too: see
  [Form field actions](page:forms/actions).

## Related pages

- [Markup tools](page:comments/markup): the other things you can add to a page.
- [](tool:bookmark): a list of headings that go to pages.
- [](tool:table-of-contents): a contents page with links.
- [](tool:remove-annotations): take every link out of a document.
