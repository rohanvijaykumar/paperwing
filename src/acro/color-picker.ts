/**
 * A colour picker drawn by the app, so it looks like the rest of it (the
 * browser's own picker for <input type="color"> can't be styled): a square
 * for saturation and brightness, a hue slider, the colour picked from the
 * screen (where the system allows it), and its hex code. Mouse, touch and
 * keyboard (arrow keys; Shift moves further).
 */
import { icon } from './icons';

export interface Hsv {
  /** 0–360 */
  h: number;
  /** 0–1 */
  s: number;
  /** 0–1 */
  v: number;
}

/** "#rgb" or "#rrggbb" (with or without #) → "#rrggbb"; null if it isn't one */
export function normalizeHex(text: string): string | null {
  const t = text.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{6}$/.test(t)) return `#${t}`;
  if (/^[0-9a-f]{3}$/.test(t)) return `#${[...t].map((c) => c + c).join('')}`;
  return null;
}

export function hexToHsv(hex: string): Hsv {
  const n = normalizeHex(hex) ?? '#000000';
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(n.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: max ? d / max : 0, v: max };
}

export function hsvToHex({ h, s, v }: Hsv): string {
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return `#${[f(5), f(3), f(1)]
    .map((c) =>
      Math.round(c * 255)
        .toString(16)
        .padStart(2, '0')
    )
    .join('')}`;
}

const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));

function el(tag: string, cls: string, attrs: Record<string, string> = {}) {
  const e = document.createElement(tag);
  e.className = cls;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

/** Follows a press and drag on `area`, with the point as fractions of it */
function drag(area: HTMLElement, move: (x: number, y: number) => void) {
  const at = (e: PointerEvent) => {
    const r = area.getBoundingClientRect();
    move(
      clamp((e.clientX - r.left) / r.width),
      clamp((e.clientY - r.top) / r.height)
    );
  };
  area.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    area.setPointerCapture(e.pointerId);
    area.querySelector<HTMLElement>('[role="slider"]')?.focus();
    at(e);
    const onMove = (m: PointerEvent) => at(m);
    const up = () => {
      area.removeEventListener('pointermove', onMove);
      area.removeEventListener('pointerup', up);
      area.removeEventListener('pointercancel', up);
    };
    area.addEventListener('pointermove', onMove);
    area.addEventListener('pointerup', up);
    area.addEventListener('pointercancel', up);
  });
}

/** The picker, starting at `initial`; `onChange` gets each new "#rrggbb" */
export function colorPicker(
  initial: string,
  onChange: (hex: string) => void
): HTMLElement {
  let hsv = hexToHsv(initial);
  let hex = normalizeHex(initial) ?? '#000000';

  const root = el('div', 'cp', {
    role: 'group',
    'aria-label': 'Custom colour',
  });
  const sv = el('div', 'cp-sv');
  const svThumb = el('div', 'cp-thumb', {
    role: 'slider',
    tabindex: '0',
    'aria-label': 'Saturation and brightness',
  });
  sv.append(svThumb);

  const hue = el('div', 'cp-hue');
  const hueThumb = el('div', 'cp-thumb', {
    role: 'slider',
    tabindex: '0',
    'aria-label': 'Hue',
    'aria-valuemin': '0',
    'aria-valuemax': '360',
  });
  hue.append(hueThumb);

  const row = el('div', 'cp-row');
  // Picking a colour from anywhere on the screen (Chromium's EyeDropper)
  const EyeDropper = (window as any).EyeDropper;
  if (EyeDropper) {
    const pick = el('button', 'cp-pick', {
      type: 'button',
      'aria-label': 'Pick a colour from the screen',
      title: 'Pick a colour from the screen',
    });
    pick.append(icon('eyedropper', 16));
    pick.addEventListener('click', async () => {
      try {
        const { sRGBHex } = await new EyeDropper().open();
        const picked = normalizeHex(sRGBHex);
        if (picked) set(hexToHsv(picked), picked);
      } catch {
        /* cancelled */
      }
    });
    row.append(pick);
  }
  row.append(hue);

  const preview = el('span', 'cp-preview', { 'aria-hidden': 'true' });
  const input = el('input', 'pref-select cp-hex', {
    type: 'text',
    spellcheck: 'false',
    maxlength: '7',
    'aria-label': 'Hex colour code',
  }) as HTMLInputElement;
  const hexRow = el('label', 'cp-row cp-hex-row');
  const hexLabel = el('span', 'cp-hex-label');
  hexLabel.textContent = 'Hex';
  hexRow.append(preview, hexLabel, input);

  root.append(sv, row, hexRow);

  const paint = (typing = false) => {
    const pure = hsvToHex({ h: hsv.h, s: 1, v: 1 });
    sv.style.setProperty('--cp-hue', pure);
    svThumb.style.left = `${hsv.s * 100}%`;
    svThumb.style.top = `${(1 - hsv.v) * 100}%`;
    svThumb.style.background = hex;
    svThumb.setAttribute(
      'aria-valuetext',
      `saturation ${Math.round(hsv.s * 100)}%, brightness ${Math.round(hsv.v * 100)}%`
    );
    hueThumb.style.left = `${(hsv.h / 360) * 100}%`;
    hueThumb.style.background = pure;
    hueThumb.setAttribute('aria-valuenow', String(Math.round(hsv.h)));
    preview.style.background = hex;
    if (!typing) input.value = hex;
  };
  const set = (next: Hsv, exact?: string, typing = false) => {
    hsv = next;
    const was = hex;
    hex = exact ?? hsvToHex(hsv);
    paint(typing);
    if (hex !== was) onChange(hex);
  };

  drag(sv, (x, y) => set({ h: hsv.h, s: x, v: 1 - y }));
  drag(hue, (x) => set({ ...hsv, h: x * 360 }));

  svThumb.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 0.1 : 0.02;
    const d: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, step],
      ArrowDown: [0, -step],
    };
    const m = d[e.key];
    if (!m) return;
    e.preventDefault();
    set({ h: hsv.h, s: clamp(hsv.s + m[0]), v: clamp(hsv.v + m[1]) });
  });
  hueThumb.addEventListener('keydown', (e) => {
    const step = e.shiftKey ? 30 : 5;
    const d: Record<string, number> = {
      ArrowLeft: -step,
      ArrowDown: -step,
      ArrowRight: step,
      ArrowUp: step,
    };
    if (!(e.key in d)) return;
    e.preventDefault();
    set({ ...hsv, h: clamp(hsv.h + d[e.key], 0, 360) });
  });
  input.addEventListener('input', () => {
    const typed = normalizeHex(input.value);
    if (typed) set(hexToHsv(typed), typed, true);
  });
  // (all of it selected on the way in: a new code replaces the old one)
  input.addEventListener('focus', () => setTimeout(() => input.select()));
  input.addEventListener('blur', () => paint());
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') paint();
  });

  paint();
  return root;
}
