/**
 * Add stamps (BentoPDF's add-stamps), on Paperwing's own viewer instead of
 * the PDF.js annotation viewer BentoPDF embeds (review/tool-audit/
 * PLACEMENT.md, "Add stamps"):
 * - the left panel only says what to do: stamps go into the document as
 *   they're placed (the viewer's Stamp annotations, undone with Ctrl+Z),
 *   and Back closes the tool;
 * - the floating toolbar has Select and Stamp (quick-modes.ts). Stamp opens
 *   the picker: Default (the extension's 12 stamps) or Custom (those made
 *   or uploaded while the app runs), Create stamp (add-stamps-dialog.ts)
 *   and Upload image;
 * - a stamp picked goes down where the page is clicked, at most 120 points
 *   on its longer side, as the extension places it; Select moves and
 *   resizes it, Delete removes it, and the right rail's Annotation style
 *   and Comments show it as any other comment.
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

/** The viewer's Stamp annotation tool */
const STAMP_TOOL = 'stamp';
const TOOL_LABEL = 'Stamp';
const IMAGE_ERROR = "Couldn't use this image. Try another one.";

/** The tab whose stamp the viewer's Stamp tool holds (its defaults are
 *  shared by every document) */
let owner: string | null = null;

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

/** Each stamp's picture at the size it's placed (see Viewer.setStampImage:
 *  one pixel per point), made once */
const placedCache = new Map<string, Promise<string>>();

function placedPicture(stamp: Stamp): Promise<string> {
  let made = placedCache.get(stamp.url);
  if (!made) {
    made = (async () => {
      const size = stampSize(stamp.width, stamp.height);
      const w = Math.max(1, Math.round(size.width));
      const h = Math.max(1, Math.round(size.height));
      if (w === stamp.width && h === stamp.height) return stamp.url;
      const img = new Image();
      img.src = stamp.url;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no canvas');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, w, h);
      return canvas.toDataURL('image/png');
    })();
    made.catch(() => placedCache.delete(stamp.url));
    placedCache.set(stamp.url, made);
  }
  return made;
}

class AddStamps {
  readonly el: HTMLElement;
  private fileInput: HTMLInputElement;
  /** The stamp the Stamp tool puts down */
  private current: Stamp | null = null;
  /** The viewer's Stamp tool is picked in this tab */
  private stampOn = false;
  /** The toolbar's Stamp button was just pressed (see pick) */
  private stampPressed = false;
  private picker: HTMLElement | null = null;
  private closePicker: (() => void) | null = null;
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
    this.el = el(
      'div',
      { class: 'tp as-left' },
      el(
        'div',
        { class: 'tp-body' },
        el(
          'p',
          { class: 'tp-field tp-note' },
          'Pick a stamp in the toolbar, then click the page.'
        )
      ),
      this.fileInput
    );

    // Whatever comment tool was picked gives way to this tool's own set
    host.viewer.setTool(host.tabId, null);
    setQuickMode(host.tabId, this.quickMode());

    this.offs.push(
      host.viewer.onActiveTool((tabId, toolId) => {
        if (tabId === host.tabId) {
          this.stampOn = toolId === STAMP_TOOL;
          refreshQuickMode(host.tabId);
        } else if (toolId === STAMP_TOOL && owner === host.tabId) {
          // Comment ▸ Stamp in another tab asks for its own picture: this
          // tab's stamp is picked again from the toolbar
          owner = null;
          host.viewer.setStampImage(null);
          host.viewer.setTool(host.tabId, null);
        }
      }),
      // (a new version of the document starts with no tool picked)
      host.onDocChanged(() => {
        this.stampOn = false;
        refreshQuickMode(host.tabId);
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
      tools: [{ id: STAMP_TOOL, label: TOOL_LABEL, icon: 'stamp' }],
      active: () => (this.stampOn ? STAMP_TOOL : null),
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
    this.host.viewer.setTool(this.host.tabId, null);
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
        ...list.map((s) => {
          const b = el(
            'button',
            {
              type: 'button',
              class: `as-stamp${s === this.current ? ' is-on' : ''}`,
              title: s.name,
              'aria-label': s.name,
              'aria-pressed': String(s === this.current),
            },
            el('img', { src: s.url, alt: '', draggable: 'false' })
          );
          b.addEventListener('click', () => void this.use(s));
          return b;
        })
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

  /** A stamp picked: the Stamp tool puts it down where the page is clicked */
  private async use(stamp: Stamp) {
    this.closePicker?.();
    if (this.disposed) return;
    const { viewer, tabId } = this.host;
    let placed: string;
    try {
      placed = await placedPicture(stamp);
    } catch (err) {
      console.warn('Add stamps: stamp picture', err);
      this.host.toast(IMAGE_ERROR);
      return;
    }
    if (this.disposed) return;
    this.current = stamp;
    owner = tabId;
    viewer.setStampImage(placed);
    if (viewer.mode(tabId) !== 'select') viewer.setMode(tabId, 'select');
    viewer.setTool(tabId, STAMP_TOOL);
    this.stampOn = true;
    refreshQuickMode(tabId);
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
    const { viewer, tabId } = this.host;
    if (this.stampOn) viewer.setTool(tabId, null);
    if (owner === tabId) {
      owner = null;
      viewer.setStampImage(null);
    }
    if (instances.get(tabId) === this) instances.delete(tabId);
    setQuickMode(tabId, null);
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
