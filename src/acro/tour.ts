/**
 * What's new in 2.0: a short tour of cards, shown once after updating to
 * 2.0 and from Help ▸ What's new. Loaded only when it's shown (with its
 * styles, tour.css). Every animation moves only transforms, opacity and
 * small strokes, runs only on the card shown, and stops with Reduce motion.
 */
import './tour.css';
import { showModal } from './modal';

export interface TourActions {
  /** Reads the page shown aloud; false when no PDF is open */
  readAloud(): boolean;
  /** Opens Report a problem */
  report(): void;
  /** Opens the full release notes */
  notes(): void;
  /** Says something briefly (the app's toast) */
  say(message: string): void;
  /** The keys for a command, as the app shows them ("⇧+Ctrl+V") */
  shortcut(id: string): string;
}

type Child = Node | string | null | false | undefined;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...(children.filter(Boolean) as (Node | string)[]));
  return e;
}

const SVG = 'http://www.w3.org/2000/svg';
/** An SVG drawing from markup written here (no outside input) */
function svg(viewBox: string, cls: string, inner: string): SVGSVGElement {
  const doc = new DOMParser().parseFromString(
    `<svg xmlns="${SVG}" viewBox="${viewBox}">${inner}</svg>`,
    'image/svg+xml'
  );
  const s = document.importNode(
    doc.documentElement,
    true
  ) as unknown as SVGSVGElement;
  s.setAttribute('class', cls);
  s.setAttribute('aria-hidden', 'true');
  return s;
}

/** A card's picture: the parts animate in turn (--i staggers them) */
const part = (cls: string, i: number, ...children: Child[]) =>
  el('div', { class: cls, style: `--i:${i}` }, ...children);

/* ---- the pictures ---------------------------------------------------- */

function helloArt(): HTMLElement {
  // A paper plane loops up across the stage, its dashed trail drawn behind
  // it, and lands by the logo and "2.0"
  const trail = svg(
    '0 0 360 200',
    'tour-trail',
    `<path pathLength="1" d="M18 170 C 90 160, 110 60, 180 80 S 290 150, 330 46"/>`
  );
  const plane = svg(
    '0 0 24 24',
    'tour-plane',
    `<path d="M2 11.5 22 3l-6.5 18-3.6-7.4Z" fill="currentColor"/><path d="M11.9 13.6 22 3" stroke="rgb(0 0 0 / .18)" stroke-width="1.2"/>`
  );
  return el(
    'div',
    { class: 'tour-art tour-hello' },
    trail,
    el('div', { class: 'tour-plane-wrap' }, plane),
    part('tour-hello-logo app-logo', 0),
    part(
      'tour-hello-num',
      1,
      ...[...'2.0'].map((c, i) =>
        el('span', { style: `--j:${i}` }, c === '.' ? '.' : c)
      )
    )
  );
}

function readArt(): HTMLElement {
  // A page whose words light up one after another while the speaker's
  // waves pulse: 12 words, so the highlight keyframes work in twelfths
  const widths = [34, 52, 26, 44, 30, 58, 40, 28, 50, 36, 46, 24];
  const words = widths.map((w, i) =>
    el('span', {
      class: i === 5 ? 'tour-word is-lit' : 'tour-word',
      style: `--i:${i};width:${w}px`,
    })
  );
  const lines = [words.slice(0, 4), words.slice(4, 7), words.slice(7, 12)];
  return el(
    'div',
    { class: 'tour-art tour-read' },
    part(
      'tour-page',
      0,
      el('div', { class: 'tour-page-head' }),
      ...lines.map((l) => el('div', { class: 'tour-line' }, ...l))
    ),
    part(
      'tour-speaker',
      1,
      svg(
        '0 0 24 24',
        'tour-speaker-ic',
        `<path d="M4 9.5h3.2L12 5.5v13l-4.8-4H4z" fill="currentColor"/>`
      ),
      el('span', { class: 'tour-wave', style: '--w:0' }),
      el('span', { class: 'tour-wave', style: '--w:1' }),
      el('span', { class: 'tour-wave', style: '--w:2' })
    )
  );
}

function shareArt(): HTMLElement {
  // The PDF in the middle; email, chat and copy pop up around it and
  // little sparks run out to each along dotted paths
  const paths = svg(
    '0 0 360 200',
    'tour-share-paths',
    `<path d="M180 108 C 150 80, 110 70, 78 64"/>
     <path d="M180 100 C 180 70, 180 50, 180 30"/>
     <path d="M180 108 C 210 80, 250 70, 282 64"/>`
  );
  const chip = (i: number, cls: string, inner: string) =>
    part(`tour-chip ${cls}`, i, svg('0 0 24 24', 'tour-chip-ic', inner));
  // (at the picture's top left, so their paths start from its corner)
  const sparks = [0, 1, 2].map((i) =>
    el('span', { class: `tour-spark s${i}`, style: `--s:${i}` })
  );
  return el(
    'div',
    { class: 'tour-art tour-share' },
    paths,
    ...sparks,
    part(
      'tour-doc',
      0,
      el('span', { class: 'tour-doc-tag' }, 'PDF'),
      el('span', { class: 'tour-doc-line' }),
      el('span', { class: 'tour-doc-line' }),
      el('span', { class: 'tour-doc-line short' })
    ),
    chip(
      1,
      'c-mail',
      `<rect x="3" y="5.5" width="18" height="13" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m4 7 8 6 8-6" fill="none" stroke="currentColor" stroke-width="1.8"/>`
    ),
    chip(
      2,
      'c-chat',
      `<path d="M12 4c4.7 0 8.5 3.2 8.5 7.2s-3.8 7.2-8.5 7.2c-1 0-2-.2-2.9-.5L4.5 19.5l1.2-3.8C4.3 14.4 3.5 12.9 3.5 11.2 3.5 7.2 7.3 4 12 4Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>`
    ),
    chip(
      3,
      'c-copy',
      `<rect x="8" y="8" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" fill="none" stroke="currentColor" stroke-width="1.8"/>`
    )
  );
}

function reportArt(): HTMLElement {
  // A report being written: the text types itself, a screenshot slides in,
  // and a check draws as it's sent
  return el(
    'div',
    { class: 'tour-art tour-report' },
    part(
      'tour-form',
      0,
      el('div', { class: 'tour-form-title' }),
      el('div', { class: 'tour-type', style: '--t:0' }),
      el('div', { class: 'tour-type', style: '--t:1' }),
      el('div', { class: 'tour-type short', style: '--t:2' }),
      el(
        'div',
        { class: 'tour-shot' },
        el('span', { class: 'tour-shot-bar' }),
        el('span', { class: 'tour-shot-glow' })
      ),
      el('div', { class: 'tour-send' }, 'Send')
    ),
    part(
      'tour-sent',
      1,
      svg(
        '0 0 48 48',
        'tour-check',
        `<circle cx="24" cy="24" r="20" pathLength="1"/><path d="m15 24.5 6 6 12-13" pathLength="1"/>`
      )
    )
  );
}

function langArt(): HTMLElement {
  // A line of Arabic being edited, its caret blinking, while words in other
  // scripts float up around it
  const words = ['हिन्दी', 'ไทย', '한국어', 'Tiếng Việt', 'עברית', 'தமிழ்'];
  return el(
    'div',
    { class: 'tour-art tour-lang' },
    part(
      'tour-edit',
      0,
      el(
        'span',
        { class: 'tour-edit-text', dir: 'rtl', lang: 'ar' },
        'مرحبا بالعالم'
      ),
      el('span', { class: 'tour-caret' })
    ),
    ...words.map((w, k) =>
      el('span', { class: `tour-script w${k}`, style: `--k:${k}` }, w)
    )
  );
}

function linuxArt(): HTMLElement {
  // A terminal starts Paperwing, and its three packages drop in below
  return el(
    'div',
    { class: 'tour-art tour-linux' },
    part(
      'tour-term',
      0,
      el(
        'div',
        { class: 'tour-term-bar' },
        el('span', {}),
        el('span', {}),
        el('span', {})
      ),
      el(
        'div',
        { class: 'tour-term-line' },
        el('span', { class: 'tour-prompt' }, '$'),
        el('span', { class: 'tour-cmd' }, './Paperwing.AppImage'),
        el('span', { class: 'tour-cursor' })
      )
    ),
    part('tour-pkg p0', 1, 'AppImage'),
    part('tour-pkg p1', 2, '.deb'),
    part('tour-pkg p2', 3, '.rpm')
  );
}

function smoothArt(): HTMLElement {
  // A window settling into halves and quarters of the screen, and a
  // magnifier over a page whose lines stay sharp
  return el(
    'div',
    { class: 'tour-art tour-smooth' },
    part(
      'tour-screen',
      0,
      el('span', { class: 'tour-tile t1' }),
      el('span', { class: 'tour-tile t2' }),
      el('span', { class: 'tour-tile t3' }),
      el('span', { class: 'tour-tile t4' })
    ),
    part(
      'tour-zoom',
      1,
      el(
        'div',
        { class: 'tour-zoom-page' },
        el('span', {}),
        el('span', {}),
        el('span', {}),
        el('span', { class: 'short' })
      )
    )
  );
}

function moreArt(): HTMLElement {
  // Three small cards: pages put in order, a link showing where it goes,
  // and settings an organization manages
  return el(
    'div',
    { class: 'tour-art tour-more' },
    part(
      'tour-mini m0',
      0,
      el(
        'div',
        { class: 'tour-sheets' },
        el('span', { class: 'tour-sheet', style: '--n:0' }, '1'),
        el('span', { class: 'tour-sheet', style: '--n:1' }, '2'),
        el('span', { class: 'tour-sheet', style: '--n:2' }, '3')
      )
    ),
    part(
      'tour-mini m1',
      1,
      el('span', { class: 'tour-link' }, 'paperwingapp.com'),
      el('span', { class: 'tour-url' }, 'https://paperwingapp.com')
    ),
    part(
      'tour-mini m2',
      2,
      svg(
        '0 0 24 24',
        'tour-shield',
        `<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.3 7.5 9.5 4.3-1.2 7.5-4.9 7.5-9.5V6Z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="m8.8 12.2 2.3 2.3 4.3-4.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`
      ),
      el('span', { class: 'tour-toggle' })
    )
  );
}

/* ---- the cards -------------------------------------------------------- */

interface Card {
  id: string;
  kicker: string;
  title: string;
  text: string | ((a: TourActions) => string);
  art: () => HTMLElement;
  action?: { label: string; run: (a: TourActions, close: () => void) => void };
}

const CARDS: Card[] = [
  {
    id: 'hello',
    kicker: 'Paperwing 2.0',
    title: 'A new look, and a lot more',
    text: 'A new icon, brighter colours on Home and a new About. Paperwing now reads aloud, shares in a click, runs on Linux and edits in your language. Here’s a quick look.',
    art: helloArt,
  },
  {
    id: 'read',
    kicker: 'New',
    title: 'Read aloud',
    text: (a) =>
      `Paperwing reads your PDF with your computer’s voices and highlights each word as it goes. Choose the voice, speed and highlight colour. Menu ▸ Read this page aloud, or ${a.shortcut('readPage')}.`,
    art: readArt,
    action: {
      label: 'Read this page aloud',
      run: (a, close) => {
        close();
        if (!a.readAloud())
          a.say('Open a PDF, then choose Menu ▸ Read this page aloud');
      },
    },
  },
  {
    id: 'share',
    kicker: 'New',
    title: 'Share in a click',
    text: 'The Share button above your PDF emails it, sends it to WhatsApp or another app, copies it to paste anywhere, or shows it in its folder.',
    art: shareArt,
    action: {
      label: 'Show me',
      run: (a, close) => {
        close();
        const btn = document.querySelector<HTMLElement>('#share-btn');
        if (btn && btn.getClientRects().length) spotlight(btn);
        else a.say('Open a PDF: Share is in the bar above it');
      },
    },
  },
  {
    id: 'report',
    kicker: 'New',
    title: 'Tell us what’s wrong',
    text: 'Help ▸ Report a problem sends a description straight from the app, with a screenshot or a screen recording if you like. No account needed, and My reports keeps what you’ve sent.',
    art: reportArt,
    action: {
      label: 'Report a problem',
      run: (a, close) => {
        close();
        a.report();
      },
    },
  },
  {
    id: 'languages',
    kicker: 'Better',
    title: 'Edit a PDF in your language',
    text: 'Arabic, Hebrew, Persian, Hindi and the other Indian scripts, Thai, Vietnamese, Chinese, Japanese, Korean and more now edit correctly: letters stay joined, spaces stay put, and right-to-left text keeps its edge.',
    art: langArt,
  },
  {
    id: 'linux',
    kicker: 'New',
    title: 'Paperwing for Linux',
    text: 'An AppImage that runs on any distribution and updates itself, and a .deb and .rpm that install like any other app. Scanning, read aloud, printing and every tool work as on Windows and the Mac.',
    art: linuxArt,
  },
  {
    id: 'smooth',
    kicker: 'Better',
    title: 'Smoother everywhere',
    text: 'Pages stay sharp and centred while you zoom with the wheel, a pinch or the keyboard. Paperwing fits windows down to a quarter of the screen, and scrollbars show only while you scroll.',
    art: smoothArt,
  },
  {
    id: 'more',
    kicker: 'And more',
    title: 'Scanning, links and organizations',
    text: 'Two-sided documents scanned one side at a time come out in order, and the document feeder reads every page whole. Links show where they go before you open them. Organizations can install Paperwing for everyone and manage its settings.',
    art: moreArt,
    action: {
      label: 'All the changes',
      run: (a, close) => {
        close();
        a.notes();
      },
    },
  },
];

/** A soft ring that pulses around a button for a moment, to point at it */
function spotlight(target: HTMLElement): void {
  const r = target.getBoundingClientRect();
  const ring = el('div', { class: 'tour-spotlight', 'aria-hidden': 'true' });
  ring.style.left = `${r.left - 6}px`;
  ring.style.top = `${r.top - 6}px`;
  ring.style.width = `${r.width + 12}px`;
  ring.style.height = `${r.height + 12}px`;
  document.body.append(ring);
  target.focus({ preventScroll: true });
  // (still, with Reduce motion: then it just shows for a moment)
  if (reducedMotion()) setTimeout(() => ring.remove(), 2500);
  else
    ring.addEventListener('animationend', () => ring.remove(), { once: true });
}

const reducedMotion = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---- the dialog -------------------------------------------------------- */

let open: (() => void) | null = null;

export function showTour(actions: TourActions): void {
  if (open) return;
  let step = 0;

  const slides = CARDS.map((c, i) => {
    const text = typeof c.text === 'function' ? c.text(actions) : c.text;
    const slide = el(
      'section',
      {
        class: 'tour-slide',
        'aria-roledescription': 'slide',
        'aria-label': `${i + 1} of ${CARDS.length}: ${c.title}`,
      },
      el('p', { class: 'tour-kicker' }, c.kicker),
      el('h2', { class: 'tour-title' }, c.title),
      el('p', { class: 'tour-text' }, text),
      c.action &&
        el('button', { type: 'button', class: 'tour-action' }, c.action.label)
    );
    slide
      .querySelector('.tour-action')
      ?.addEventListener('click', () => c.action!.run(actions, close));
    return slide;
  });
  const arts = CARDS.map((c) => c.art());

  const stage = el('div', { class: 'tour-stage' }, ...arts);
  const dots = CARDS.map((c, i) => {
    const d = el('button', {
      type: 'button',
      class: 'tour-dot',
      'aria-label': `${c.title} (${i + 1} of ${CARDS.length})`,
    });
    d.addEventListener('click', () => go(i));
    return d;
  });
  const back = el('button', { type: 'button', class: 'tour-back' }, 'Back');
  const next = el('button', { type: 'button', class: 'tour-next' }, 'Next');
  const closeBtn = el('button', {
    type: 'button',
    class: 'tour-close',
    'aria-label': 'Close',
    title: 'Close',
  });
  closeBtn.append(
    svg(
      '0 0 24 24',
      'tour-close-ic',
      `<path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`
    )
  );
  const live = el('div', { class: 'tour-live', 'aria-live': 'polite' });

  const box = el(
    'div',
    {
      class: 'tour',
      role: 'dialog',
      'aria-label': "What's new in Paperwing 2.0",
    },
    // soft colour that drifts behind everything, and moves on with each card
    el(
      'div',
      { class: 'tour-bg', 'aria-hidden': 'true' },
      el('span', { class: 'tour-blob b1' }),
      el('span', { class: 'tour-blob b2' }),
      el('span', { class: 'tour-blob b3' }),
      el('span', { class: 'tour-blob b4' })
    ),
    stage,
    closeBtn,
    // the words and buttons on a pane of frosted glass over the colours
    el(
      'div',
      { class: 'tour-panel' },
      el('div', { class: 'tour-slides' }, ...slides),
      el(
        'div',
        { class: 'tour-foot' },
        el('div', { class: 'tour-dots' }, ...dots),
        el('div', { class: 'tour-nav' }, back, next)
      )
    ),
    live
  );
  const backdrop = el('div', { class: 'dlg-backdrop tour-backdrop' }, box);

  function go(to: number) {
    if (to < 0 || to >= CARDS.length) return;
    const dir = to >= step ? 1 : -1;
    box.style.setProperty('--dir', String(dir));
    step = to;
    box.dataset.step = String(to);
    slides.forEach((s, i) => {
      const on = i === to;
      s.classList.toggle('is-on', on);
      s.toggleAttribute('inert', !on);
      s.setAttribute('aria-hidden', String(!on));
    });
    arts.forEach((a, i) => a.classList.toggle('is-on', i === to));
    dots.forEach((d, i) => {
      d.classList.toggle('is-on', i === to);
      if (i === to) d.setAttribute('aria-current', 'step');
      else d.removeAttribute('aria-current');
    });
    back.classList.toggle('is-hidden', to === 0);
    back.toggleAttribute('inert', to === 0);
    const last = to === CARDS.length - 1;
    next.textContent = last ? 'Get started' : 'Next';
    live.textContent = slides[to].getAttribute('aria-label') ?? '';
  }

  let closing = false;
  function close() {
    if (closing) return;
    closing = true;
    document.removeEventListener('keydown', onKey, true);
    open = null;
    if (reducedMotion()) {
      backdrop.remove();
      return;
    }
    backdrop.classList.add('is-closing');
    // (removed when the fade ends, or soon anyway)
    const done = () => backdrop.remove();
    box.addEventListener('animationend', done, { once: true });
    setTimeout(done, 400);
  }

  const onKey = (e: KeyboardEvent) => {
    const top = [...document.querySelectorAll('.dlg-backdrop')].at(-1);
    if (top !== backdrop) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopImmediatePropagation();
      close();
    } else if (
      (e.key === 'ArrowRight' || e.key === 'ArrowLeft') &&
      !(e.target instanceof HTMLInputElement)
    ) {
      e.preventDefault();
      e.stopImmediatePropagation();
      go(step + (e.key === 'ArrowRight' ? 1 : -1));
    }
  };
  document.addEventListener('keydown', onKey, true);

  back.addEventListener('click', () => go(step - 1));
  next.addEventListener('click', () =>
    step === CARDS.length - 1 ? close() : go(step + 1)
  );
  closeBtn.addEventListener('click', close);
  backdrop.addEventListener(
    'pointerdown',
    (e) => e.target === backdrop && close()
  );

  // Swipe the picture (a touchscreen, a pen or the mouse) to move on
  let from: { x: number; y: number; id: number } | null = null;
  stage.addEventListener('pointerdown', (e) => {
    from = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  stage.addEventListener('pointerup', (e) => {
    if (!from || from.id !== e.pointerId) return;
    const dx = e.clientX - from.x;
    const dy = e.clientY - from.y;
    from = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5)
      go(step + (dx < 0 ? 1 : -1));
  });
  stage.addEventListener('pointercancel', () => (from = null));

  go(0);
  open = close;
  showModal(backdrop);
  queueMicrotask(() => next.focus());
}
