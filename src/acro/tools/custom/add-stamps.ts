/**
 * Add stamps (BentoPDF's add-stamps), on Paperwing's own viewer instead of
 * the PDF.js annotation viewer BentoPDF embeds (review/tool-audit/
 * PLACEMENT.md, "Add stamps"):
 * - the left panel shows every stamp (Default, and Your stamps with Create
 *   stamp and Upload image), as the toolbar's picker does: picking one
 *   there or in the picker is the same. Stamps go into the document as
 *   they're placed (the viewer's Stamp annotations, undone with Ctrl+Z),
 *   and Back closes the tool;
 * - the floating toolbar has Select and Stamp (quick-modes.ts). Stamp opens
 *   the picker: Default (the extension's 12 stamps) or Custom (those made
 *   or uploaded while the app runs), Create stamp (add-stamps-dialog.ts)
 *   and Upload image;
 * - a stamp picked goes down where the page is clicked, at most 120 points
 *   on its longer side, as the extension places it. The tool takes the
 *   clicks itself (page-overlay.ts) and adds the stamp with all its
 *   picture's pixels (Viewer.addStamp), upright on a turned page. Select
 *   moves and resizes it, Delete removes it, and the right rail's
 *   Annotation style and Comments show it as any other comment.
 *
 * The 12 stamp pictures are the extension's own (its DEFAULT_STAMP data
 * URIs, saved as files in ./stamps).
 */
import '../panel.css';
import './add-stamps.css';
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import { el } from '../dom';
import { refreshQuickMode, setQuickMode, type QuickMode } from '../quick-modes';
import { icon } from '../../icons';
import { PageOverlay, type OverlayPage } from '../page-overlay';
import { createStampDialog } from './add-stamps-dialog';
import {
  stampSize,
  UPLOAD_ACCEPT,
  UPLOAD_MAX_BYTES,
  uploadSize,
} from './add-stamps-builder';
import approved from './stamps/approved.png?url';
import closed from './stamps/closed.png?url';
import completed from './stamps/completed.png?url';
import draft from './stamps/draft.png?url';
import ok from './stamps/ok.png?url';
import paid from './stamps/paid.png?url';
import received from './stamps/received.png?url';
import certified from './stamps/certified.png?url';
import success from './stamps/success.png?url';
import urgent from './stamps/urgent.png?url';
import verified from './stamps/verified.png?url';
import voided from './stamps/void.png?url';

interface Stamp {
  name: string;
  url: string;
  /** Its picture's pixels */
  width: number;
  height: number;
}

/** The extension's stamps, in its order */
const DEFAULT_STAMPS: Stamp[] = [
  { name: 'Approved', url: approved, width: 640, height: 639 },
  { name: 'Closed', url: closed, width: 640, height: 373 },
  { name: 'Completed', url: completed, width: 640, height: 373 },
  { name: 'Draft', url: draft, width: 640, height: 636 },
  { name: 'OK', url: ok, width: 640, height: 360 },
  { name: 'Paid', url: paid, width: 640, height: 636 },
  { name: 'Received', url: received, width: 638, height: 640 },
  { name: 'Certified', url: certified, width: 640, height: 172 },
  { name: 'Success', url: success, width: 640, height: 640 },
  { name: 'Urgent', url: urgent, width: 640, height: 639 },
  { name: 'Verified', url: verified, width: 640, height: 373 },
  { name: 'Void', url: voided, width: 640, height: 373 },
];

/** Stamps made or uploaded while the app runs (every tab's) */
const customStamps: Stamp[] = [];
/** The picker's set last shown */
let shownSet: 'default' | 'custom' = 'default';

/** The toolbar's Stamp button */
const STAMP_TOOL = 'stamp';
const TOOL_LABEL = 'Stamp';
const IMAGE_ERROR = "Couldn't use this image. Try another one.";

const OVERLAY_CSS = `
.as-layer .as-ghost { position: absolute; pointer-events: none; opacity: 0.6;
  transform-origin: center; max-width: none; user-select: none; }
`;

/** A picture file as a PNG for a stamp, scaled as the extension scales
 *  uploads */
async function pngFromFile(file: File): Promise<Stamp> {
  const src = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const size = uploadSize(img.naturalWidth, img.naturalHeight);
    if (!size.width || !size.height) throw new Error('an empty image');
    const canvas = document.createElement('canvas');
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no canvas');
    ctx.drawImage(img, 0, 0, size.width, size.height);
    return {
      name: file.name,
      url: canvas.toDataURL('image/png'),
      ...size,
    };
  } finally {
    URL.revokeObjectURL(src);
  }
}

/** Each stamp's picture, loaded once */
const pictures = new Map<string, Promise<HTMLImageElement>>();

function picture(stamp: Stamp): Promise<HTMLImageElement> {
  let made = pictures.get(stamp.url);
  if (!made) {
    const img = new Image();
    img.src = stamp.url;
    made = img.decode().then(() => img);
    made.catch(() => pictures.delete(stamp.url));
    pictures.set(stamp.url, made);
  }
  return made;
}

/** How far a page is turned on the screen (its /Rotate and the view's), in
 *  degrees clockwise (as Fill & Sign finds it) */
function screenTurn(layer: HTMLElement): number {
  let m = new DOMMatrix();
  let n: Node | null = layer;
  while (n instanceof Element) {
    const t = getComputedStyle(n).transform;
    if (t && t !== 'none') m = new DOMMatrix(t).multiply(m);
    n = n.parentNode;
  }
  const deg = (Math.atan2(m.b, m.a) * 180) / Math.PI;
  return (((Math.round(deg / 90) * 90) % 360) + 360) % 360;
}

const sideways = (turn: number) => turn === 90 || turn === 270;

/** A point on the screen as one on the page (PDF points from its top left,
 *  the page unturned) */
function toPage(page: OverlayPage, clientX: number, clientY: number) {
  const r = page.layer.getBoundingClientRect();
  const dx = clientX - (r.left + r.width / 2);
  const dy = clientY - (r.top + r.height / 2);
  const a = (screenTurn(page.layer) * Math.PI) / 180;
  return {
    x: (dx * Math.cos(a) + dy * Math.sin(a)) / page.scale + page.width / 2,
    y: (-dx * Math.sin(a) + dy * Math.cos(a)) / page.scale + page.height / 2,
  };
}

/** Where a stamp goes on the page for a click there: its placed size,
 *  centred on the click and kept on the page (PDF points, unturned) */
function stampRect(
  page: OverlayPage,
  at: { x: number; y: number },
  stamp: Stamp,
  turn: number
) {
  const s = stampSize(stamp.width, stamp.height);
  const width = sideways(turn) ? s.height : s.width;
  const height = sideways(turn) ? s.width : s.height;
  const fit = (v: number, size: number, max: number) =>
    Math.max(0, Math.min(v - size / 2, max - size));
  return {
    x: fit(at.x, width, page.width),
    y: fit(at.y, height, page.height),
    width,
    height,
  };
}

/** A stamp's picture, all its pixels, turned against the page so it's
 *  upright on the screen */
function stampPixels(img: HTMLImageElement, turn: number): ImageData {
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const canvas = document.createElement('canvas');
  canvas.width = sideways(turn) ? h : w;
  canvas.height = sideways(turn) ? w : h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('no canvas');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((-turn * Math.PI) / 180);
  ctx.drawImage(img, -w / 2, -h / 2);
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

class AddStamps {
  readonly el: HTMLElement;
  private fileInput: HTMLInputElement;
  /** The left panel's stamps and actions (drawLeft) */
  private left: HTMLElement;
  /** The stamp put down where the page is clicked */
  private current: Stamp | null = null;
  /** Clicks on the pages put the stamp down (Stamp is on in the toolbar) */
  private placing = false;
  /** The toolbar's Stamp button was just pressed (see pick) */
  private stampPressed = false;
  private picker: HTMLElement | null = null;
  private closePicker: (() => void) | null = null;
  private overlay: PageOverlay;
  private wired = new WeakSet<HTMLElement>();
  /** The stamp shown under the pointer while placing */
  private ghost: HTMLImageElement | null = null;
  private offs: (() => void)[] = [];
  private disposed = false;

  constructor(private host: CustomToolHost) {
    this.fileInput = el('input', {
      type: 'file',
      accept: UPLOAD_ACCEPT,
      hidden: true,
      'aria-hidden': 'true',
      tabindex: '-1',
    });
    this.fileInput.addEventListener('change', () => {
      const file = this.fileInput.files?.[0];
      this.fileInput.value = '';
      if (file) void this.upload(file);
    });
    this.left = el('div', { class: 'tp-body' });
    this.el = el('div', { class: 'tp as-left' }, this.left, this.fileInput);
    this.drawLeft();

    // Whatever comment tool was picked gives way to this tool's own set
    host.viewer.setTool(host.tabId, null);
    setQuickMode(host.tabId, this.quickMode());

    // Stamps are put down by clicking the pages, as Fill & Sign places
    // what it adds (page-overlay.ts), not with the viewer's Stamp tool
    this.overlay = new PageOverlay(host.viewer, host.tabId, {
      className: 'as-layer',
      css: OVERLAY_CSS,
      draw: (page) => this.drawPage(page),
    });

    this.offs.push(
      // (a comment tool picked from elsewhere ends placing)
      host.viewer.onActiveTool((tabId, toolId) => {
        if (tabId === host.tabId && toolId) this.stopPlacing();
      })
    );

    const onPress = (e: MouseEvent) => {
      const btn = (e.target as Element | null)?.closest?.(
        `#quickbar .qb-btn[aria-label="${TOOL_LABEL}"]`
      );
      if (!btn) return;
      this.stampPressed = true;
      setTimeout(() => (this.stampPressed = false));
    };
    document.addEventListener('click', onPress, true);
    this.offs.push(() => document.removeEventListener('click', onPress, true));

    // Escape stops placing (before the app's own keys)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || !this.placing) return;
      if (!host.viewer.isShowing(host.tabId) || this.picker?.isConnected)
        return;
      if (document.querySelector('.dlg-backdrop')) return;
      const t = e.composedPath()[0] as HTMLElement | undefined;
      if (
        t &&
        (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
      )
        return;
      e.preventDefault();
      e.stopImmediatePropagation();
      this.stopPlacing();
    };
    window.addEventListener('keydown', onKey, true);
    this.offs.push(() => window.removeEventListener('keydown', onKey, true));

    // It opens on Stamp with its picker open
    requestAnimationFrame(() => {
      if (!this.disposed) this.openPicker();
    });
  }

  /* The floating toolbar ---------------------------------------------- */

  private quickMode(): QuickMode {
    return {
      id: 'add-stamps',
      label: 'Add stamps',
      tools: [
        {
          id: STAMP_TOOL,
          label: TOOL_LABEL,
          icon: 'stamp',
          primary: true,
          menu: () => {
            if (!this.picker?.isConnected) this.openPicker();
          },
        },
      ],
      active: () => (this.placing ? STAMP_TOOL : null),
      pick: (id) => this.pick(id),
      close: () => this.host.close(),
    };
  }

  private pick(id: string | null) {
    // The Stamp button always opens the picker, even while stamping (the
    // toolbar asks for Select when its active button is pressed again)
    if (id === STAMP_TOOL || this.stampPressed) {
      this.stampPressed = false;
      // (pressed again while it's open: it closes)
      if (this.picker?.isConnected) this.closePicker?.();
      else this.openPicker();
      return;
    }
    this.closePicker?.();
    this.stopPlacing();
    this.host.viewer.setTool(this.host.tabId, null);
  }

  /* Placing on the pages ------------------------------------------------ */

  private startPlacing() {
    const { viewer, tabId } = this.host;
    viewer.setTool(tabId, null);
    if (viewer.mode(tabId) !== 'select') viewer.setMode(tabId, 'select');
    this.placing = true;
    this.overlay.setCapture(true);
    refreshQuickMode(tabId);
    this.drawLeft();
  }

  private stopPlacing() {
    if (!this.placing) return;
    this.placing = false;
    this.overlay.setCapture(false);
    this.hideGhost();
    refreshQuickMode(this.host.tabId);
    this.drawLeft();
  }

  /* The left panel ------------------------------------------------------ */

  /** One stamp's button (the panel's and the picker's) */
  private stampButton(s: Stamp): HTMLElement {
    const on = s === this.current && this.placing;
    const b = el(
      'button',
      {
        type: 'button',
        class: `as-stamp${on ? ' is-on' : ''}`,
        title: s.name,
        'aria-label': s.name,
        'aria-pressed': String(on),
      },
      el('img', { src: s.url, alt: '', draggable: 'false' })
    );
    b.addEventListener('click', () => void this.use(s));
    return b;
  }

  private drawLeft() {
    if (this.disposed) return;
    const doing =
      this.placing && this.current
        ? `Click the page to put down \u201c${this.current.name}\u201d. Click as often as you like; Esc stops.`
        : 'Pick a stamp, then click the page where it goes.';
    const create = el(
      'button',
      { type: 'button', class: 'pill-btn tp-add' },
      icon('plus', 14),
      'Create stamp\u2026'
    );
    create.addEventListener('click', () => void this.create());
    const upload = el(
      'button',
      { type: 'button', class: 'pill-btn tp-add' },
      icon('imagePlus', 14),
      'Upload image\u2026'
    );
    upload.addEventListener('click', () => this.fileInput.click());
    const focused = this.left.contains(document.activeElement)
      ? (document.activeElement as HTMLElement).getAttribute('aria-label')
      : null;
    this.left.replaceChildren(
      el('p', { class: 'tp-field tp-note as-doing' }, doing),
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'Stamps'),
        el(
          'div',
          {
            class: 'as-grid as-left-grid',
            role: 'group',
            'aria-label': 'Stamps',
          },
          ...DEFAULT_STAMPS.map((s) => this.stampButton(s))
        )
      ),
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'Your stamps'),
        customStamps.length
          ? el(
              'div',
              {
                class: 'as-grid as-left-grid',
                role: 'group',
                'aria-label': 'Your stamps',
              },
              ...customStamps.map((s) => this.stampButton(s))
            )
          : el(
              'small',
              { class: 'tp-hint' },
              'Stamps you create or upload show here until you close Paperwing.'
            ),
        el('div', { class: 'as-left-actions' }, create, upload),
        el(
          'small',
          { class: 'tp-hint' },
          'Select a placed stamp to move or resize it; Delete removes it.'
        )
      )
    );
    if (focused)
      this.left
        .querySelector<HTMLElement>(`[aria-label="${CSS.escape(focused)}"]`)
        ?.focus();
  }

  private drawPage(page: OverlayPage) {
    const layer = page.layer;
    if (this.wired.has(layer)) return;
    this.wired.add(layer);
    layer.addEventListener('pointerdown', (e) => this.onPageDown(e, layer));
    layer.addEventListener('pointermove', (e) => this.onPageHover(e, layer));
    layer.addEventListener('pointerleave', () => this.hideGhost());
  }

  private pageOf(layer: HTMLElement): OverlayPage | undefined {
    return this.overlay.pages().find((p) => p.layer === layer);
  }

  private onPageDown(e: PointerEvent, layer: HTMLElement) {
    const stamp = this.current;
    const page = this.pageOf(layer);
    if (!this.placing || !stamp || !page || e.button !== 0) return;
    e.preventDefault();
    const turn = screenTurn(layer);
    const at = toPage(page, e.clientX, e.clientY);
    void this.place(stamp, page.index, stampRect(page, at, stamp, turn), turn);
  }

  /** The stamp under the pointer, where a click puts it */
  private onPageHover(e: PointerEvent, layer: HTMLElement) {
    const stamp = this.current;
    const page = this.pageOf(layer);
    if (!this.placing || !stamp || !page) return this.hideGhost();
    const turn = screenTurn(layer);
    const at = toPage(page, e.clientX, e.clientY);
    const r = stampRect(page, at, stamp, turn);
    const ghost =
      this.ghost ??
      el('img', { class: 'as-ghost', alt: '', draggable: 'false' });
    this.ghost = ghost;
    if (ghost.getAttribute('src') !== stamp.url) ghost.src = stamp.url;
    if (ghost.parentElement !== layer) layer.append(ghost);
    // (the picture upright on the screen: turned against the page)
    const w = (sideways(turn) ? r.height : r.width) * page.scale;
    const h = (sideways(turn) ? r.width : r.height) * page.scale;
    const cx = (r.x + r.width / 2) * page.scale;
    const cy = (r.y + r.height / 2) * page.scale;
    Object.assign(ghost.style, {
      width: `${w}px`,
      height: `${h}px`,
      left: `${cx - w / 2}px`,
      top: `${cy - h / 2}px`,
      transform: turn ? `rotate(${-turn}deg)` : '',
    });
  }

  private hideGhost() {
    this.ghost?.remove();
  }

  /** The stamp put into the document: a Stamp annotation (one undo step) */
  private async place(
    stamp: Stamp,
    pageIndex: number,
    rect: { x: number; y: number; width: number; height: number },
    turn: number
  ) {
    let pixels: ImageData;
    try {
      pixels = stampPixels(await picture(stamp), turn);
    } catch (err) {
      console.warn('Add stamps: stamp picture', err);
      this.host.toast(IMAGE_ERROR);
      return;
    }
    if (this.disposed) return;
    const placed = await this.host.viewer
      .addStamp(this.host.tabId, pageIndex, pixels, rect)
      .catch((err: unknown) => {
        console.warn('Add stamps: placing', err);
        return false;
      });
    if (!placed && !this.disposed)
      this.host.toast("Couldn't add the stamp. Try again.");
  }

  private toolbarButton(): HTMLElement | null {
    return document.querySelector<HTMLElement>(
      `#quickbar .qb-btn[aria-label="${TOOL_LABEL}"]`
    );
  }

  /* The picker ------------------------------------------------------------ */

  private openPicker() {
    const anchor = this.toolbarButton();
    // (another tab is in front, or the toolbar is hidden)
    if (!anchor?.offsetParent) return;
    const picker = el('div', {
      class: 'as-picker',
      role: 'dialog',
      'aria-label': 'Stamps',
    });
    const draw = () => {
      const tab = (set: 'default' | 'custom', label: string) => {
        const on = shownSet === set;
        const b = el(
          'button',
          {
            type: 'button',
            role: 'tab',
            class: `tp-seg-btn${on ? ' is-on' : ''}`,
            'aria-selected': String(on),
            tabindex: on ? '0' : '-1',
          },
          label
        );
        b.addEventListener('click', () => {
          if (shownSet === set) return;
          shownSet = set;
          draw();
          picker.querySelector<HTMLElement>('[role="tab"].is-on')?.focus();
        });
        return b;
      };
      const tabs = el(
        'div',
        {
          class: 'tp-seg as-picker-seg',
          role: 'tablist',
          'aria-label': 'Stamps',
        },
        tab('default', 'Default'),
        tab('custom', 'Custom')
      );
      tabs.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
        e.preventDefault();
        shownSet = shownSet === 'default' ? 'custom' : 'default';
        draw();
        picker.querySelector<HTMLElement>('[role="tab"].is-on')?.focus();
      });

      const list = shownSet === 'default' ? DEFAULT_STAMPS : customStamps;
      const grid = el(
        'div',
        { class: 'as-grid', role: 'tabpanel', 'aria-label': 'Stamps' },
        ...list.map((s) => this.stampButton(s))
      );
      const parts: HTMLElement[] = [tabs];
      if (list.length) parts.push(grid);
      if (shownSet === 'custom') {
        if (!list.length)
          parts.push(
            el(
              'p',
              { class: 'as-empty' },
              'Stamps you create or upload show here until you close Paperwing.'
            )
          );
        const create = el(
          'button',
          { type: 'button', class: 'menu-item as-action' },
          el('span', { class: 'mi-icon' }, icon('plus', 16)),
          el('span', { class: 'mi-label' }, 'Create stamp…')
        );
        create.addEventListener('click', () => void this.create());
        parts.push(create);
      }
      const upload = el(
        'button',
        { type: 'button', class: 'menu-item as-action as-upload' },
        el('span', { class: 'mi-icon' }, icon('imagePlus', 16)),
        el('span', { class: 'mi-label' }, 'Upload image…')
      );
      upload.addEventListener('click', () => {
        this.closePicker?.();
        this.fileInput.click();
      });
      parts.push(upload);
      picker.replaceChildren(...parts);
    };
    draw();
    this.closePicker?.();
    const close = this.host.popover(anchor, picker);
    this.picker = picker;
    this.closePicker = () => {
      close();
      if (this.picker === picker) {
        this.picker = null;
        this.closePicker = null;
      }
    };
    besideToolbar(picker, anchor);
    (
      picker.querySelector<HTMLElement>('.as-stamp.is-on') ??
      picker.querySelector<HTMLElement>('[role="tab"].is-on')
    )?.focus();
  }

  /** A stamp picked: clicks on the pages put it down */
  private async use(stamp: Stamp) {
    this.closePicker?.();
    if (this.disposed) return;
    try {
      await picture(stamp);
    } catch (err) {
      console.warn('Add stamps: stamp picture', err);
      this.host.toast(IMAGE_ERROR);
      return;
    }
    if (this.disposed) return;
    this.current = stamp;
    this.startPlacing();
  }

  private async create() {
    this.closePicker?.();
    const made = await createStampDialog((a, c) => this.host.popover(a, c));
    if (!made || this.disposed) return;
    const stamp: Stamp = {
      name: made.label,
      url: made.url,
      width: made.width,
      height: made.height,
    };
    customStamps.push(stamp);
    void this.use(stamp);
  }

  private async upload(file: File) {
    if (file.size > UPLOAD_MAX_BYTES) {
      this.host.toast('Choose an image under 5 MB.');
      return;
    }
    let stamp: Stamp;
    try {
      stamp = await pngFromFile(file);
    } catch (err) {
      console.warn('Add stamps: uploaded image', err);
      this.host.toast(IMAGE_ERROR);
      return;
    }
    if (this.disposed) return;
    customStamps.push(stamp);
    void this.use(stamp);
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.closePicker?.();
    for (const off of this.offs) off();
    this.offs = [];
    this.placing = false;
    this.ghost = null;
    this.overlay.destroy();
    if (instances.get(this.host.tabId) === this)
      instances.delete(this.host.tabId);
    setQuickMode(this.host.tabId, null);
  }
}

/** The picker opens beside the floating toolbar, not over its buttons */
function besideToolbar(content: HTMLElement, anchor: HTMLElement) {
  const pop = content.closest<HTMLElement>('.popover');
  const bar = anchor.closest<HTMLElement>('#quickbar');
  if (!pop || !bar) return;
  const b = bar.getBoundingClientRect();
  const a = anchor.getBoundingClientRect();
  const p = pop.getBoundingClientRect();
  const left = Math.max(8, Math.min(b.right + 8, innerWidth - p.width - 8));
  const top = Math.max(8, Math.min(a.top - 6, innerHeight - p.height - 8));
  pop.style.left = `${left}px`;
  pop.style.top = `${top}px`;
}

const instances = new Map<string, AddStamps>();

const tool: CustomTool = {
  id: 'add-stamps',
  mount(host: CustomToolHost): MountedTool {
    instances.get(host.tabId)?.dispose();
    const inst = new AddStamps(host);
    instances.set(host.tabId, inst);
    return { el: inst.el, dispose: () => inst.dispose() };
  },
};

export default tool;
