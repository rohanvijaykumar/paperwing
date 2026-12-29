/**
 * What's new in 2.2, as a tour of cards: shown once after updating to 2.2
 * from an older version and from Help ▸ What's new (tour-deck.ts says
 * when). A first launch's welcome uses it too, with cards about
 * Paperwing's main features instead. Loaded only when it's shown (with its
 * styles, tour.css). The pictures are mockups of the app's own controls.
 * Their animations are light (transforms, opacity, a few colours), run only
 * on the card shown, and stop with Reduce motion.
 */
import './tour.css';
import { desktop, isMac } from './desktop';
import { getTool, recommendedTools } from './catalog';
import { icon, toolIcon, type IconName } from './icons';
import { showModal } from './modal';
import { TOUR_FOR, showsCard } from './tour-deck';

export interface TourActions {
  /** A first launch: the tour welcomes rather than says what changed */
  welcome?: boolean;
  /** The version updated from ('0.0.0': one too old to say), if known:
   *  an earlier version's cards are for those updating from before it */
  from?: string;
  /** Reads the page shown aloud; false when no PDF is open */
  readAloud(): boolean;
  /** Opens Report a problem */
  report(): void;
  /** Opens My reports */
  myReports(): void;
  /** Opens a tool (catalog.ts's id); false when it needs an open PDF and
   *  there's none */
  tool(id: string): boolean;
  /** Opens the manual */
  manual(): void;
  /** Opens Preferences */
  preferences(): void;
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

/* ---- 2.2's pictures ---------------------------------------------------- */

/** A tool's icon in its colour, as the app shows it (the catalog's) */
const appIcon = (id: string, size = 18): Node | null => {
  const t = getTool(id);
  return t ? toolIcon(t.icon, t.color, size) : null;
};
/** A tick, drawn on as it's shown */
const tick = (cls = 'tour-tick') =>
  svg('0 0 24 24', cls, `<path d="m5 12.5 4.5 4.5L19 7.5" pathLength="1"/>`);
/** One of the app's checkboxes (ticked: the accent colour, a white tick) */
const checkbox = (on = true) =>
  el('span', { class: `tour-check${on ? ' is-on' : ''}` }, on && tick());
/** Words that type themselves, a character at a time from `from` seconds */
const typing = (text: string, from: number, cls = '') =>
  el(
    'span',
    { class: `tour-typed ${cls}`.trim() },
    ...[...text].map((c, k) =>
      el('span', { style: `--c:${k};--from:${from}s` }, c)
    )
  );

function helloArt(): HTMLElement {
  // What 2.2 brings, as Home's tool cards (the app's icons and colours):
  // they come in, then each lifts in turn
  const cards: [Node | null, string, string, string][] = [
    [
      appIcon('pdf-workflow', 24),
      getTool('pdf-workflow')?.color ?? '',
      'Batch actions',
      'A list of steps, run on many files at once',
    ],
    [
      appIcon('redact', 24),
      getTool('redact')?.color ?? '',
      'Find text & redact',
      'Phone numbers, emails, dates and more',
    ],
    [
      appIcon('form-creator', 24),
      getTool('form-creator')?.color ?? '',
      'Forms that calculate',
      'Format, Validate, Calculate and Actions',
    ],
    [
      ic('pageDisplay', 22),
      '',
      'Page display',
      'A page or two at a time, and Split view',
    ],
  ];
  return wide(
    'tour-hello',
    ...cards.map(([iconEl, color, name, desc], k) =>
      el(
        'div',
        {
          class: 'tour-hello-card',
          style: `--i:${k};--k:${k}${color ? `;--c:${color}` : ''}`,
        },
        el('span', { class: 'tour-hello-ic' }, iconEl),
        el(
          'span',
          { class: 'tour-hello-words' },
          el('b', {}, name),
          el('span', {}, desc)
        )
      )
    )
  );
}

function batchArt(): HTMLElement {
  // A built-in action run on four files (a 10s loop): its steps on the
  // left, lit in turn as each file goes through them; on the right the
  // run, each file waiting, working, then done with the file it made
  const steps: [string, string, string][] = [
    ['flatten-pdf', 'Flatten PDF', 'Usual options'],
    ['remove-metadata', 'Remove metadata', 'Usual options'],
    ['bates-numbering', 'Bates numbering', 'Prompt user'],
    ['pdf-to-pdfa', 'PDF to PDF/A', 'Usual options'],
  ];
  const files = [
    'Lease agreement',
    'Exhibit A',
    'Witness statement',
    'Invoice 2041',
  ];
  return wide(
    'tour-batch',
    part(
      'tour-ba-action',
      0,
      el('div', { class: 'tour-ba-title' }, 'Prepare documents for court'),
      el('div', { class: 'tour-ba-label' }, 'Steps'),
      el(
        'div',
        { class: 'tour-ba-steps' },
        ...steps.map(([id, name, sum], j) =>
          el(
            'div',
            { class: 'tour-ba-step', style: `--j:${j}` },
            el('span', { class: 'tour-ba-lit' }),
            el('span', { class: 'tour-ba-num' }, String(j + 1)),
            el('span', { class: 'tour-ba-icon' }, appIcon(id)),
            el('span', { class: 'tour-ba-name' }, name),
            el('span', { class: 'tour-ba-sum' }, sum)
          )
        )
      )
    ),
    part(
      'tour-ba-run',
      1,
      el(
        'div',
        { class: 'tour-ba-head' },
        el('span', { class: 'tour-ba-status' }),
        el('span', { class: 'tour-pill tour-ba-stop' }, ic('stop', 14), 'Stop'),
        el('span', { class: 'tour-accent tour-ba-done' }, 'Done')
      ),
      el(
        'div',
        { class: 'tour-ba-bar' },
        el('span', { class: 'tour-ba-fill' })
      ),
      el(
        'div',
        { class: 'tour-ba-files' },
        ...files.map((name, k) =>
          el(
            'div',
            { class: `tour-ba-row r${k}` },
            el(
              'span',
              { class: 'tour-ba-state' },
              el('span', { class: 'tour-ba-wait' }, ic('clock')),
              el('span', { class: 'tour-ba-spin' }, ic('refresh')),
              el('span', { class: 'tour-ba-ok' }, ic('check'))
            ),
            el(
              'span',
              { class: 'tour-ba-main' },
              el('span', { class: 'tour-ba-file' }, `${name}.pdf`),
              el(
                'span',
                { class: 'tour-ba-sub' },
                el('span', { class: 'tour-ba-doing' }),
                el(
                  'span',
                  { class: 'tour-ba-out' },
                  ic('file', 14),
                  `${name}_bates.pdf`
                )
              )
            )
          )
        )
      )
    )
  );
}

function redactArt(): HTMLElement {
  // Find text & redact looking for patterns: the results come in and are
  // lit on the page, they're marked (red outlines), then applied: black
  // boxes, with no words on them (marks have none unless asked for)
  const found: [string, string][] = [
    ['on ', 'March 5, 2026'],
    ['call ', '(555) 201-4417'],
    ['to ', 'maya.patel@example.com'],
    ['card ', '4111 1111 1111 1111'],
  ];
  const hit = (k: number) =>
    el('span', { class: 'tour-rf-hit', style: `--k:${k}` }, found[k][1]);
  return wide(
    'tour-redact',
    part(
      'tour-lp tour-rf',
      0,
      el('div', { class: 'tour-tp-label' }, 'Search for'),
      el(
        'div',
        { class: 'tour-seg' },
        el('span', {}, 'Word or phrase'),
        el('span', {}, 'Word list'),
        el('span', { class: 'is-on' }, 'Patterns')
      ),
      el('div', { class: 'tour-rf-summary' }, '4 results on 1 page'),
      el(
        'div',
        { class: 'tour-rf-list' },
        ...found.map(([before, text], k) =>
          el(
            'div',
            { class: 'tour-rf-row', style: `--k:${k}` },
            checkbox(),
            el(
              'span',
              { class: 'tour-rf-snip' },
              el('span', {}, before),
              el('mark', {}, text)
            )
          )
        )
      ),
      el(
        'div',
        { class: 'tour-accent tour-rf-mark' },
        'Mark 4 results for redaction'
      ),
      el('div', { class: 'tour-tp-run tour-rf-apply' }, 'Apply 4 marks')
    ),
    part(
      'tour-paper tour-rf-page',
      1,
      el('div', { class: 'tour-paper-title' }, 'Tenant record'),
      el(
        'p',
        {},
        'Maya Patel moved in on ',
        hit(0),
        '. To reach her, call ',
        hit(1),
        ' or write to ',
        hit(2),
        '.'
      ),
      el(
        'p',
        {},
        'Rent is paid on the first of each month by card ',
        hit(3),
        '.'
      ),
      el('span', { class: 'tour-gline' }),
      el('span', { class: 'tour-gline is-short' })
    )
  );
}

function formsArt(): HTMLElement {
  // An order form filled in: each amount typed shows as currency (Format)
  // when the next field is reached, and the total works itself out
  // (Calculate), as the field's Calculate tab says
  const rows: [string, string, string, number][] = [
    ['Paper, A4', '24', '$24.00', 0.9],
    ['Ink cartridges', '36.5', '$36.50', 2.0],
    ['Folders', '8.75', '$8.75', 3.1],
  ];
  const totals = ['$0.00', '$24.00', '$60.50', '$69.25'];
  return wide(
    'tour-forms',
    part(
      'tour-paper tour-fm-page',
      0,
      el('div', { class: 'tour-paper-title' }, 'Order form'),
      ...rows.map(([label, raw, shown, from], k) =>
        el(
          'div',
          { class: 'tour-fm-row', style: `--k:${k};--from:${from}s` },
          el('span', {}, label),
          el(
            'span',
            { class: 'tour-field tour-fm-field' },
            typing(raw, from, 'tour-fm-raw'),
            el('span', { class: 'tour-fm-shown' }, shown)
          )
        )
      ),
      el(
        'div',
        { class: 'tour-fm-row tour-fm-total' },
        el('b', {}, 'Total'),
        el(
          'span',
          { class: 'tour-field tour-fm-field' },
          ...totals.map((t, k) =>
            el('span', { class: 'tour-fm-sum', style: `--k:${k}` }, t)
          )
        )
      )
    ),
    part(
      'tour-ff',
      1,
      el(
        'div',
        { class: 'tour-ff-head' },
        el('b', {}, 'Form fields'),
        el('span', { class: 'tour-ff-name' }, ic('text', 14), 'total')
      ),
      el(
        'div',
        { class: 'tour-seg tour-ff-tabs' },
        ...[
          'General',
          'Appearance',
          'Options',
          'Format',
          'Validate',
          'Calculate',
          'Actions',
        ].map((t) => el('span', { class: t === 'Calculate' ? 'is-on' : '' }, t))
      ),
      el(
        'div',
        { class: 'tour-radio' },
        el('span', { class: 'tour-radio-dot' }),
        'Value is not calculated'
      ),
      el(
        'div',
        { class: 'tour-radio is-on' },
        el('span', { class: 'tour-radio-dot' }),
        'Value is the'
      ),
      el(
        'div',
        { class: 'tour-ff-inline' },
        el(
          'span',
          { class: 'tour-select tour-ff-op' },
          el('span', {}, 'sum (+)'),
          ic('chevronDown', 14)
        ),
        el('span', {}, 'of the fields')
      ),
      el(
        'div',
        { class: 'tour-ff-inline' },
        el('span', { class: 'tour-ff-input' }, 'paper, ink, folders'),
        el('span', { class: 'tour-pill tour-ff-pick' }, 'Pick…')
      ),
      el(
        'div',
        { class: 'tour-radio' },
        el('span', { class: 'tour-radio-dot' }),
        'Simplified field notation'
      )
    )
  );
}

function displayArt(): HTMLElement {
  // Two-page view with the cover on its own, turned to pages 2 and 3;
  // then Page display on the rail, Split view chosen, and the document
  // again in a pane below, scrolling on its own
  const page = (n: number, cls = '') =>
    el(
      'span',
      { class: `tour-pd-page ${cls}`.trim() },
      n === 1
        ? el(
            'span',
            { class: 'tour-pd-cover' },
            el('b', {}, 'Annual report'),
            el('span', {}, '2026')
          )
        : el('span', { class: 'tour-scan-lines' }),
      el('i', {}, String(n))
    );
  const tickItem = (label: string, on = false, hint = '') =>
    el(
      'div',
      { class: 'tour-mi tour-mi-plain tour-pd-mi' },
      el('span', { class: 'tour-pd-tick' }, on && ic('check', 14)),
      el(
        'span',
        { class: 'tour-mi-label' },
        el('span', {}, label),
        hint && el('span', { class: 'tour-mi-hint' }, hint)
      )
    );
  return wide(
    'tour-display',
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
          { class: 'tour-canvas tour-pd-canvas' },
          el(
            'div',
            { class: 'tour-pd-spread is-cover' },
            el('span', { class: 'tour-pd-gap' }),
            page(1)
          ),
          el('div', { class: 'tour-pd-spread is-turned' }, page(2), page(3)),
          el(
            'div',
            { class: 'tour-pd-split' },
            el(
              'div',
              { class: 'tour-pd-bar' },
              el('b', {}, 'Split view'),
              el('span', { class: 'tour-pd-where' }, 'Page 7 of 12'),
              el('span', { class: 'tour-pd-fill' }),
              ic('zoomOut', 16),
              el('span', {}, '125%'),
              ic('zoomIn', 16),
              ic('close', 16)
            ),
            el(
              'div',
              { class: 'tour-pd-body' },
              el(
                'div',
                { class: 'tour-paper tour-pd-wide' },
                el('div', { class: 'tour-paper-title' }, '7. Definitions'),
                el(
                  'p',
                  {},
                  '“Agreement” means this contract and its schedules. “Services” means the work described in Schedule A, and “Fees” the amounts set out in Schedule B.'
                ),
                el(
                  'p',
                  {},
                  '“Effective Date” means the date both parties have signed.'
                )
              )
            )
          )
        ),
        el(
          'div',
          { class: 'tour-rail' },
          ic('panelOpen'),
          ic('comments'),
          ic('bookmark'),
          ic('thumbnails'),
          el('span', { class: 'tour-rail-fill' }),
          ic('rotate'),
          el('span', { class: 'tour-rail-btn' }, ic('pageDisplay')),
          ic('zoomIn'),
          ic('zoomOut')
        )
      )
    ),
    el(
      'div',
      { class: 'tour-menu tour-pd-menu' },
      tickItem('Single page view'),
      tickItem('Enable scrolling'),
      tickItem('Two-page view', true),
      tickItem('Two-page scrolling'),
      el('div', { class: 'tour-menu-div' }),
      tickItem('Show cover page in two-page view', true),
      el('div', { class: 'tour-menu-div' }),
      tickItem(
        'Split view',
        false,
        'The document again below, to read one part while working on another.'
      )
    ),
    pointer('tour-pd-pointer')
  );
}

function repliesArt(): HTMLElement {
  // My reports: a report with "New reply"; the pointer opens it, the mark
  // goes, and the maintainer's reply shows, with Reply under it
  const row = (title: string, sub: string, status: string) =>
    el(
      'div',
      { class: 'tour-rp-row' },
      el(
        'span',
        { class: 'tour-rp-text' },
        el('b', {}, title),
        el('small', {}, sub)
      ),
      el('span', { class: 'tour-rp-status' }, status),
      el('span', { class: 'tour-dlg-x' }, ic('externalLink')),
      el('span', { class: 'tour-dlg-x' }, ic('trash'))
    );
  return wide(
    'tour-replies',
    part(
      'tour-dlg tour-rp-dlg',
      0,
      el(
        'div',
        { class: 'tour-dlg-head' },
        el('span', { class: 'tour-dlg-title' }, 'My reports'),
        el('span', { class: 'tour-dlg-x' }, ic('close'))
      ),
      row('Compress turns photos black', '#72 · Dec 2, 2026', 'Open'),
      el(
        'div',
        { class: 'tour-rp-summary' },
        ic('chevronRight', 14),
        el('span', {}, '1 reply from the maintainer'),
        el('span', { class: 'tour-rp-new tour-rp-badge' }, 'New reply')
      ),
      el(
        'div',
        { class: 'tour-rp-thread' },
        el(
          'div',
          { class: 'tour-rp-inner' },
          el(
            'div',
            { class: 'tour-rp-reply' },
            el(
              'div',
              { class: 'tour-rp-reply-head' },
              el('b', {}, 'rohanvijaykumar'),
              el('span', {}, 'Dec 9, 2026, 4:12 PM'),
              el('span', { class: 'tour-rp-new' }, 'New')
            ),
            el(
              'p',
              {},
              'Thanks for the screenshot! Could you try it again in 2.2.0 and say if the photos still come out black?'
            )
          ),
          el('span', { class: 'tour-rp-link' }, 'Reply')
        )
      ),
      row('Two-page view skips a page', '#81 · Dec 4, 2026', 'Fixed in 2.2.0')
    ),
    pointer('tour-rp-pointer')
  );
}

function tsaArt(): HTMLElement {
  // The Sign dialog: Custom server… chosen, its address and username
  // typed, the password asked for once there's a username, Remember
  // ticked, then Sign
  const field = (label: string, value: Node, cls: string) =>
    el(
      'div',
      { class: `tour-ts-field ${cls}` },
      el('span', { class: 'tour-ts-label' }, label),
      el('span', { class: 'tour-ts-input' }, value)
    );
  return wide(
    'tour-tsa',
    part(
      'tour-dlg tour-ts-dlg',
      0,
      el(
        'div',
        { class: 'tour-dlg-head' },
        el('span', { class: 'tour-dlg-title' }, 'Sign as “Maya Patel”'),
        el('span', { class: 'tour-dlg-x' }, ic('close'))
      ),
      el(
        'div',
        { class: 'tour-ts-body' },
        el(
          'div',
          { class: 'tour-ts-left' },
          el(
            'div',
            { class: 'tour-ts-ap' },
            el('span', { class: 'tour-ts-ap-name' }, 'Maya Patel'),
            el(
              'span',
              { class: 'tour-ts-ap-text' },
              el('span', {}, 'Digitally signed by Maya Patel'),
              el('span', {}, 'Date: 2026.12.10 16:42')
            )
          ),
          el('span', { class: 'tour-ts-label' }, 'Timestamp server'),
          el(
            'span',
            { class: 'tour-select tour-ts-select' },
            el(
              'span',
              { class: 'tour-ts-choice' },
              el('span', { class: 'tour-ts-none' }, 'None'),
              el('span', { class: 'tour-ts-custom' }, 'Custom server…')
            ),
            ic('chevronDown', 14)
          )
        ),
        el(
          'div',
          { class: 'tour-ts-right' },
          field(
            'Server address',
            typing('https://tsa.example.com', 1.5),
            'is-url'
          ),
          field('Username', typing('maya.patel', 2.85), 'is-user'),
          field('Password', typing('••••••••••', 3.6), 'is-pass'),
          el(
            'div',
            { class: 'tour-ts-remember' },
            checkbox(),
            'Remember the password on this computer'
          )
        )
      ),
      el(
        'div',
        { class: 'tour-dlg-actions' },
        el('span', { class: 'tour-quiet' }, 'Back'),
        el('span', { class: 'tour-accent tour-ts-sign' }, 'Sign')
      )
    )
  );
}

function commentsArt(): HTMLElement {
  // 2.1's comments: words are selected and highlighted, a comment box
  // opens beside them, a comment is typed and a reply comes in
  const comment = (
    who: string,
    when: string,
    text: Node,
    colour: string,
    cls: string
  ) =>
    el(
      'div',
      { class: `tour-cm-item ${cls}` },
      el('span', { class: 'tour-cm-avatar', style: `--c:${colour}` }, who[0]),
      el(
        'span',
        { class: 'tour-cm-words' },
        el('b', {}, who),
        el('small', {}, when),
        el('span', { class: 'tour-cm-text' }, text)
      )
    );
  return wide(
    'tour-comments',
    part(
      'tour-paper tour-cm-page',
      0,
      el('div', { class: 'tour-paper-title' }, '1. Scope of work'),
      el(
        'p',
        {},
        'The Service Provider will deliver a complete brand identity, including ',
        el('span', { class: 'tour-cm-hl' }, 'logo, typography and colour'),
        ' system, together with the design and build of the Client’s website, as described in Schedule A.'
      ),
      el('span', { class: 'tour-gline' }),
      el('span', { class: 'tour-gline is-short' })
    ),
    part(
      'tour-cm-box',
      1,
      el(
        'div',
        { class: 'tour-cm-head' },
        el('span', {}, 'Highlight · Page 1'),
        ic('close', 14)
      ),
      comment(
        'Maya',
        '4:26 PM',
        typing('Please check clause 4', 1.9),
        '#8e44ad',
        'is-first'
      ),
      comment(
        'Sam',
        '4:31 PM',
        document.createTextNode('Agreed, will fix'),
        '#16a085',
        'is-reply'
      ),
      el(
        'div',
        { class: 'tour-cm-foot' },
        el('span', { class: 'tour-cm-input' }, 'Add a reply…'),
        el('span', { class: 'tour-accent tour-cm-send' }, 'Reply')
      )
    )
  );
}

function measureArt(): HTMLElement {
  // A floor plan with rulers: the floating toolbar's Measure button is
  // picked, a distance is dragged across the kitchen and drawn with its
  // leader lines and its label, and the info card shows what it measures
  const plan = svg(
    '0 0 380 210',
    'tour-ms-svg',
    `<g fill="none" stroke="#2b2a30" stroke-linecap="square">` +
      `<rect x="20" y="20" width="340" height="170" stroke-width="4"/>` +
      `<path d="M220 20v62M220 118v72M220 100h140" stroke-width="3"/>` +
      `<path d="M220 82a36 36 0 0 1 36 36" stroke-width="1" stroke-dasharray="3 3"/>` +
      `<path d="M60 20h50M250 190h60" stroke="#fff" stroke-width="5"/>` +
      `<path d="M60 20h50M250 190h60" stroke="#8a8892" stroke-width="1"/>` +
      `</g>` +
      `<g fill="#c9c7d1"><rect x="34" y="34" width="70" height="22"/><rect x="236" y="34" width="22" height="50"/><circle cx="300" cy="150" r="16"/></g>` +
      `<g fill="#6f6c78" font-size="11" font-family="system-ui, sans-serif"><text x="92" y="98">Kitchen</text><text x="276" y="68">Hall</text><text x="268" y="128">Living</text></g>` +
      `<g class="tour-ms-dim" stroke="#e5484d" stroke-width="1.4" fill="none">` +
      `<path class="tour-ms-leader" d="M40 146V126M200 146V126"/>` +
      `<path class="tour-ms-line" pathLength="1" d="M40 132H200"/>` +
      `<path class="tour-ms-ends" d="M47 128l-7 4 7 4M193 128l7 4-7 4"/>` +
      `</g>`
  );
  const row = (k: string, v: string) =>
    el('div', { class: 'tour-ms-row' }, el('span', {}, k), el('b', {}, v));
  return wide(
    'tour-measure',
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
          { class: 'tour-canvas tour-ms-canvas' },
          el('span', { class: 'tour-ms-ruler is-top' }),
          el('span', { class: 'tour-ms-ruler is-left' }),
          el('span', { class: 'tour-ms-corner' }, 'ft'),
          el(
            'div',
            { class: 'tour-ms-qb' },
            el('span', {}, ic('select')),
            el('span', { class: 'tour-ms-qb-btn' }, ic('distance')),
            el('span', {}, ic('polyline')),
            el('span', {}, ic('area'))
          ),
          el(
            'div',
            { class: 'tour-paper tour-ms-plan' },
            plan,
            el('span', { class: 'tour-ms-value' }, 'Kitchen: 12 ft 6 in')
          ),
          el(
            'div',
            { class: 'tour-ms-card' },
            el('div', { class: 'tour-ms-card-title' }, 'Distance'),
            row('Distance', '12 ft 6 in'),
            row('Label', 'Kitchen'),
            row('Angle', '0.0°'),
            row('Scale', '1/4 in = 1 ft')
          )
        )
      )
    ),
    pointer('tour-ms-pointer')
  );
}

const LEASE_WORDS =
  'This agreement is made between Maple Court Properties and the tenant named below.';

function requestArt(): HTMLElement {
  // A page with the fields someone else fills in: they sign and the rest
  // fills itself, and the PDF that comes back says what's in it
  const field = (cls: string, label: string, ...inner: Child[]) =>
    el(
      'span',
      { class: `tour-rq-field ${cls}` },
      el('span', { class: 'tour-rq-cue' }, label),
      ...inner
    );
  return wide(
    'tour-request',
    part(
      'tour-paper tour-rq-page',
      0,
      el('div', { class: 'tour-paper-title' }, 'Lease agreement'),
      el('p', {}, LEASE_WORDS),
      el(
        'div',
        { class: 'tour-rq-block' },
        field(
          'tour-rq-sig',
          'Signature',
          svg(
            '0 0 220 60',
            'tour-signature',
            `<path pathLength="1" d="M10 46C14 30 18 14 22 10c2 12 4 24 6 34 4-14 8-28 12-34 2 14 4 26 6 36 6-10 14-16 20-12 4 4-2 10 4 8 8-4 14-12 20-8 6 4 2 12 10 8 10-6 16-14 24-10 6 4 4 12 12 8 10-6 24-10 40-6 14 4 24 2 34-4"/>`
          )
        ),
        field('', 'Name', el('b', { class: 'tour-rq-answer' }, 'Sam Lee')),
        field(
          '',
          'Date signed',
          el('b', { class: 'tour-rq-answer' }, 'Jan 15, 2027')
        )
      )
    ),
    el('div', { class: 'tour-rq-pin' }, 'Sign here'),
    el(
      'div',
      { class: 'tour-rq-bar' },
      ic('check'),
      'Sam Lee filled in everything. Nothing else changed.'
    )
  );
}

function dragArt(): HTMLElement {
  // A page dragged from Page thumbnails into a folder, where it's a PDF
  const thumb = (n: number) =>
    el(
      'span',
      { class: `tour-pg-thumb${n === 2 ? ' is-picked' : ''}` },
      el('span', { class: 'tour-scan-lines' }),
      el('i', {}, String(n))
    );
  const pdf = (name: string, cls = '') =>
    el(
      'span',
      { class: `tour-pg-file ${cls}`.trim() },
      el('span', { class: 'tour-pg-pdf' }, 'PDF'),
      name
    );
  return wide(
    'tour-pages',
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
        )
      ),
      el(
        'div',
        { class: 'tour-body' },
        el(
          'div',
          { class: 'tour-canvas' },
          el(
            'div',
            { class: 'tour-paper tour-pg-page' },
            el('div', { class: 'tour-paper-title' }, 'Report'),
            el('p', {}, 'Sales grew in every region this quarter.')
          )
        ),
        el(
          'div',
          { class: 'tour-pg-side' },
          el('b', {}, 'Page thumbnails'),
          thumb(1),
          thumb(2)
        )
      )
    ),
    part(
      'tour-pg-folder',
      1,
      el('div', { class: 'tour-pg-title' }, ic('folder'), 'Documents'),
      pdf('Budget.pdf'),
      pdf('Report (page 2).pdf', 'is-new')
    ),
    el(
      'div',
      { class: 'tour-pg-card' },
      el(
        'span',
        { class: 'tour-pg-mini' },
        el('span', { class: 'tour-scan-lines' })
      ),
      el('span', {}, el('b', {}, 'Report'), el('span', {}, 'Page 2'))
    ),
    pointer('tour-pg-pointer')
  );
}

function manualArt(): HTMLElement {
  // The manual's own window, on the page about what you're doing
  const pages = [
    'Getting started',
    'Organize pages',
    'Page thumbnails',
    'Edit text',
    'Fill in and sign',
  ];
  return wide(
    'tour-manual',
    part(
      'tour-win',
      0,
      el(
        'div',
        { class: 'tour-gb tour-mn-bar' },
        el('b', {}, 'Paperwing manual'),
        el('span', { class: 'tour-gb-find' }, 'Search the manual', ic('search'))
      ),
      el(
        'div',
        { class: 'tour-body' },
        el(
          'div',
          { class: 'tour-mn-list' },
          ...pages.map((p, i) =>
            el('span', i === 2 ? { class: 'is-on' } : {}, p)
          )
        ),
        el(
          'div',
          { class: 'tour-mn-page' },
          el('div', { class: 'tour-paper-title' }, 'Page thumbnails'),
          el(
            'p',
            {},
            'Every page of the document, small. Click one to go to it, or drag it to another place.'
          ),
          el('span', { class: 'tour-scan-lines' })
        )
      )
    ),
    el('div', { class: 'tour-mn-key' }, 'F1')
  );
}

function defaultArt(): HTMLElement {
  // Preferences ▸ General ▸ Default PDF app
  return wide(
    'tour-default',
    part(
      'tour-dlg',
      0,
      el(
        'div',
        { class: 'tour-dlg-head' },
        el('span', { class: 'tour-dlg-title' }, 'Preferences'),
        el('span', { class: 'tour-dlg-x' }, ic('close'))
      ),
      el(
        'div',
        { class: 'tour-df-tabs' },
        el('span', { class: 'is-on' }, 'General'),
        el('span', {}, 'Documents'),
        el('span', {}, 'Advanced')
      ),
      el(
        'div',
        { class: 'tour-df-row' },
        el(
          'span',
          {},
          el('b', {}, 'Default PDF app'),
          el(
            'span',
            { class: 'tour-mi-hint' },
            isLinux
              ? 'PDFs you double-click open in Paperwing.'
              : 'Opens Windows Settings, where you choose Paperwing for PDFs.'
          )
        ),
        el('span', { class: 'tour-pill tour-df-make' }, 'Make default')
      )
    ),
    pointer('tour-df-pointer')
  );
}

/* ---- the cards -------------------------------------------------------- */

interface Card {
  id: string;
  /** "New in 2.2", say: shown in What's new, not in the welcome */
  kicker: string;
  title: string;
  text: string | ((a: TourActions) => string);
  art: () => HTMLElement;
  action?: {
    label: string;
    run: (a: TourActions, close: () => void) => void;
  };
  /** About an earlier version ('2.1'): shown only to those updating from
   *  before it (tour-deck.ts) */
  since?: string;
  /** New in an update within 2.2 ('2.2.3'), not in 2.2 itself */
  version?: string;
  /** Left out where the app doesn't have it */
  here?: () => boolean;
}

const batchCard: Card = {
  id: 'batch',
  kicker: 'New in 2.2',
  title: 'Batch actions',
  text: 'Save a list of steps, from compress and watermark to Bates numbers, OCR and PDF/A, and run it on the open documents, chosen files or a whole folder. Ten built-in actions do whole jobs, like preparing documents for court. Each file shows its progress, and files are never replaced without asking.',
  art: batchArt,
  action: {
    label: 'Open Batch actions',
    run: (a, close) => {
      close();
      if (!a.tool('pdf-workflow'))
        a.say('Batch actions is in All tools, under Organize & manage');
    },
  },
};

/** What the updates within 2.2 brought, the latest first */
const UPDATES: Card[] = [
  {
    id: 'request',
    version: '2.2.3',
    kicker: 'New in 2.2.3',
    title: 'Request signature',
    text: 'Mark where someone signs, and email them the PDF. They sign it in their browser and email it back, with no account and nothing uploaded. When you open it, Paperwing says whether only the marked fields were filled in.',
    art: requestArt,
    action: {
      label: 'Open Request signature',
      run: (a, close) => {
        close();
        if (!a.tool('request-signature'))
          a.say('Open a PDF, then choose Request signature in the Share menu');
      },
    },
  },
  {
    id: 'drag-pages',
    version: '2.2.3',
    kicker: 'New in 2.2.3',
    title: 'Drag pages out of a PDF',
    text: 'Drag pages from Page thumbnails or Organize pages to a folder, the desktop or an email, and they arrive as a PDF. Or hold them over another document’s tab, and drop them among its pages.',
    art: dragArt,
    action: {
      label: 'Show me',
      run: (a, close) => {
        close();
        const btn = document.querySelector<HTMLElement>(
          '#right-rail [data-panel="sidebar-panel:thumbnails"]'
        );
        if (btn && btn.getClientRects().length) spotlight(btn);
        else a.say('Open a PDF: Page thumbnails is on the rail at the right');
      },
    },
  },
  {
    id: 'manual',
    version: '2.2.2',
    kicker: 'New in 2.2.2',
    title: 'The Paperwing manual',
    text: 'Help ▸ Paperwing manual explains every tool, with no internet needed. Press F1 for the page about what you’re doing, or save the whole manual as a PDF.',
    art: manualArt,
    action: {
      label: 'Open the manual',
      run: (a, close) => {
        close();
        a.manual();
      },
    },
  },
  {
    id: 'default-app',
    version: '2.2.2',
    kicker: 'New in 2.2.2',
    title: 'Make Paperwing your default PDF app',
    text: 'One button in Preferences, and the PDFs you double-click open in Paperwing.',
    art: defaultArt,
    // (a Mac's Finder sets it)
    here: () => !!desktop?.makeDefaultApp,
    action: {
      label: 'Open Preferences',
      run: (a, close) => {
        close();
        a.preferences();
      },
    },
  },
];

/** What's new in 2.2, one card each (and 2.1's, for those it may never
 *  have reached); the last one leads to the release notes */
const NEW: Card[] = [
  {
    id: 'hello',
    kicker: 'Paperwing 2.2',
    title: 'A lot more in 2.2',
    text: 'Run a list of steps on many files at once, find and redact sensitive text by pattern, build forms that format, check and calculate, measure drawings and maps, and read a document a page or two at a time. Plus replies in My reports. Here’s a quick look.',
    art: helloArt,
  },
  ...UPDATES,
  batchCard,
  {
    id: 'redact',
    kicker: 'New in 2.2',
    title: 'Find text & redact',
    text: 'Redact a PDF finds what to remove: a word or phrase, a list of words, or patterns such as phone numbers, email addresses, dates and credit card numbers, in this document or every open one. Check the results you want, mark them, then apply.',
    art: redactArt,
    action: {
      label: 'Open Redact a PDF',
      run: (a, close) => {
        close();
        if (!a.tool('redact'))
          a.say('Open a PDF, then choose Redact a PDF in All tools');
      },
    },
  },
  {
    id: 'forms',
    kicker: 'New in 2.2',
    title: 'Forms that format, check and calculate',
    text: 'Prepare a form has Format, Validate, Calculate and Actions tabs: amounts shown as currency, dates and phone numbers, values checked against a range, and totals worked out for you. Set the tab order, and import or export form data.',
    art: formsArt,
    action: {
      label: 'Open Prepare a form',
      run: (a, close) => {
        close();
        if (!a.tool('form-creator'))
          a.say('Open a PDF, then choose Prepare a form in All tools');
      },
    },
  },
  {
    id: 'display',
    kicker: 'New in 2.2',
    title: 'Page display and Split view',
    text: 'Read a page at a time, or two side by side with the cover on its own: the Page display button on the rail, or Menu ▸ Page display. Split view shows the document again in a pane below, scrolled and zoomed on its own.',
    art: displayArt,
    action: {
      label: 'Show me',
      run: (a, close) => {
        close();
        const btn = document.querySelector<HTMLElement>(
          '#right-rail .rr-display'
        );
        if (btn && btn.getClientRects().length) spotlight(btn);
        else a.say('Open a PDF: Page display is on the rail at the right');
      },
    },
  },
  {
    id: 'measure',
    kicker: 'New in 2.2',
    title: 'Measure',
    text: 'Measure distances, perimeters and areas on drawings, plans and maps, at the scale in the file or one you set or calibrate. Points snap to the drawing, each measurement can have a label and a comment, rulers follow the zoom, and Export to CSV lists them all.',
    art: measureArt,
    action: {
      label: 'Show me',
      run: (a, close) => {
        close();
        // The floating toolbar's Measure button (or, with the Measure
        // panel open, the toolbar's measuring tools)
        const find = () => {
          const bar = document.querySelector<HTMLElement>('#quickbar');
          if (bar?.getAttribute('aria-label') === 'Measure') return bar;
          return [
            ...document.querySelectorAll<HTMLElement>('#quickbar .qb-btn'),
          ].find((b) =>
            (b.getAttribute('aria-label') ?? '').startsWith('Measure')
          );
        };
        let btn = find();
        if (!btn?.getClientRects().length) {
          a.say(
            'Open a PDF: Measure is on the floating toolbar, and in All tools'
          );
          return;
        }
        btn.scrollIntoView({ block: 'nearest' });
        // (a small window: the panel floating over the page hides the
        // toolbar; it's closed, as its own Close does)
        const closePanel = document.querySelector<HTMLElement>(
          '#left-panel .lp-close-small'
        );
        if (covered(btn) && closePanel?.getClientRects().length) {
          closePanel.click();
          btn = find() ?? btn;
          btn.scrollIntoView({ block: 'nearest' });
        }
        spotlight(btn);
      },
    },
  },
  {
    id: 'replies',
    kicker: 'New in 2.2',
    title: 'Replies in My reports',
    text: 'When the maintainer replies to a problem you reported, the reply shows under it in My reports, marked “New reply”, and Paperwing tells you once. Answer right there: your words go on the report’s page, without your name.',
    art: repliesArt,
    action: {
      label: 'Open My reports',
      run: (a, close) => {
        close();
        a.myReports();
      },
    },
  },
  {
    id: 'comments',
    kicker: 'New in 2.1',
    title: 'Comments on any text',
    text: 'Select text and choose Add comment to highlight it and write beside it. Point at a comment to read it; click it to reply, edit or delete. Print can summarize the comments, and Organize pages zooms again.',
    art: commentsArt,
    since: '2.1',
  },
  {
    id: 'timestamp',
    kicker: 'New in 2.2',
    title: 'Your organisation’s timestamp server',
    text: 'Add a timestamp and the Sign dialog take a custom timestamp server, with a username and password if it needs one. Paperwing sends the login only to that server, and can remember the password, encrypted by your system.',
    art: tsaArt,
    action: {
      label: 'All the changes',
      run: (a, close) => {
        close();
        a.notes();
      },
    },
  },
];

/** Paperwing's main features, one card each: the welcome on a first launch */
const FEATURES: Card[] = [
  {
    id: 'hello',
    kicker: 'Welcome',
    title: 'Welcome to Paperwing',
    text: 'A free PDF editor for your desktop. It works offline, and nothing you open is uploaded. Here’s a quick look at what it does.',
    art: homeArt,
  },
  {
    id: 'edit',
    kicker: '',
    title: 'Edit text and images',
    text: 'Change any line, swap an image or fix a number, right on the page. Arabic, Hebrew, Hindi, Thai, Chinese, Japanese, Korean and more edit correctly, with letters joined and spaces in place.',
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
    kicker: '',
    title: 'Every tool, right by your page',
    text: 'More than 100 free tools, from Combine and Compress to Redact and Compare, open in Paperwing’s own panel beside your PDF. Watermarks, stamps and page numbers show on the page as you set them up.',
    art: toolsArt,
  },
  { ...batchCard, kicker: '' },
  {
    id: 'undo',
    kicker: '',
    title: 'Undo anything',
    text: (a) =>
      `Undo and Redo beside Save take back any change: an edit, a markup, a tool applied to the pages. Right-click either one to see every step and go back several at once. Or press ${a.shortcut('undo')}.`,
    art: undoArt,
  },
  {
    id: 'scan',
    kicker: '',
    title: 'Scan to PDF',
    text: 'Scan from any scanner straight into a PDF, cleaned up and searchable. Two-sided documents scanned one side at a time come out in order.',
    art: scanArt,
  },
  {
    id: 'read',
    kicker: '',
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
    kicker: '',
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
    kicker: '',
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
    kicker: '',
    title: 'On Windows, the Mac and Linux',
    text: 'On Linux, an AppImage runs on any distribution and updates itself, and a .deb and .rpm install like any other app. Scanning, read aloud, printing and every tool work everywhere.',
    art: linuxArt,
  },
];

/**
 * The cards shown: the features welcoming someone new (without "New in"),
 * else what's new, with an earlier version's cards only for someone
 * updating from before it (`from`: the version updated from)
 */
export function tourCards(
  welcome: boolean,
  from?: string
): readonly Readonly<Card>[] {
  if (welcome) return FEATURES;
  return NEW.filter((c) => showsCard(c, from) && (c.here?.() ?? true));
}

/** Whether something else is drawn over the middle of an element */
function covered(target: HTMLElement): boolean {
  const r = target.getBoundingClientRect();
  const at = document.elementFromPoint(
    r.left + r.width / 2,
    r.top + Math.min(r.height / 2, 16)
  );
  return !!at && !target.contains(at);
}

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

  const cards = tourCards(!!actions.welcome, actions.from);
  const slides = cards.map((c, i) => {
    const text = typeof c.text === 'function' ? c.text(actions) : c.text;
    const slide = el(
      'section',
      {
        class: 'tour-slide',
        'aria-roledescription': 'slide',
        'aria-label': `${i + 1} of ${cards.length}: ${c.title}`,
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
  const arts = cards.map((c) => c.art());

  const stage = el('div', { class: 'tour-stage' }, ...arts);
  const dots = cards.map((c, i) => {
    const d = el('button', {
      type: 'button',
      class: 'tour-dot',
      'aria-label': `${c.title} (${i + 1} of ${cards.length})`,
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
        : `What's new in Paperwing ${TOUR_FOR}`,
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
    if (to < 0 || to >= cards.length) return;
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
    const last = to === cards.length - 1;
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
    step === cards.length - 1 ? close() : go(step + 1)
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
