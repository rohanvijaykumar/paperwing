/**
 * Comments on the page (2026-12):
 * - hovering a comment shows it: who wrote it, when, its words, and how
 *   many replies (text indicators and tooltips);
 * - clicking one opens its comment box beside it: the comment, its
 *   replies, a reply field (the text it marks isn't repeated: it
 *   crowded the comment); Edit and Delete in each one's ⋯
 *   menu. With the Comments panel open, its card is picked there instead
 *   ("Hide comment pop-ups when Comments list is open");
 * - "Add comment" over selected text highlights exactly that text (a
 *   highlight holding the comment) and opens its box; the Comment button
 *   over a selected annotation opens its box too.
 * Comments are stored the standard way: the comment in the
 * annotation's /Contents, replies as notes in reply to it (/IRT), with
 * the author (/T) and dates (/CreationDate, /M); the viewer saves them.
 */
import { COMMENT_COLOR, type Annot, type Viewer } from './viewer';
import { pageBoxes } from './form-layer';
import { pagePoint } from './read-aloud';
import { icon } from './icons';

interface MenuItem {
  label?: string;
  icon?: Node;
  divider?: boolean;
  onClick?: () => void;
}

export interface CommentsHost {
  viewer: Viewer;
  /** The element the viewer is in (its events come through it) */
  viewerHost: HTMLElement;
  /** The tab shown, if it's a document */
  activeTab(): string | null;
  menu(anchor: HTMLElement, items: MenuItem[]): void;
}

/** What each kind of annotation is called on its comment */
const KIND: Record<number, string> = {
  1: 'Note',
  3: 'Text box',
  4: 'Line',
  5: 'Rectangle',
  6: 'Ellipse',
  7: 'Polygon',
  8: 'Connected lines',
  9: 'Highlight',
  10: 'Underline',
  11: 'Squiggly',
  12: 'Strikethrough',
  13: 'Stamp',
  14: 'Inserted text',
  15: 'Drawing',
};
/** Before the hover card shows, and how far a click may slip */
const HOVER_MS = 350;
/** Text markups: commented ones get a small comment mark */
const MARKUP = new Set([9, 10, 11, 12]);
const SVG = 'http://www.w3.org/2000/svg';
/** A note's icon and a comment's mark: the same bubble, this size (px) at
 *  any zoom (the viewer's note patch draws notes this size too) */
const NOTE_PX = 16;
/** The mark sits just above the start of its text */
const MARK_AT = 'translate(-50%, -92%)';
const CLICK_SLOP = 5;

/** A page box's corners on the screen: o top left, ux top right, vy
 *  bottom left (however it's turned or scaled) */
interface Frame {
  o: { x: number; y: number };
  ux: { x: number; y: number };
  vy: { x: number; y: number };
}

function frameOf(box: HTMLElement): Frame | null {
  // (markers at three of its corners show where they land, as pagePoint)
  const marks = [
    ['0', '0'],
    ['100%', '0'],
    ['0', '100%'],
  ].map(([left, top]) => {
    const m = document.createElement('div');
    Object.assign(m.style, {
      position: 'absolute',
      left,
      top,
      width: '0',
      height: '0',
      pointerEvents: 'none',
    });
    box.append(m);
    return m;
  });
  const [o, ux, vy] = marks.map((m) => {
    const r = m.getBoundingClientRect();
    return { x: r.left, y: r.top };
  });
  marks.forEach((m) => m.remove());
  if (o.x === ux.x && o.y === ux.y) return null;
  return { o, ux, vy };
}

/** A point on the page (fractions of its width and height) on the screen */
function toScreen(f: Frame, u: number, v: number) {
  return {
    x: f.o.x + u * (f.ux.x - f.o.x) + v * (f.vy.x - f.o.x),
    y: f.o.y + u * (f.ux.y - f.o.y) + v * (f.vy.y - f.o.y),
  };
}

/** The page box (unrotated, holding the page's picture) an event is on */
function pageAt(path: EventTarget[]): {
  docId: string;
  index: number;
  box: HTMLElement;
} | null {
  let box: HTMLElement | null = null;
  for (const n of path) {
    if (!(n instanceof HTMLElement)) continue;
    if (
      !box &&
      n.style.position === 'relative' &&
      /px$/.test(n.style.width) &&
      n.firstElementChild instanceof HTMLImageElement
    )
      box = n;
    const { pageIndex, documentId } = n.dataset;
    if (pageIndex !== undefined && documentId)
      return {
        docId: documentId,
        index: Number(pageIndex),
        box: box ?? pageBoxes(n)[0] ?? n,
      };
  }
  return null;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const first = parts[0][0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1][0] ?? '') : '';
  return (first + last).toUpperCase();
}

function when(d?: Date | string): string {
  if (!d) return '';
  const t = new Date(d);
  if (Number.isNaN(t.getTime())) return '';
  const now = new Date();
  const sameDay = t.toDateString() === now.toDateString();
  const opts: Intl.DateTimeFormatOptions = sameDay
    ? { hour: 'numeric', minute: '2-digit' }
    : t.getFullYear() === now.getFullYear()
      ? { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }
      : { year: 'numeric', month: 'short', day: 'numeric' };
  try {
    return t.toLocaleString(undefined, opts);
  } catch {
    return t.toLocaleString();
  }
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | undefined> = {},
  ...children: (Node | string | null | false | undefined)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs))
    if (v !== undefined) e.setAttribute(k, v);
  e.append(...(children.filter(Boolean) as (Node | string)[]));
  return e;
}

const hasComment = (a: Annot) => !!a.contents?.trim();
/** A measurement: its text is its value (the measurement info card shows
 *  it), not a comment to open on a click or show on hover */
const isMeasurement = (a: Annot) => /Dimension$/.test(a.intent ?? '');
/** Its own comment (a measurement's comments are all replies: its text
 *  stays its value) */
const ownComment = (a: Annot) => hasComment(a) && !isMeasurement(a);
/** What a measurement is called on its comment */
const MEASURE_KIND: Record<string, string> = {
  LineDimension: 'Distance',
  PolyLineDimension: 'Perimeter',
  PolygonDimension: 'Area',
};
const kindName = (a: Annot) =>
  (isMeasurement(a) && MEASURE_KIND[a.intent ?? '']) ||
  KIND[a.type] ||
  'Comment';

/** A pointer event's place and path, kept past its handling */
interface Pointer {
  clientX: number;
  clientY: number;
  buttons: number;
  path: EventTarget[];
}
const pointer = (e: PointerEvent): Pointer => ({
  clientX: e.clientX,
  clientY: e.clientY,
  buttons: e.buttons,
  path: e.composedPath(),
});

export class Comments {
  private tip: HTMLElement | null = null;
  private tipFor: string | null = null;
  private tipTimer = 0;
  private moveFrame = 0;
  private lastMove: Pointer | null = null;
  private press: {
    x: number;
    y: number;
    tabId: string;
    a: Annot;
  } | null = null;
  /** The comment box open, and on what */
  private box: HTMLElement | null = null;
  private open: {
    tabId: string;
    id: string;
    /** Made by "Add comment" just now: goes again if nothing's written */
    fresh: boolean;
    /** Being edited: the comment's or a reply's id */
    editing: string | null;
  } | null = null;
  private placeFrame = 0;
  private scrollArea: HTMLElement | null = null;

  constructor(private host: CommentsHost) {
    const v = host.viewerHost;
    v.addEventListener('pointermove', (e) => this.moved(e), { passive: true });
    v.addEventListener('pointerleave', () => this.hideTip());
    v.addEventListener('pointerdown', (e) => this.pressed(e), true);
    v.addEventListener('pointerup', (e) => this.released(e), true);
    v.addEventListener('wheel', () => this.hideTip(), { passive: true });
    // A click anywhere else closes the box (what's written is kept)
    document.addEventListener(
      'pointerdown',
      (e) => {
        if (!this.box) return;
        const t = e.target as Node | null;
        if (t && this.box.contains(t)) return;
        if (t instanceof Element && t.closest('.menu')) return;
        this.close(true);
      },
      true
    );
    window.addEventListener('resize', () => this.place());
    host.viewer.onAnnotations((tabId) => {
      this.changed(tabId);
      this.marksSoon();
    });
    host.viewer.onZoom(() => {
      this.place();
      this.marksSoon();
    });
    host.viewer.onPage(() => {
      this.place();
      this.marksSoon();
    });
    // (pages are drawn as they scroll into view, and on a tab's change)
    v.addEventListener('pointerover', () => this.marksSoon(), {
      passive: true,
    });
    window.setInterval(() => this.marksSoon(), 1500);
  }

  /* Marks on commented text ------------------------------------------------ */

  private marksFrame = 0;
  private marksArea: HTMLElement | null = null;
  private onMarksScroll = () => this.marksSoon();

  private marksSoon() {
    if (this.marksFrame) return;
    this.marksFrame = requestAnimationFrame(() => {
      this.marksFrame = 0;
      this.syncMarks();
    });
  }

  /**
   * A small comment mark at the start of each commented highlight,
   * underline, squiggly or strikethrough (a bubble): on the page
   * itself, so it moves and scales with it; hovering shows the comment,
   * a click opens it
   */
  private syncMarks() {
    const v = this.host.viewer;
    const area = v.scrollArea();
    if (area !== this.marksArea) {
      this.marksArea?.removeEventListener('scroll', this.onMarksScroll);
      this.marksArea = area;
      area?.addEventListener('scroll', this.onMarksScroll, { passive: true });
    }
    const tabId = this.host.activeTab();
    const docId = tabId && v.docIdOf(tabId);
    const root = v.shadow();
    if (!tabId || !docId || !root) return;
    const sizes = v.pageSizes(tabId);
    for (const page of root.querySelectorAll<HTMLElement>(
      `[data-page-index][data-document-id="${CSS.escape(docId)}"]`
    )) {
      const index = Number(page.dataset.pageIndex);
      const box = pageBoxes(page)[0] ?? page;
      const size = sizes[index];
      if (!box || !size) continue;
      const marks = v
        .pageAnnotations(tabId, index)
        .filter(
          (a) =>
            MARKUP.has(a.type) &&
            v.isCommentable(a) &&
            (hasComment(a) || v.replies(tabId, a.id).length > 0)
        )
        .map((a) => {
          const r = a.segmentRects?.[0] ?? a.rect;
          return {
            id: a.id,
            color: a.strokeColor ?? a.color ?? COMMENT_COLOR,
            u: r.origin.x / size.width,
            v: r.origin.y / size.height,
          };
        });
      const sig = JSON.stringify(marks);
      if (box.dataset.cmtMarks === sig) continue;
      box.dataset.cmtMarks = sig;
      box
        .querySelectorAll(':scope > [data-cmt-mark]')
        .forEach((m) => m.remove());
      for (const m of marks) box.append(markEl(m.id, m.color, m.u, m.v));
    }
  }

  /* Hover --------------------------------------------------------------- */

  private moved(e: PointerEvent) {
    // (an event's path is gone once it's been handled: kept now)
    this.lastMove = pointer(e);
    if (this.moveFrame) return;
    this.moveFrame = requestAnimationFrame(() => {
      this.moveFrame = 0;
      const m = this.lastMove;
      if (m) this.hover(m);
    });
  }

  private hover(e: Pointer) {
    const hit = e.buttons ? null : this.hitAt(e);
    const shown =
      hit &&
      ((hasComment(hit.a) && !isMeasurement(hit.a)) ||
        this.host.viewer.replies(hit.tabId, hit.a.id).length) &&
      this.open?.id !== hit.a.id
        ? hit
        : null;
    if (!shown) return this.hideTip();
    if (this.tipFor === shown.a.id) return this.placeTip(e);
    this.hideTip();
    this.tipFor = shown.a.id;
    this.tipTimer = window.setTimeout(() => {
      if (this.tipFor !== shown.a.id) return;
      this.showTip(shown.tabId, shown.a);
      if (this.lastMove) this.placeTip(this.lastMove);
    }, HOVER_MS);
  }

  private showTip(tabId: string, a: Annot) {
    const replies = this.host.viewer.replies(tabId, a.id);
    const author = a.author || 'Guest';
    this.tip?.remove();
    this.tip = el(
      'div',
      { class: 'cmt-tip', role: 'tooltip' },
      el(
        'div',
        { class: 'cmt-tip-head' },
        el('span', { class: 'cmt-tip-author' }, author),
        el('span', { class: 'cmt-tip-date' }, when(a.modified ?? a.created))
      ),
      hasComment(a)
        ? el('div', { class: 'cmt-tip-text' }, a.contents!.trim())
        : el('div', { class: 'cmt-tip-text is-empty' }, KIND[a.type] ?? ''),
      replies.length
        ? el(
            'div',
            { class: 'cmt-tip-replies' },
            replies.length === 1 ? '1 reply' : `${replies.length} replies`
          )
        : null
    );
    document.body.append(this.tip);
  }

  private placeTip(e: Pointer) {
    const t = this.tip;
    if (!t) return;
    const w = t.offsetWidth;
    const h = t.offsetHeight;
    let x = e.clientX + 14;
    let y = e.clientY + 20;
    if (x + w > innerWidth - 8) x = Math.max(8, e.clientX - w - 14);
    if (y + h > innerHeight - 8) y = Math.max(8, e.clientY - h - 14);
    t.style.left = `${x}px`;
    t.style.top = `${y}px`;
  }

  private hideTip() {
    clearTimeout(this.tipTimer);
    this.tipFor = null;
    this.tip?.remove();
    this.tip = null;
  }

  /** The comment under the pointer: the topmost the Comments panel lists */
  private hitAt(e: Pointer, click = false): { tabId: string; a: Annot } | null {
    const v = this.host.viewer;
    const p = pageAt(e.path);
    if (!p) return null;
    const tabId = v.tabOf(p.docId);
    // (a comment's mark beside its text)
    const mark = e.path.find(
      (n): n is HTMLElement => n instanceof HTMLElement && !!n.dataset.cmtMark
    );
    const marked = tabId && mark && v.annotation(tabId, mark.dataset.cmtMark!);
    if (tabId && marked) return { tabId, a: marked };
    // (with a tool in hand a click makes something; hovering still shows)
    // (or points are being placed: calibrating, drawing a scale area)
    if (!tabId || (click && (v.annotTool(tabId) || v.placing(tabId))))
      return null;
    const size = v.pageSizes(tabId)[p.index];
    const at = size && pagePoint(p.box, e.clientX, e.clientY);
    if (!size || !at) return null;
    const x = at.u * size.width;
    const y = at.v * size.height;
    const near = 1.5;
    // (a note's icon is drawn 16 px at any zoom, at its top left)
    const perPt = p.box.offsetWidth / size.width || 1;
    const list = v.pageAnnotations(tabId, p.index);
    for (let i = list.length - 1; i >= 0; i--) {
      const a = list[i];
      if (!v.isCommentable(a)) continue;
      const areas =
        a.type === 1
          ? [
              {
                origin: a.rect.origin,
                size: {
                  width: NOTE_PX / perPt,
                  height: NOTE_PX / perPt,
                },
              },
            ]
          : a.segmentRects?.length
            ? a.segmentRects
            : [a.rect];
      const inside = areas.some(
        (r) =>
          x >= r.origin.x - near &&
          x <= r.origin.x + r.size.width + near &&
          y >= r.origin.y - near &&
          y <= r.origin.y + r.size.height + near
      );
      if (inside) return { tabId, a };
    }
    return null;
  }

  /* Click ---------------------------------------------------------------- */

  private pressed(e: PointerEvent) {
    this.hideTip();
    this.press = null;
    if (e.button !== 0) return;
    const hit = this.hitAt(pointer(e), true);
    if (hit) this.press = { x: e.clientX, y: e.clientY, ...hit };
  }

  private released(e: PointerEvent) {
    const p = this.press;
    this.press = null;
    if (!p) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > CLICK_SLOP) return;
    const replies = this.host.viewer.replies(p.tabId, p.a.id).length;
    // A comment, or a note (a note is there to hold one): its box. A
    // markup or shape with none yet: the viewer's menu over it has Comment
    if (!hasComment(p.a) && !replies && p.a.type !== 1) return;
    if (isMeasurement(p.a) && !replies) return;
    // (after the viewer has picked it)
    requestAnimationFrame(() =>
      requestAnimationFrame(() => this.show(p.tabId, p.a.id))
    );
  }

  /* The comment box -------------------------------------------------------- */

  /** "Add comment" over selected text */
  async commentSelection(tabId: string) {
    const a = await this.host.viewer.commentSelection(tabId);
    if (a) this.show(tabId, a.id, true);
  }

  /** The Comment button over the selected annotation */
  commentSelected(tabId: string) {
    const a = this.host.viewer.selectedAnnot(tabId);
    if (a && this.host.viewer.isCommentable(a)) this.show(tabId, a.id);
  }

  /** Opens an annotation's comment box (or its card, with the panel open) */
  show(tabId: string, id: string, fresh = false) {
    const v = this.host.viewer;
    const a = v.annotation(tabId, id);
    if (!a) return;
    this.hideTip();
    if (v.commentPanelOpen(tabId)) {
      this.close(true);
      v.openCommentCard(tabId, a);
      return;
    }
    if (this.open?.id !== id) this.close(true);
    this.open = { tabId, id, fresh, editing: null };
    if (!this.box) {
      this.box = el('div', {
        class: 'cmt-box',
        role: 'dialog',
        'aria-label': 'Comment',
      });
      this.box.addEventListener('keydown', (e) => this.key(e));
      document.body.append(this.box);
    }
    this.render(true);
    this.watchScroll();
    this.viewerMenu(false);
  }

  /**
   * The viewer's menu over a picked annotation (copy, comment, link,
   * style) is hidden while its comment box is open: the box would cover
   * it, and the box's own ⋯ has Edit and Delete
   */
  private viewerMenu(shown: boolean) {
    const root = this.host.viewer.shadow();
    if (!root) return;
    if (!root.getElementById('cmt-menu-style')) {
      const st = document.createElement('style');
      st.id = 'cmt-menu-style';
      st.textContent =
        ':host([data-cmt-open]) [data-epdf-i="annotation"][data-epdf-cat~="annotation"]{display:none!important}';
      root.append(st);
    }
    (root.host as HTMLElement).toggleAttribute('data-cmt-open', !shown);
  }

  /** Closes the box. `keep`: a comment or reply being written is posted
   *  (a click elsewhere); otherwise it's dropped (Esc, Cancel). A fresh
   *  highlight with nothing written goes again. */
  close(keep: boolean) {
    const o = this.open;
    if (!o || !this.box) return;
    const v = this.host.viewer;
    const draft = this.box.querySelector<HTMLTextAreaElement>(
      '.cmt-field textarea'
    );
    const text = draft?.value.trim() ?? '';
    const a = v.annotation(o.tabId, o.id);
    if (a && keep && text) this.post(o.tabId, a, text);
    else if (a && o.fresh && !hasComment(a) && !v.replies(o.tabId, o.id).length)
      v.removeAnnot(o.tabId, a);
    this.open = null;
    this.box.remove();
    this.box = null;
    this.viewerMenu(true);
    this.scrollArea?.removeEventListener('scroll', this.onScroll);
    this.scrollArea = null;
  }

  private onScroll = () => this.place();

  private watchScroll() {
    const area = this.host.viewer.scrollArea();
    if (area === this.scrollArea) return;
    this.scrollArea?.removeEventListener('scroll', this.onScroll);
    this.scrollArea = area;
    area?.addEventListener('scroll', this.onScroll, { passive: true });
  }

  /** The comment's text, or the first reply */
  private post(tabId: string, a: Annot, text: string) {
    const v = this.host.viewer;
    if (!isMeasurement(a) && !hasComment(a) && !v.replies(tabId, a.id).length)
      v.setComment(tabId, a, text);
    else v.addReply(tabId, a, text);
  }

  private changed(tabId: string) {
    const o = this.open;
    if (!o || o.tabId !== tabId || !this.box) return;
    const a = this.host.viewer.annotation(tabId, o.id);
    if (!a) {
      this.open = null;
      this.box.remove();
      this.box = null;
      this.viewerMenu(true);
      return;
    }
    this.render(false);
  }

  private key(e: KeyboardEvent) {
    e.stopPropagation();
    const t = e.target as HTMLElement;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (this.open?.editing) {
        this.open.editing = null;
        this.render(false);
        return;
      }
      this.close(false);
      return;
    }
    if (
      e.key === 'Enter' &&
      !e.shiftKey &&
      t instanceof HTMLTextAreaElement &&
      !e.isComposing
    ) {
      e.preventDefault();
      t.closest('form')?.requestSubmit();
    }
  }

  /** Draws the box (again, keeping what's being typed and where) */
  private render(focus: boolean) {
    const o = this.open;
    const box = this.box;
    if (!o || !box) return;
    const v = this.host.viewer;
    const a = v.annotation(o.tabId, o.id);
    if (!a) return;
    const active = document.activeElement;
    const drafts = new Map<string, string>();
    let focused: string | null = null;
    box.querySelectorAll<HTMLTextAreaElement>('textarea').forEach((t) => {
      const k = t.dataset.key ?? '';
      drafts.set(k, t.value);
      if (t === active) focused = k;
    });
    const replies = v.replies(o.tabId, a.id);
    const head = el(
      'div',
      { class: 'cmt-head' },
      el(
        'span',
        { class: 'cmt-kind' },
        `${kindName(a)} · Page ${a.pageIndex + 1}`
      ),
      this.iconButton('close', 'Close', () => this.close(true))
    );
    const items: (Node | null)[] = [];
    if (ownComment(a) || o.editing === a.id) items.push(this.item(a, true));
    for (const r of replies) items.push(this.item(r, false));
    const field = o.editing ? null : this.field(a, replies.length);
    box.replaceChildren(
      head,
      items.length
        ? el(
            'div',
            { class: 'cmt-thread' },
            ...(items.filter(Boolean) as Node[])
          )
        : '',
      field ?? ''
    );
    box.querySelectorAll<HTMLTextAreaElement>('textarea').forEach((t) => {
      const k = t.dataset.key ?? '';
      if (drafts.has(k) && !t.value) t.value = drafts.get(k)!;
      grow(t);
    });
    const want =
      (focused &&
        box.querySelector<HTMLTextAreaElement>(
          `textarea[data-key="${CSS.escape(focused)}"]`
        )) ||
      (focus || o.editing ? box.querySelector('textarea') : null);
    if (want instanceof HTMLTextAreaElement) {
      want.focus({ preventScroll: true });
      if (!focused)
        want.setSelectionRange(want.value.length, want.value.length);
    }
    this.place();
  }

  /** A comment or a reply: who, when, ⋯, and its words (or being edited) */
  private item(a: Annot, main: boolean): HTMLElement {
    const o = this.open!;
    const author = a.author || 'Guest';
    const more = this.iconButton('more', 'More', (e) =>
      this.host.menu(e.currentTarget as HTMLElement, [
        {
          label: 'Edit',
          icon: icon('pencil'),
          onClick: () => {
            o.editing = a.id;
            this.render(true);
          },
        },
        {
          // (the whole card: the comment with what it's on, and its
          // replies; Undo brings them back)
          label: main ? 'Delete' : 'Delete reply',
          icon: icon('trash'),
          onClick: () => this.host.viewer.removeAnnot(o.tabId, a),
        },
      ])
    );
    const body =
      o.editing === a.id
        ? this.form(
            `edit:${a.id}`,
            a.contents ?? '',
            'Save',
            (text) => {
              o.editing = null;
              if (text !== (a.contents ?? '').trim())
                this.host.viewer.setComment(o.tabId, a, text);
              else this.render(false);
            },
            () => {
              o.editing = null;
              this.render(false);
            }
          )
        : el('div', { class: 'cmt-text' }, a.contents?.trim() ?? '');
    return el(
      'div',
      { class: `cmt-item${main ? ' is-main' : ''}` },
      el(
        'div',
        { class: 'cmt-who' },
        el(
          'span',
          {
            class: 'cmt-avatar',
            'aria-hidden': 'true',
          },
          initials(author)
        ),
        el(
          'span',
          { class: 'cmt-meta' },
          el('span', { class: 'cmt-author' }, author),
          el('span', { class: 'cmt-date' }, when(a.modified ?? a.created))
        ),
        more
      ),
      body
    );
  }

  /** The field at the bottom: the comment, or a reply */
  private field(a: Annot, replies: number): HTMLElement {
    const first = !ownComment(a) && !replies;
    return this.form(
      'new',
      '',
      first ? 'Post' : 'Reply',
      (text) => {
        if (!text) return;
        const o = this.open;
        if (!o) return;
        o.fresh = false;
        const t = this.box?.querySelector<HTMLTextAreaElement>(
          'textarea[data-key="new"]'
        );
        if (t) t.value = '';
        this.post(o.tabId, a, text);
      },
      first ? () => this.close(false) : null,
      first ? 'Add a comment…' : 'Add a reply…'
    );
  }

  private form(
    key: string,
    value: string,
    action: string,
    done: (text: string) => void,
    cancel: (() => void) | null,
    placeholder = ''
  ): HTMLElement {
    const t = el('textarea', {
      rows: '1',
      'data-key': key,
      placeholder,
      'aria-label': placeholder || 'Comment',
    });
    t.value = value;
    t.addEventListener('input', () => {
      grow(t);
      submit.disabled = !t.value.trim();
    });
    const submit = el(
      'button',
      { type: 'submit', class: 'cmt-btn is-primary' },
      action
    );
    submit.disabled = !value.trim();
    const f = el(
      'form',
      { class: 'cmt-field' },
      t,
      el(
        'div',
        { class: 'cmt-actions' },
        el(
          'span',
          { class: 'cmt-hint' },
          'Enter to post · Shift+Enter for a new line'
        ),
        cancel
          ? (() => {
              const c = el(
                'button',
                { type: 'button', class: 'cmt-btn' },
                'Cancel'
              );
              c.addEventListener('click', cancel);
              return c;
            })()
          : null,
        submit
      )
    );
    f.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = t.value.trim();
      if (text) done(text);
    });
    return f;
  }

  private iconButton(
    name: 'close' | 'more',
    label: string,
    fn: (e: MouseEvent) => void
  ): HTMLButtonElement {
    const b = el(
      'button',
      { type: 'button', class: 'cmt-icon', 'aria-label': label, title: label },
      icon(name, 16)
    );
    b.addEventListener('click', fn);
    return b;
  }

  /** Puts the box beside its annotation (right of it, else left), and
   *  keeps it there as the document scrolls and zooms */
  private place() {
    if (this.placeFrame) return;
    this.placeFrame = requestAnimationFrame(() => {
      this.placeFrame = 0;
      const o = this.open;
      const box = this.box;
      if (!o || !box) return;
      if (this.host.activeTab() !== o.tabId) return this.close(true);
      const at = this.anchor(o.tabId, o.id);
      if (!at) {
        box.style.visibility = 'hidden';
        return;
      }
      box.style.visibility = '';
      const w = box.offsetWidth;
      const h = box.offsetHeight;
      const gap = 12;
      // (inside the document's view: the panels and rail stay clear)
      const view = this.host.viewerHost.getBoundingClientRect();
      const L = view.left + 8;
      const R = view.right - 8;
      const T = view.top + 8;
      const B = view.bottom - 8;
      const clampX = (x: number) => Math.min(Math.max(L, x), R - w);
      const clampY = (y: number) => Math.min(Math.max(T, y), B - h);
      let x: number;
      let y: number;
      if (at.right + gap + w <= R) {
        // beside it, on the right (the page's margin, usually)
        x = at.right + gap;
        y = clampY(at.top - 8);
      } else if (at.bottom + gap + h <= B) {
        // under it, its right edges lined up
        x = clampX(at.right - w);
        y = at.bottom + gap;
      } else if (at.top - gap - h >= T) {
        x = clampX(at.right - w);
        y = at.top - gap - h;
      } else {
        x = clampX(at.left - gap - w);
        y = clampY(at.top - 8);
      }
      box.style.left = `${Math.round(x)}px`;
      box.style.top = `${Math.round(y)}px`;
    });
  }

  /** Where an annotation is on the screen (null: not drawn now) */
  private anchor(tabId: string, id: string): DOMRect | null {
    const v = this.host.viewer;
    const a = v.annotation(tabId, id);
    const docId = v.docIdOf(tabId);
    const root = v.shadow();
    if (!a || !docId || !root) return null;
    const page = root.querySelector<HTMLElement>(
      `[data-page-index="${a.pageIndex}"][data-document-id="${CSS.escape(docId)}"]`
    );
    const size = v.pageSizes(tabId)[a.pageIndex];
    const box = page && (pageBoxes(page)[0] ?? page);
    const f = box && frameOf(box);
    if (!f || !size) return null;
    const areas = a.segmentRects?.length ? a.segmentRects : [a.rect];
    let l = Infinity;
    let t = Infinity;
    let r = -Infinity;
    let b = -Infinity;
    for (const q of areas)
      for (const [x, y] of [
        [q.origin.x, q.origin.y],
        [q.origin.x + q.size.width, q.origin.y],
        [q.origin.x, q.origin.y + q.size.height],
        [q.origin.x + q.size.width, q.origin.y + q.size.height],
      ]) {
        const p = toScreen(f, x / size.width, y / size.height);
        l = Math.min(l, p.x);
        t = Math.min(t, p.y);
        r = Math.max(r, p.x);
        b = Math.max(b, p.y);
      }
    // (scrolled out of the viewer's view)
    const view = (v.scrollArea() ?? page).getBoundingClientRect();
    if (b < view.top || t > view.bottom || r < view.left || l > view.right)
      return null;
    return new DOMRect(l, t, r - l, b - t);
  }
}

/** A comment mark: a small speech bubble just above the text's start */
function markEl(id: string, color: string, u: number, v: number) {
  const m = document.createElement('div');
  m.dataset.cmtMark = id;
  m.title = '';
  // (inline: the page is in the viewer's shadow root, out of app.css's reach)
  Object.assign(m.style, {
    position: 'absolute',
    left: `${u * 100}%`,
    top: `${v * 100}%`,
    width: `${NOTE_PX}px`,
    height: `${NOTE_PX}px`,
    transform: MARK_AT,
    transition: 'transform 120ms ease',
    zIndex: '5',
    cursor: 'pointer',
    pointerEvents: 'auto',
    filter: 'drop-shadow(0 0.5px 1px rgb(0 0 0 / 0.25))',
  });
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('width', String(NOTE_PX));
  svg.setAttribute('height', String(NOTE_PX));
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute(
    'd',
    'M4.5 1.25h11a3.25 3.25 0 0 1 3.25 3.25v6.25a3.25 3.25 0 0 1-3.25 3.25H9.4l-3.55 3.4c-.48.46-1.27.12-1.27-.54v-2.86H4.5a3.25 3.25 0 0 1-3.25-3.25V4.5A3.25 3.25 0 0 1 4.5 1.25z'
  );
  path.setAttribute('fill', color);
  path.setAttribute('stroke', 'rgb(0 0 0 / 0.45)');
  path.setAttribute('stroke-width', '1.25');
  path.setAttribute('stroke-linejoin', 'round');
  svg.append(path);
  m.append(svg);
  // (the viewer doesn't take it for a press on the page: no text selection
  // starts, nothing's unpicked; the comment box sees it first)
  m.addEventListener('pointerdown', (e) => e.stopPropagation());
  // (a little larger under the pointer)
  m.addEventListener('pointerenter', () => {
    m.style.transform = `${MARK_AT} scale(1.18)`;
  });
  m.addEventListener('pointerleave', () => {
    m.style.transform = MARK_AT;
  });
  return m;
}

/** A text field as tall as what's in it (up to a point) */
function grow(t: HTMLTextAreaElement) {
  t.style.height = 'auto';
  t.style.height = `${Math.min(200, t.scrollHeight + 2)}px`;
}
