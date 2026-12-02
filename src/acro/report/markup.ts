/**
 * The screenshot editor, opened after each capture: Box (solid black, for
 * private text: the default), Blur (pixelated), Arrow, Highlight (an outlined
 * box), Crop, Undo and Redo. What's covered is burned into the pixels; the
 * original is never sent.
 */
import { icon, type IconName } from '../icons';
import { showModal } from '../modal';
import { button, el, isTop } from './dom';
import { encodeForReport, loadBitmap } from './images';

export type MarkTool = 'box' | 'blur' | 'arrow' | 'highlight' | 'crop';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Mark =
  | { tool: 'box' | 'blur' | 'highlight' | 'crop'; rect: Rect }
  | {
      tool: 'arrow';
      from: { x: number; y: number };
      to: { x: number; y: number };
    };

/** Shows on light and dark pictures alike (with a white edge) */
const INK = '#ff2d55';

/** A rectangle from two corners, in either order */
export function rectFrom(
  a: { x: number; y: number },
  b: { x: number; y: number }
): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  };
}

/** The crop in effect: the last one */
export const cropOf = (marks: Mark[]): Rect | null => {
  for (let i = marks.length - 1; i >= 0; i--) {
    const m = marks[i];
    if (m.tool === 'crop') return m.rect;
  }
  return null;
};

/** Draws the picture with its marks (crops aren't applied here) */
export function paint(
  g: CanvasRenderingContext2D,
  image: CanvasImageSource & { width: number; height: number },
  marks: Mark[]
) {
  g.drawImage(image, 0, 0);
  const lw = Math.max(3, Math.round(Math.max(image.width, image.height) / 400));
  for (const m of marks) {
    if (m.tool === 'box') {
      g.fillStyle = '#000';
      g.fillRect(m.rect.x, m.rect.y, m.rect.w, m.rect.h);
    } else if (m.tool === 'blur') pixelate(g, m.rect);
    else if (m.tool === 'highlight') {
      g.lineWidth = lw + 2;
      g.strokeStyle = '#fff';
      g.strokeRect(m.rect.x, m.rect.y, m.rect.w, m.rect.h);
      g.lineWidth = lw;
      g.strokeStyle = INK;
      g.strokeRect(m.rect.x, m.rect.y, m.rect.w, m.rect.h);
    } else if (m.tool === 'arrow') arrow(g, m.from, m.to, lw);
  }
}

/** Blocks of one colour each, too coarse to read through */
function pixelate(g: CanvasRenderingContext2D, r: Rect) {
  const x = Math.max(0, Math.round(r.x));
  const y = Math.max(0, Math.round(r.y));
  const w = Math.min(g.canvas.width - x, Math.round(r.w));
  const h = Math.min(g.canvas.height - y, Math.round(r.h));
  if (w < 1 || h < 1) return;
  const block = Math.max(10, Math.round(Math.max(w, h) / 12));
  const small = document.createElement('canvas');
  small.width = Math.max(1, Math.ceil(w / block));
  small.height = Math.max(1, Math.ceil(h / block));
  const s = small.getContext('2d')!;
  s.drawImage(g.canvas, x, y, w, h, 0, 0, small.width, small.height);
  const smooth = g.imageSmoothingEnabled;
  g.imageSmoothingEnabled = false;
  g.drawImage(small, 0, 0, small.width, small.height, x, y, w, h);
  g.imageSmoothingEnabled = smooth;
}

function arrow(
  g: CanvasRenderingContext2D,
  from: { x: number; y: number },
  to: { x: number; y: number },
  lw: number
) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const head = lw * 5;
  const path = () => {
    g.beginPath();
    g.moveTo(from.x, from.y);
    g.lineTo(to.x, to.y);
    g.moveTo(to.x, to.y);
    g.lineTo(
      to.x - head * Math.cos(angle - 0.5),
      to.y - head * Math.sin(angle - 0.5)
    );
    g.moveTo(to.x, to.y);
    g.lineTo(
      to.x - head * Math.cos(angle + 0.5),
      to.y - head * Math.sin(angle + 0.5)
    );
  };
  g.lineCap = 'round';
  g.lineJoin = 'round';
  path();
  g.lineWidth = lw + 3;
  g.strokeStyle = '#fff';
  g.stroke();
  path();
  g.lineWidth = lw;
  g.strokeStyle = INK;
  g.stroke();
}

/** The finished picture: marks burned in, cropped */
export function render(
  image: CanvasImageSource & { width: number; height: number },
  marks: Mark[]
): HTMLCanvasElement {
  const full = document.createElement('canvas');
  full.width = image.width;
  full.height = image.height;
  paint(full.getContext('2d')!, image, marks);
  const crop = cropOf(marks);
  if (!crop || crop.w < 8 || crop.h < 8) return full;
  const out = document.createElement('canvas');
  out.width = Math.round(crop.w);
  out.height = Math.round(crop.h);
  out
    .getContext('2d')!
    .drawImage(
      full,
      crop.x,
      crop.y,
      crop.w,
      crop.h,
      0,
      0,
      out.width,
      out.height
    );
  return out;
}

const TOOLS: { id: MarkTool; label: string; icon: IconName; key: string }[] = [
  { id: 'box', label: 'Box', icon: 'hide', key: 'b' },
  { id: 'blur', label: 'Blur', icon: 'blur', key: 'u' },
  { id: 'arrow', label: 'Arrow', icon: 'arrowUpRight', key: 'a' },
  { id: 'highlight', label: 'Highlight', icon: 'rectangle', key: 'h' },
  { id: 'crop', label: 'Crop', icon: 'crop', key: 'c' },
];

/**
 * Opens the editor on a picture. Resolves with the finished picture, or
 * null if the user cancelled (the picture then isn't added or changed).
 */
export async function editPicture(
  source: Blob,
  title = 'Mark up the screenshot'
): Promise<Blob | null> {
  const image = await loadBitmap(source);
  const marks: Mark[] = [];
  const undone: Mark[] = [];
  let tool: MarkTool = 'box';
  let draft: Mark | null = null;

  const canvas = el('canvas', {
    class: 'rp-markup-canvas',
    width: image.width,
    height: image.height,
    role: 'img',
    'aria-label': 'The screenshot. Drag on it to add a mark.',
  });
  const g = canvas.getContext('2d')!;

  const redraw = () => {
    const all = draft ? [...marks, draft] : marks;
    paint(
      g,
      image,
      all.filter((m) => m.tool !== 'crop')
    );
    const crop = cropOf(all);
    if (crop) {
      // Outside the crop is dimmed while editing
      g.save();
      g.fillStyle = 'rgb(0 0 0 / 0.55)';
      g.beginPath();
      g.rect(0, 0, canvas.width, canvas.height);
      g.rect(crop.x, crop.y, crop.w, crop.h);
      g.fill('evenodd');
      g.setLineDash([8, 6]);
      g.lineWidth = Math.max(2, canvas.width / 600);
      g.strokeStyle = '#fff';
      g.strokeRect(crop.x, crop.y, crop.w, crop.h);
      g.restore();
    }
    undoBtn.disabled = !marks.length;
    redoBtn.disabled = !undone.length;
  };

  const toolButtons = TOOLS.map((t) =>
    el(
      'button',
      {
        type: 'button',
        class: 'rp-tool',
        'aria-pressed': String(t.id === tool),
        title: `${t.label} (${t.key.toUpperCase()})`,
        onClick: () => setTool(t.id),
      },
      icon(t.icon, 16),
      el('span', {}, t.label)
    )
  );
  const setTool = (id: MarkTool) => {
    tool = id;
    toolButtons.forEach((b, i) =>
      b.setAttribute('aria-pressed', String(TOOLS[i].id === id))
    );
    hint.textContent = HINTS[id];
  };
  const HINTS: Record<MarkTool, string> = {
    box: 'Drag over anything private to cover it.',
    blur: 'Drag over anything private to blur it.',
    arrow: 'Drag from where the arrow starts to what it points at.',
    highlight: 'Drag around what to look at.',
    crop: 'Drag the part of the picture to keep.',
  };
  const undo = () => {
    const m = marks.pop();
    if (m) undone.push(m);
    redraw();
  };
  const redo = () => {
    const m = undone.pop();
    if (m) marks.push(m);
    redraw();
  };
  const undoBtn = el(
    'button',
    {
      type: 'button',
      class: 'rp-tool',
      title: 'Undo',
      'aria-label': 'Undo',
      onClick: undo,
    },
    icon('undo', 16)
  );
  const redoBtn = el(
    'button',
    {
      type: 'button',
      class: 'rp-tool',
      title: 'Redo',
      'aria-label': 'Redo',
      onClick: redo,
    },
    icon('redo', 16)
  );
  const hint = el('p', {
    class: 'pd-hint rp-markup-hint',
    'aria-live': 'polite',
  });

  // Drawing: pointer position in the picture's own pixels
  const at = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    return {
      x: Math.max(
        0,
        Math.min(canvas.width, ((e.clientX - r.left) / r.width) * canvas.width)
      ),
      y: Math.max(
        0,
        Math.min(
          canvas.height,
          ((e.clientY - r.top) / r.height) * canvas.height
        )
      ),
    };
  };
  let start: { x: number; y: number } | null = null;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    canvas.setPointerCapture(e.pointerId);
    start = at(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!start) return;
    const p = at(e);
    draft =
      tool === 'arrow'
        ? { tool, from: start, to: p }
        : { tool, rect: rectFrom(start, p) };
    redraw();
  });
  const finish = (e: PointerEvent) => {
    if (!start) return;
    const p = at(e);
    const big = Math.hypot(p.x - start.x, p.y - start.y) > 6;
    if (big) {
      marks.push(
        tool === 'arrow'
          ? { tool, from: start, to: p }
          : { tool, rect: rectFrom(start, p) }
      );
      undone.length = 0;
    }
    start = null;
    draft = null;
    redraw();
  };
  canvas.addEventListener('pointerup', finish);
  canvas.addEventListener('pointercancel', () => {
    start = null;
    draft = null;
    redraw();
  });

  return new Promise((resolve) => {
    const close = (result: Blob | null) => {
      document.removeEventListener('keydown', onKey, true);
      backdrop.remove();
      image.close();
      resolve(result);
    };
    const done = async () => {
      doneBtn.disabled = true;
      try {
        close(await encodeForReport(render(image, marks)));
      } catch {
        doneBtn.disabled = false;
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (!isTop(backdrop)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        close(null);
      } else if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      } else if (
        e.key === 'Enter' &&
        !(e.target instanceof HTMLButtonElement)
      ) {
        e.preventDefault();
        void done();
      } else if (!mod && !e.altKey) {
        const t = TOOLS.find((x) => x.key === e.key.toLowerCase());
        if (t && !(e.target instanceof HTMLInputElement)) setTool(t.id);
      }
    };
    document.addEventListener('keydown', onKey, true);
    const doneBtn = button('Done', () => void done(), 'accent-btn');
    const backdrop = el(
      'div',
      { class: 'dlg-backdrop' },
      el(
        'div',
        { class: 'dlg rp-markup', role: 'dialog', 'aria-label': title },
        el('div', { class: 'dlg-head' }, el('h2', {}, title)),
        el(
          'div',
          { class: 'dlg-body rp-markup-body' },
          el(
            'div',
            {
              class: 'rp-markup-tools',
              role: 'toolbar',
              'aria-label': 'Markup tools',
            },
            ...toolButtons,
            el('span', { class: 'rp-sep' }),
            undoBtn,
            redoBtn
          ),
          hint,
          el('div', { class: 'rp-markup-stage' }, canvas),
          el(
            'div',
            { class: 'dlg-actions' },
            button('Cancel', () => close(null), 'quiet-btn'),
            doneBtn
          )
        )
      )
    );
    setTool('box');
    redraw();
    showModal(backdrop);
    doneBtn.focus();
  });
}
