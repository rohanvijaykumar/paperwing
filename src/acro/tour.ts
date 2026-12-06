/**
 * A tour of Paperwing's main features, those new in 2.0 marked as such:
 * shown once after updating to 2.0, from Help ▸ What's new, and from the
 * welcome on a first launch (then without the "New in 2.0"s). Loaded
 * only when it's shown (with its styles, tour.css). The pictures are
 * mockups of the app's own controls.
 * Their animations are light (transforms, opacity, a few colours), run only
 * on the card shown, and stop with Reduce motion.
 */
import './tour.css';
import { isMac } from './desktop';
import { recommendedTools } from './catalog';
import { icon, toolIcon, type IconName } from './icons';
import { showModal } from './modal';

export interface TourActions {
  /** A first launch: the tour welcomes rather than says what changed */
  welcome?: boolean;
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

/* The pictures below show Paperwing's own controls, drawn at their real
   size in a box (.tour-ui, 720 x 300) that's shrunk to fit the stage. Their
   styles copy the app's (app.css, report.css), under tour- names so a
   change there can't break the tour, and they're only pictures: hidden from
   screen readers, and nothing in them can be clicked. */

const ic = (name: IconName, size = 16) => icon(name, size);
/** Icons the app has that this branch's icon set doesn't (lucide's) */
const shareIc = () =>
  svg(
    '0 0 24 24',
    'ic tour-ic',
    `<path d="M12 2v13M16 6l-4-4-4 4M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`
  );
const mailIc = () =>
  svg(
    '0 0 24 24',
    'ic tour-ic',
    `<rect width="20" height="16" x="2" y="4" rx="2" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>`
  );
/** The mouse pointer that clicks through a picture */
const pointer = (cls: string) =>
  el(
    'div',
    { class: `tour-pointer ${cls}` },
    svg(
      '0 0 24 24',
      'tour-pointer-ic',
      `<path d="M5 3.5v15.2l4.1-3.9 2.6 6 2.7-1.2-2.6-5.9h5.7Z" fill="#fff" stroke="#111" stroke-width="1.4" stroke-linejoin="round"/>`
    )
  );
const ui = (...children: Child[]) =>
  el('div', { class: 'tour-ui' }, ...children);
const wide = (cls: string, ...children: Child[]) =>
  el('div', { class: `tour-art tour-wide ${cls}` }, ui(...children));

const isLinux = !isMac && /Linux/.test(navigator.userAgent);

/** One of the app's menu items with a line under its name */
const menuItem = (i: number, iconEl: Node | null, name: string, hint: string) =>
  el(
    'div',
    { class: 'tour-mi', style: `--m:${i}` },
    el('span', { class: 'tour-mi-icon' }, iconEl),
    el(
      'span',
      { class: 'tour-mi-label' },
      el('span', {}, name),
      el('span', { class: 'tour-mi-hint' }, hint)
    )
  );

function readArt(): HTMLElement {
  // A page being read: the highlight moves word by word (24 words, so the
  // keyframes work in 24ths) under the read-aloud controls
  const read =
    'Thank you for sending the signed lease. Everything is in order, and your keys will be ready at the front desk on Friday morning.';
  const words = read
    .split(' ')
    .map((w, k) =>
      el(
        'span',
        { class: k === 7 ? 'tour-rw is-lit' : 'tour-rw', style: `--w:${k}` },
        w
      )
    );
  const text: Child[] = [];
  words.forEach((w, k) => text.push(w, k < words.length - 1 ? ' ' : ''));
  const voice = isMac
    ? 'Samantha'
    : isLinux
      ? 'English (America)'
      : 'Microsoft Aria';
  return wide(
    'tour-read',
    part(
      'tour-paper tour-read-page',
      0,
      el('div', { class: 'tour-paper-title' }, 'Welcome to Maple Court'),
      el('p', {}, 'Dear Maya,'),
      el('p', {}, ...text),
      el(
        'p',
        {},
        'If you have any questions before you move in, call us or reply to this email. We look forward to meeting you.'
      )
    ),
    part(
      'tour-ra',
      1,
      el('span', { class: 'tour-ra-btn' }, ic('previous')),
      el('span', { class: 'tour-ra-btn tour-ra-play' }, ic('pause')),
      el('span', { class: 'tour-ra-btn' }, ic('next')),
      el('span', { class: 'tour-ra-btn' }, ic('stop')),
      el('span', { class: 'tour-ra-status' }, 'Reading page 1 of 3'),
      el('span', { class: 'tour-ra-sep' }),
      el(
        'span',
        { class: 'tour-select tour-ra-voice' },
        el('span', {}, voice),
        ic('chevronDown', 14)
      ),
      el(
        'span',
        { class: 'tour-select tour-ra-speed' },
        el('span', {}, '1×'),
        ic('chevronDown', 14)
      ),
      el('span', { class: 'tour-ra-btn' }, ic('volume')),
      el(
        'span',
        { class: 'tour-ra-btn' },
        el('span', { class: 'tour-ra-swatch' })
      )
    )
  );
}

function shareArt(): HTMLElement {
  // The bar above a PDF: the pointer clicks Share, its menu opens, and the
  // pointer runs down the choices
  const app = isMac
    ? {
        name: 'AirDrop, Messages and more…',
        hint: 'Share with macOS: AirDrop, Mail, Messages, Notes',
      }
    : {
        name: 'Share with an app…',
        hint: 'Share with Windows: Outlook, WhatsApp, Phone Link, Nearby sharing',
      };
  const reveal = isMac
    ? 'Show in Finder'
    : isLinux
      ? 'Show in folder'
      : 'Show in File Explorer';
  return wide(
    'tour-share',
    part(
      'tour-win',
      0,
      el(
        'div',
        { class: 'tour-gb' },
        el(
          'div',
          { class: 'tour-gb-tabs' },
          el('span', { class: 'is-active' }, 'All tools'),
          el('span', {}, 'Edit'),
          el('span', {}, 'Convert'),
          el('span', {}, 'E-Sign')
        ),
        el(
          'div',
          { class: 'tour-gb-actions' },
          el(
            'span',
            { class: 'tour-gb-find' },
            'Find text or tools',
            ic('search')
          ),
          el('span', { class: 'tour-gb-sep' }),
          el('span', { class: 'tour-tb-btn' }, ic('save')),
          el('span', { class: 'tour-tb-btn' }, ic('print')),
          el('span', { class: 'tour-gb-pill' }, shareIc(), 'Share')
        )
      ),
      el(
        'div',
        { class: 'tour-canvas' },
        el(
          'div',
          { class: 'tour-paper tour-share-page' },
          el('div', { class: 'tour-paper-title' }, 'Lease agreement'),
          el(
            'p',
            {},
            'This agreement is made between Maple Court Properties and the tenant named below, for the apartment at 14 Maple Court.'
          )
        )
      )
    ),
    el(
      'div',
      { class: 'tour-menu tour-share-menu' },
      menuItem(
        0,
        mailIc(),
        'Email as attachment',
        'A new email with the PDF attached'
      ),
      // (Linux has no system share sheet: the app leaves this out there)
      !isLinux && menuItem(1, shareIc(), app.name, app.hint),
      menuItem(
        isLinux ? 1 : 2,
        ic('copy'),
        'Copy the file',
        `Paste it (${isMac ? '⌘V' : 'Ctrl+V'}) into an email, a chat or a folder`
      ),
      el('div', { class: 'tour-menu-div' }),
      el(
        'div',
        { class: 'tour-mi tour-mi-plain', style: '--m:3' },
        el('span', { class: 'tour-mi-icon' }, ic('folder')),
        el('span', { class: 'tour-mi-label' }, reveal)
      )
    ),
    pointer('tour-share-pointer')
  );
}

function reportArt(): HTMLElement {
  // Report a problem: the summary types itself, a screenshot is taken, Next
  // is clicked, and the app says the report was sent
  return wide(
    'tour-report',
    part(
      'tour-dlg',
      0,
      el(
        'div',
        { class: 'tour-dlg-head' },
        el('span', { class: 'tour-dlg-title' }, 'Report a problem'),
        el('span', { class: 'tour-dlg-x' }, ic('close'))
      ),
      el('div', { class: 'tour-rp-label' }, 'Summary'),
      el(
        'div',
        { class: 'tour-input' },
        el(
          'span',
          { class: 'tour-typed' },
          ...[...'Compress turns photos black'].map((c, k) =>
            el('span', { style: `--c:${k}` }, c)
          )
        ),
        el('span', { class: 'tour-caret' })
      ),
      el(
        'div',
        { class: 'tour-rp-label' },
        'Screenshots and recording',
        el('span', { class: 'tour-rp-optional' }, ' (optional)')
      ),
      el(
        'div',
        { class: 'tour-rp-buttons' },
        el(
          'span',
          { class: 'tour-pill tour-rp-shot' },
          ic('camera'),
          'Take a screenshot'
        ),
        el('span', { class: 'tour-pill' }, ic('video'), 'Record the screen')
      ),
      // the screenshot: a page whose photo came out black
      el(
        'div',
        { class: 'tour-thumb' },
        el('span', { class: 'tour-thumb-bar' }),
        el(
          'span',
          { class: 'tour-thumb-page' },
          el('span', { class: 'tour-thumb-photo' }),
          el('span', { class: 'tour-thumb-line' }),
          el('span', { class: 'tour-thumb-line is-short' })
        )
      ),
      el(
        'div',
        { class: 'tour-dlg-actions' },
        el('span', { class: 'tour-quiet' }, 'Back'),
        el('span', { class: 'tour-accent tour-rp-next' }, 'Next')
      )
    ),
    el(
      'div',
      { class: 'tour-toast' },
      el('span', {}, 'Your report was sent: issue #72'),
      el('b', {}, 'Open')
    )
  );
}

function langArt(): HTMLElement {
  // A text box in Edit a PDF typing one language after another: none comes
  // first for long, and right-to-left ones fill in from the right
  const langs: [string, string, string, 'ltr' | 'rtl'][] = [
    ['Hindi', 'hi', 'नमस्ते, आपका स्वागत है', 'ltr'],
    ['Japanese', 'ja', 'ようこそ、はじめまして', 'ltr'],
    ['Arabic', 'ar', 'أهلاً وسهلاً بكم', 'rtl'],
    ['Thai', 'th', 'ยินดีต้อนรับ สวัสดีครับ', 'ltr'],
    ['Korean', 'ko', '환영합니다, 반갑습니다', 'ltr'],
    ['Hebrew', 'he', 'ברוכים הבאים', 'rtl'],
    ['Vietnamese', 'vi', 'Xin chào, rất vui được gặp', 'ltr'],
    ['Tamil', 'ta', 'வணக்கம், நல்வரவு', 'ltr'],
  ];
  return wide(
    'tour-lang',
    part(
      'tour-paper tour-lang-page',
      0,
      el(
        'div',
        { class: 'tour-tbox' },
        ...langs.map(([, lang, text, dir], k) =>
          el(
            'span',
            { class: `tour-say is-${dir}`, lang, dir, style: `--k:${k}` },
            text
          )
        ),
        el('span', { class: 'tour-tbox-h h1' }),
        el('span', { class: 'tour-tbox-h h2' }),
        el('span', { class: 'tour-tbox-h h3' }),
        el('span', { class: 'tour-tbox-h h4' })
      ),
      el('span', { class: 'tour-gline' }),
      el('span', { class: 'tour-gline' }),
      el('span', { class: 'tour-gline is-short' })
    ),
    part(
      'tour-lang-names',
      1,
      ...langs.map(([name], k) =>
        el('span', { class: 'tour-lang-name', style: `--k:${k}` }, name)
      )
    )
  );
}

function homeArt(): HTMLElement {
  // Home as it opens: the sweep of colour, the welcome, the drop box and
  // the recommended tools (the app's own list, icons and colours)
  return wide(
    'tour-homeart',
    part(
      'tour-win tour-home',
      0,
      el('span', { class: 'tour-home-sheen' }),
      el(
        'div',
        { class: 'tour-home-bar' },
        el('span', { class: 'tour-home-menu' }, ic('menu'), 'Menu'),
        el('span', { class: 'tour-home-tab' }, ic('home')),
        el('span', { class: 'tour-home-create' }, ic('plus', 14), 'Create')
      ),
      el(
        'div',
        { class: 'tour-home-welcome' },
        el(
          'span',
          { class: 'tour-home-brand' },
          el('span', { class: 'app-logo tour-home-logo' }),
          'Welcome to Paperwing.'
        ),
        el('span', { class: 'tour-home-search' }, ic('search'), 'Search')
      ),
      el(
        'div',
        { class: 'tour-home-body' },
        el(
          'div',
          { class: 'tour-home-head' },
          el('b', {}, 'Recommended tools for you'),
          el('span', { class: 'tour-pill tour-home-all' }, 'See all tools')
        ),
        el(
          'div',
          { class: 'tour-home-drop' },
          el(
            'div',
            { class: 'tour-home-drop-in' },
            el('b', {}, 'Open a PDF to get started'),
            el('span', {}, 'Drag and drop a file here, or'),
            el('span', { class: 'tour-accent' }, 'Select a file')
          )
        ),
        el(
          'div',
          { class: 'tour-home-cards' },
          ...recommendedTools().map((t, k) =>
            el(
              'div',
              { class: 'tour-home-card', style: `--k:${k}` },
              el(
                'span',
                { class: 'tour-home-ic', style: `--c:${t.color}` },
                toolIcon(t.icon, t.color, 22)
              ),
              el('b', {}, t.name),
              el('span', {}, t.desc)
            )
          )
        )
      )
    )
  );
}

function signArt(): HTMLElement {
  // A form filled in on the page (pdf.js's fields, as Paperwing shows
  // them): the name and date type, the box ticks, and a signature is drawn
  const typed = (text: string, from: number) =>
    el(
      'span',
      { class: 'tour-typed' },
      ...[...text].map((c, k) =>
        el('span', { style: `--c:${k};--from:${from}s` }, c)
      )
    );
  return wide(
    'tour-sign',
    part(
      'tour-paper tour-sign-page',
      0,
      el('div', { class: 'tour-paper-title' }, 'Rental application'),
      el(
        'div',
        { class: 'tour-sign-row' },
        el(
          'label',
          {},
          'Full name',
          el('span', { class: 'tour-field' }, typed('Maya Patel', 0.8))
        ),
        el(
          'label',
          {},
          'Move-in date',
          el('span', { class: 'tour-field' }, typed('January 15, 2027', 1.5))
        )
      ),
      el(
        'div',
        { class: 'tour-sign-agree' },
        el(
          'span',
          { class: 'tour-field tour-field-box' },
          svg(
            '0 0 24 24',
            'tour-tick',
            `<path d="m5 12.5 4.5 4.5L19 7.5" pathLength="1"/>`
          )
        ),
        'I agree to the terms of the lease'
      ),
      el(
        'div',
        { class: 'tour-sign-line' },
        svg(
          '0 0 220 60',
          'tour-signature',
          `<path pathLength="1" d="M10 46C14 30 18 14 22 10c2 12 4 24 6 34 4-14 8-28 12-34 2 14 4 26 6 36 6-10 14-16 20-12 4 4-2 10 4 8 8-4 14-12 20-8 6 4 2 12 10 8 10-6 16-14 24-10 6 4 4 12 12 8 10-6 24-10 40-6 14 4 24 2 34-4"/><path class="tour-flourish" pathLength="1" d="M30 53c50 4 120 2 176-7"/>`
        ),
        el('span', {}, 'Signature')
      )
    )
  );
}

function toolsArt(): HTMLElement {
  // A tool in Paperwing's own panel: Add watermark's options on the left,
  // its watermark previewing live on the page as the opacity is dragged
  return wide(
    'tour-tools',
    part(
      'tour-win',
      0,
      el(
        'div',
        { class: 'tour-gb' },
        el(
          'div',
          { class: 'tour-gb-tabs' },
          el('span', { class: 'is-active' }, 'All tools'),
          el('span', {}, 'Edit'),
          el('span', {}, 'Convert'),
          el('span', {}, 'E-Sign')
        )
      ),
      el(
        'div',
        { class: 'tour-body' },
        el(
          'div',
          { class: 'tour-lp tour-tp' },
          el(
            'div',
            { class: 'tour-tp-head' },
            ic('arrowLeft'),
            el('b', {}, 'Add watermark')
          ),
          el('div', { class: 'tour-tp-label' }, 'Text'),
          el('div', { class: 'tour-tp-field' }, 'CONFIDENTIAL'),
          el(
            'div',
            { class: 'tour-tp-label' },
            'Opacity',
            el('span', { class: 'tour-tp-value' })
          ),
          el(
            'div',
            { class: 'tour-tp-slider' },
            el('span', { class: 'tour-tp-fill' }),
            el('span', { class: 'tour-tp-thumb' })
          ),
          el('div', { class: 'tour-tp-run' }, 'Add watermark')
        ),
        el(
          'div',
          { class: 'tour-canvas' },
          el(
            'div',
            { class: 'tour-paper tour-tools-page' },
            el('div', { class: 'tour-paper-title' }, 'Quarterly report'),
            el(
              'p',
              {},
              'Sales grew in every region this quarter, led by the new stores in the north.'
            ),
            el('span', { class: 'tour-wm' }, 'CONFIDENTIAL')
          )
        )
      )
    )
  );
}

function undoArt(): HTMLElement {
  // Undo beside Save: a right-click lists every step, and the pointer goes
  // back three at once
  const step = (i: number, name: string, keys: string, redo = false) =>
    el(
      'div',
      { class: 'tour-mi tour-mi-plain tour-undo-mi', style: `--m:${i}` },
      el('span', { class: 'tour-mi-icon' }, ic(redo ? 'redo' : 'undo')),
      el('span', { class: 'tour-mi-label' }, el('span', {}, name)),
      keys && el('span', { class: 'tour-mi-key' }, keys)
    );
  return wide(
    'tour-undo',
    part(
      'tour-win',
      0,
      el(
        'div',
        { class: 'tour-gb' },
        el(
          'div',
          { class: 'tour-gb-tabs' },
          el('span', { class: 'is-active' }, 'All tools'),
          el('span', {}, 'Edit'),
          el('span', {}, 'Convert')
        ),
        el(
          'div',
          { class: 'tour-gb-actions' },
          el('span', { class: 'tour-tb-btn tour-undo-btn' }, ic('undo')),
          el('span', { class: 'tour-tb-btn' }, ic('redo')),
          el('span', { class: 'tour-gb-sep' }),
          el('span', { class: 'tour-tb-btn' }, ic('save')),
          el('span', { class: 'tour-tb-btn' }, ic('print')),
          el('span', { class: 'tour-gb-pill tour-undo-save' }, 'Save a copy')
        )
      ),
      el(
        'div',
        { class: 'tour-canvas' },
        el(
          'div',
          { class: 'tour-paper tour-undo-page' },
          el('div', { class: 'tour-paper-title' }, 'Quarterly report'),
          el(
            'p',
            {},
            'Sales grew in every region this quarter, led by the new stores in the north.'
          ),
          el('span', { class: 'tour-undo-oval' }),
          el('span', { class: 'tour-wm tour-undo-wm' }, 'DRAFT')
        )
      )
    ),
    part(
      'tour-menu tour-undo-menu',
      1,
      step(0, 'Add watermark', ''),
      step(1, 'Add oval', '2 steps'),
      step(2, 'Rotate pages', '3 steps'),
      el('div', { class: 'tour-menu-div' }),
      step(3, 'Delete page', '', true)
    ),
    pointer('tour-undo-pointer')
  );
}

function scanArt(): HTMLElement {
  // Scanned fronts (1, 3, 5) then backs (2, 4, 6): the Reorder menu's
  // Interleave is chosen and the pages fall into order
  const scanned = [1, 3, 5, 2, 4, 6];
  return wide(
    'tour-scan',
    part(
      'tour-reorder',
      0,
      el(
        'span',
        { class: 'tour-pill tour-reorder-btn' },
        ic('reorder'),
        'Reorder',
        ic('chevronDown', 14)
      ),
      el(
        'div',
        { class: 'tour-menu' },
        menuItem(
          0,
          null,
          'Interleave',
          'Fronts and backs scanned as two batches, both in the same order'
        ),
        menuItem(
          1,
          null,
          'Deinterleave',
          'Undoes Interleave: odd pages first, then even pages'
        ),
        menuItem(2, null, 'Reverse order', 'Last page first')
      )
    ),
    part(
      'tour-scan-pages',
      1,
      ...scanned.map((p, a) =>
        el(
          'span',
          {
            class: 'tour-scan-page',
            // (where it was scanned, where it goes, and a hop if it moves)
            style: `--a:${a};--b:${p - 1};--h:${a === p - 1 ? 0 : 1}`,
          },
          el('span', { class: 'tour-scan-lines' }),
          el('b', {}, String(p))
        )
      )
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

/* ---- the cards -------------------------------------------------------- */

interface Card {
  id: string;
  /** What changed in 2.0 ("New in 2.0"): shown after an update only */
  kicker: string;
  title: string;
  text: string | ((a: TourActions) => string);
  art: () => HTMLElement;
  action?: {
    label: string;
    run: (a: TourActions, close: () => void) => void;
    /** (only after an update: the release notes, say) */
    updateOnly?: boolean;
  };
}

/** Paperwing's main features, one card each; those new or better in 2.0
 *  say so after an update */
const CARDS: Card[] = [
  {
    id: 'hello',
    kicker: 'Paperwing 2.0',
    title: 'A new look, and a lot more',
    text: 'Every tool now opens in Paperwing’s own panels, any change can be undone, and Paperwing reads aloud, shares in a click and runs on Linux. Plus a new icon, brighter colours on Home and a new About. Here’s a quick look.',
    art: homeArt,
  },
  {
    id: 'edit',
    kicker: 'Better in 2.0',
    title: 'Edit text and images',
    text: 'Change any line, swap an image or fix a number, right on the page. Arabic, Hebrew, Hindi, Thai, Chinese, Japanese, Korean and more now edit correctly, with letters joined and spaces in place.',
    art: langArt,
  },
  {
    id: 'sign',
    kicker: '',
    title: 'Fill in and sign',
    text: 'Fill in forms right on the page and add your signature. Or sign digitally, with a smart card or a certificate on your computer.',
    art: signArt,
  },
  {
    id: 'tools',
    kicker: 'Better in 2.0',
    title: 'Every tool, right by your page',
    text: 'More than 100 free tools, from Combine and Compress to Redact and Compare, now open in Paperwing’s own panel beside your PDF. Watermarks, stamps and page numbers show on the page as you set them up.',
    art: toolsArt,
  },
  {
    id: 'undo',
    kicker: 'New in 2.0',
    title: 'Undo anything',
    text: (a) =>
      `Undo and Redo beside Save take back any change: an edit, a markup, a tool applied to the pages. Right-click either one to see every step and go back several at once. Or press ${a.shortcut('undo')}.`,
    art: undoArt,
  },
  {
    id: 'scan',
    kicker: 'Better in 2.0',
    title: 'Scan to PDF',
    text: 'Scan from any scanner straight into a PDF, cleaned up and searchable. Two-sided documents scanned one side at a time come out in order.',
    art: scanArt,
  },
  {
    id: 'read',
    kicker: 'New in 2.0',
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
    kicker: 'New in 2.0',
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
    kicker: 'New in 2.0',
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
    id: 'linux',
    kicker: 'New in 2.0',
    title: 'On Windows, the Mac and Linux',
    text: 'On Linux, an AppImage runs on any distribution and updates itself, and a .deb and .rpm install like any other app. Scanning, read aloud, printing and every tool work everywhere.',
    art: linuxArt,
    action: {
      label: 'All the changes',
      run: (a, close) => {
        close();
        a.notes();
      },
      updateOnly: true,
    },
  },
];

/** The first card, for someone who's just installed Paperwing */
const WELCOME = {
  kicker: 'Welcome',
  title: 'Welcome to Paperwing',
  text: 'A free PDF editor for your desktop. It works offline, and nothing you open is uploaded. Here’s a quick look at what it does.',
};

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

  const slides = CARDS.map((card, i) => {
    // (welcoming someone new: "New" and "Better" mean nothing yet)
    const c = !actions.welcome
      ? card
      : card.id === 'hello'
        ? { ...card, ...WELCOME }
        : {
            ...card,
            kicker: '',
            action: card.action?.updateOnly ? undefined : card.action,
          };
    const text = typeof c.text === 'function' ? c.text(actions) : c.text;
    const slide = el(
      'section',
      {
        class: 'tour-slide',
        'aria-roledescription': 'slide',
        'aria-label': `${i + 1} of ${CARDS.length}: ${c.title}`,
      },
      c.kicker && el('p', { class: 'tour-kicker' }, c.kicker),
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
      'aria-label': actions.welcome
        ? 'Welcome to Paperwing'
        : "What's new in Paperwing 2.0",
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
