/**
 * Read aloud (#60): the computer's own voices read the document, page by
 * page, and the word being read is highlighted on the page, in a colour the
 * reader picks. Only voices installed on the computer are offered (Windows,
 * macOS and Linux's speech engines, through the Web Speech API), so the text
 * never leaves the computer.
 *
 * Pausing stops the voice and remembers the word; going on starts again
 * from that word (pausing a voice in place doesn't work on every system).
 * The text is spoken a sentence at a time, so a change of voice, speed or
 * volume takes effect at once, from the word being read.
 *
 * Where to read: clicking a word while reading (or paused) reads on from
 * it. Selected text can be read on its own
 * (Read aloud in the selection's menu, or "Read the selection aloud"), or
 * from its start to the end of the document. Read previous / next
 * paragraph (|< and >|) move by the paragraphs found on the page.
 */
import type { Viewer } from './viewer';
import { findPages } from './form-layer';
import { colorPicker } from './color-picker';
import { icon } from './icons';
import { getPrefs, setPrefs } from './prefs';
import { hasLittleText, unreadScans } from './unread-scans';

export interface ReadAloudHost {
  viewer: Viewer;
  /** Shows a page (1-based); full screen turns its own pages */
  turnTo(tabId: string, page: number): void;
  /** Full screen: the page is fitted and fixed, never scrolled */
  presenting(): boolean;
  toast(message: string, action?: { label: string; onClick: () => void }): void;
  /** Recognize text (OCR) on the document */
  recognizeText(tabId: string): void;
  menu(
    anchor: HTMLElement,
    items: {
      label: string;
      icon?: Node;
      checked?: boolean;
      divider?: boolean;
      onClick?: () => void;
    }[]
  ): void;
  /** Shortcut shown next to a control, e.g. "Shift+Ctrl+C" */
  shortcut(id: string): string;
  /** Opens `content` in a popover over `anchor`; returns what closes it */
  popover(anchor: HTMLElement, content: HTMLElement): () => void;
}

/** A character on a page: PDFium's index in the page's text */
export interface TextPoint {
  page: number;
  index: number;
}

export interface ReadAloudPrefs {
  /** The voice's voiceURI ('' = the system's default voice) */
  voice: string;
  rate: number;
  /** 0–1 */
  volume: number;
  /** Highlight colour ('' = no highlight) */
  color: string;
}

export const READ_ALOUD_DEFAULTS: ReadAloudPrefs = {
  voice: '',
  rate: 1,
  volume: 1,
  color: '#ffd400',
};

export const HIGHLIGHT_COLORS: [string, string][] = [
  ['Yellow', '#ffd400'],
  ['Green', '#4ade80'],
  ['Blue', '#60a5fa'],
  ['Pink', '#f472b6'],
  ['Orange', '#fb923c'],
];

export const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

interface PageText {
  /** The page's text, with line ends and control characters as spaces
   *  (same length as PDFium's, so indexes still match the boxes) */
  spoken: string;
  boxes: { x: number; y: number; w: number; h: number }[];
  /** Where the voice may pause: sentence ends, and the ends of short lines
   *  without punctuation (headings) */
  breaks: Set<number>;
  /** Where paragraphs start, in order (Read previous / next paragraph) */
  paragraphs: number[];
}

interface Session {
  tabId: string;
  /** Page being read and the last one to read (0-based) */
  page: number;
  last: number;
  /** Reading a selection: where it ends on the last page (exclusive) */
  end?: number;
  /** Where the word being read starts in the page's text */
  pos: number;
  paused: boolean;
  /** Bumped whenever speech is cancelled: late events are ignored */
  gen: number;
}

const MAX_CHUNK = 320;
/** How long a voice may take to start speaking */
const START_TIMEOUT = 10000;
/** A piece that hasn't started by then is spoken again: on macOS, one
 *  spoken just after a cancel is sometimes dropped, with no event at all */
const START_RETRY = 2500;
const START_TRIES = 3;
/** A voice's speed at rate 1, in characters a second, until it's measured
 *  (espeak-ng and most voices are near 14) */
const CHARS_PER_SECOND = 14;

/** Where each word of a piece starts, and its length */
export function wordStarts(text: string): { at: number; length: number }[] {
  return [...text.matchAll(/\S+/g)].map((m) => ({
    at: m.index ?? 0,
    length: m[0].length,
  }));
}

/**
 * The word being spoken `seconds` into a piece, for voices that don't say
 * (Linux: Chromium reports no words there): the words are taken to come
 * at an even pace of `cps` characters a second.
 */
export function wordAtTime(
  words: { at: number; length: number }[],
  seconds: number,
  cps: number
): { at: number; length: number } | null {
  const reached = seconds * cps;
  let found: { at: number; length: number } | null = null;
  for (const w of words) {
    if (w.at > reached) break;
    found = w;
  }
  return found;
}

/** Prefs as stored, with anything missing or broken put right */
export function readAloudPrefs(): ReadAloudPrefs {
  const p = getPrefs().readAloud as Partial<ReadAloudPrefs> | undefined;
  const rate = Number(p?.rate);
  const volume = p?.volume;
  return {
    voice: typeof p?.voice === 'string' ? p.voice : READ_ALOUD_DEFAULTS.voice,
    rate: SPEEDS.includes(rate) ? rate : READ_ALOUD_DEFAULTS.rate,
    volume:
      typeof volume === 'number' && volume >= 0 && volume <= 1
        ? volume
        : READ_ALOUD_DEFAULTS.volume,
    color:
      typeof p?.color === 'string' &&
      (p.color === '' || /^#[0-9a-f]{6}$/i.test(p.color))
        ? p.color
        : READ_ALOUD_DEFAULTS.color,
  };
}

function savePrefs(patch: Partial<ReadAloudPrefs>) {
  setPrefs({ readAloud: { ...readAloudPrefs(), ...patch } });
}

/** The page's text made ready to speak */
export function prepareText(text: string, boxes: PageText['boxes']): PageText {
  // eslint-disable-next-line no-control-regex
  const spoken = text.replace(/[\u0000-\u001f\u007f￾￿]/g, ' ');
  const breaks = new Set<number>();
  // Sentence ends: . ! ? … (and closing quotes or brackets) before a space
  for (const m of spoken.matchAll(/[.!?…]["'”’)\]]*(?=\s)/g))
    breaks.add(m.index + m[0].length);
  // Line ends (PDFium's \r\n): a short line that doesn't end a sentence or
  // run on (comma, hyphen) is a heading or a list item
  const lines: { start: number; end: number }[] = [];
  let start = 0;
  for (const m of text.matchAll(/\r?\n/g)) {
    lines.push({ start, end: m.index });
    start = m.index + m[0].length;
  }
  lines.push({ start, end: text.length });
  const lengths = lines
    .map((l) => spoken.slice(l.start, l.end).trim().length)
    .filter((n) => n > 0)
    .sort((a, b) => a - b);
  const typical = lengths[Math.floor(lengths.length / 2)] ?? 0;
  for (const l of lines) {
    const line = spoken.slice(l.start, l.end).trimEnd();
    if (!line.trim() || l.end >= text.length) continue;
    if (/[,;\-–]$/.test(line)) continue;
    if (line.trim().length <= typical * 0.6) breaks.add(l.start + line.length);
  }
  const paragraphs = findParagraphs(spoken, boxes, lines, typical);
  // (the voice pauses between paragraphs: no piece spans two)
  for (const p of paragraphs) if (p > 0) breaks.add(p);
  return { spoken, boxes, breaks, paragraphs };
}

const median = (xs: number[]) => {
  const v = [...xs].sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : 0;
};

/**
 * Where the page's paragraphs start. A PDF has no paragraphs, only lines
 * placed on the page, so a line starts one when, compared with the line
 * before it:
 *  - there's more space above it than between the lines of a paragraph
 *  - it's higher up the page (the next column)
 *  - it starts with a bullet or a number ("•", "-", "1.", "(a)")
 *  - the line before ended a sentence well short of the right edge, or was
 *    a heading (short, without punctuation), or it's indented after one
 */
function findParagraphs(
  spoken: string,
  boxes: PageText['boxes'],
  lines: { start: number; end: number }[],
  typicalLength: number
): number[] {
  const info = lines.flatMap((l) => {
    let first = -1;
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (let i = l.start; i < l.end; i++) {
      const b = boxes[i];
      if (!b || !(b.w > 0) || !(b.h > 0) || /\s/.test(spoken[i])) continue;
      if (first < 0) first = i;
      x0 = Math.min(x0, b.x);
      x1 = Math.max(x1, b.x + b.w);
      y0 = Math.min(y0, b.y);
      y1 = Math.max(y1, b.y + b.h);
    }
    const text = spoken.slice(l.start, l.end).trim();
    return first < 0 ? [] : [{ first, x0, x1, y0, y1, text }];
  });
  if (!info.length) return [];
  const height = median(info.map((l) => l.y1 - l.y0)) || 10;
  // Line to line within a paragraph: the most common step down the page
  const steps = info
    .slice(1)
    .map((l, i) => l.y0 - info[i].y0)
    .filter((d) => d > height * 0.5 && d < height * 4);
  const step = median(steps) || height * 1.2;
  const right = median(info.map((l) => l.x1));
  const out = [info[0].first];
  for (let i = 1; i < info.length; i++) {
    const p = info[i - 1];
    const l = info[i];
    const down = l.y0 - p.y0;
    const ended = /[.!?:…]["'”’)\]]*$/.test(p.text);
    const heading =
      p.text.length <= typicalLength * 0.6 && !/[,;\-–]$/.test(p.text);
    const starts =
      // (a line split by PDFium on the same baseline isn't a new one)
      (down > height * 0.5 && down > step * 1.4) ||
      down < -height ||
      /^([•●▪◦‣·*–-]|\(?\d{1,3}[.)]|\(?[a-z][.)])\s/i.test(l.text) ||
      (ended && p.x1 < right - height * 2) ||
      (heading && down > height * 0.5) ||
      (ended && l.x0 > p.x0 + height);
    if (starts) out.push(l.first);
  }
  return out;
}

/** The paragraph holding `pos`: where it starts */
export function paragraphAt(t: PageText, pos: number): number {
  let at = t.paragraphs[0] ?? 0;
  for (const p of t.paragraphs) if (p <= pos) at = p;
  return at;
}

/** The next piece to speak from `pos`: [start, end), or null at the end */
export function chunkAt(t: PageText, pos: number): [number, number] | null {
  const s = t.spoken;
  let a = pos;
  while (a < s.length && /\s/.test(s[a])) a++;
  if (a >= s.length) return null;
  let b = -1;
  for (let i = a + 1; i <= s.length && i - a <= MAX_CHUNK; i++)
    if (t.breaks.has(i)) {
      b = i;
      break;
    }
  if (b < 0) {
    if (s.length - a <= MAX_CHUNK) b = s.length;
    else {
      // A very long sentence: cut it at a space
      const cut = s.lastIndexOf(' ', a + MAX_CHUNK);
      b = cut > a ? cut : a + MAX_CHUNK;
    }
  }
  return [a, b];
}

/** Where the word holding character `i` starts */
export function wordStart(t: PageText, i: number): number {
  let at = Math.max(0, Math.min(i, t.spoken.length));
  while (at > 0 && !/\s/.test(t.spoken[at - 1])) at--;
  return at;
}

/** The word at a point on the page (PDF points from its top left): the
 *  character under it, or the nearest one on that line; null in a margin
 *  or between paragraphs */
export function wordAt(t: PageText, x: number, y: number): number | null {
  let best = -1;
  let bestD = Infinity;
  t.boxes.forEach((b, i) => {
    if (!b || !(b.w > 0) || !(b.h > 0) || /\s/.test(t.spoken[i])) return;
    // (on its line, then how far along it)
    const dy = Math.max(b.y - y, 0, y - (b.y + b.h));
    if (dy > b.h * 0.5) return;
    const dx = Math.max(b.x - x, 0, x - (b.x + b.w));
    if (dx > b.h * 3) return;
    const d = dx + dy * 4;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best < 0 ? null : wordStart(t, best);
}

/** The boxes of the word starting at `at`, joined into one box per line */
export function wordRects(
  t: PageText,
  at: number,
  length?: number
): { x: number; y: number; w: number; h: number }[] {
  let end = at + (length && length > 0 ? length : 0);
  if (end <= at) {
    end = at;
    while (end < t.spoken.length && !/\s/.test(t.spoken[end])) end++;
  }
  const rects: { x: number; y: number; w: number; h: number }[] = [];
  for (const b of t.boxes.slice(at, end)) {
    if (!b || !(b.w > 0) || !(b.h > 0)) continue;
    const r = rects[rects.length - 1];
    // Same line: the boxes overlap by half their height
    const overlap = r ? Math.min(r.y + r.h, b.y + b.h) - Math.max(r.y, b.y) : 0;
    if (r && overlap > Math.min(r.h, b.h) / 2) {
      const x = Math.min(r.x, b.x);
      const y = Math.min(r.y, b.y);
      r.w = Math.max(r.x + r.w, b.x + b.w) - x;
      r.h = Math.max(r.y + r.h, b.y + b.h) - y;
      r.x = x;
      r.y = y;
    } else rects.push({ ...b });
  }
  return rects;
}

/** Voices on this computer, once the system has listed them */
function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const local = () => speechSynthesis.getVoices().filter((v) => v.localService);
  if (local().length) return Promise.resolve(local());
  return new Promise((resolve) => {
    const done = () => {
      speechSynthesis.removeEventListener('voiceschanged', done);
      clearTimeout(timer);
      resolve(local());
    };
    speechSynthesis.addEventListener('voiceschanged', done);
    const timer = setTimeout(done, 3000);
  });
}

/**
 * Linux's espeak-ng lists every language about 70 times, once for each of
 * its variants ("English (America)+Annie", "+Adam"…): the same voice a
 * little deeper or breathier. One voice per language is kept: the plain
 * one, or else its first variant. Voices without variants (Piper,
 * RHVoice…) all stay.
 */
export function onePerLanguage<T extends { name: string; lang: string }>(
  voices: T[]
): T[] {
  const base = (name: string) => name.split('+')[0].trim();
  // (a plain voice's name may carry more, such as its engine: it counts
  // if it starts with the variant's base name)
  const plain = voices.filter((v) => !v.name.includes('+'));
  const seen = new Set<string>();
  return voices.filter((v) => {
    if (!v.name.includes('+')) return true;
    const b = base(v.name);
    if (plain.some((p) => p.lang === v.lang && p.name.startsWith(b)))
      return false;
    const key = `${v.lang}|${b}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * The voice to use until the user picks one: the system's default voice,
 * else one in the user's language (their region first: en-US before
 * en-GB), else the first. On Linux Chromium flags the first voice it lists
 * as the default, not speech-dispatcher's (with espeak-ng that's
 * Afrikaans), so there the flag is ignored.
 */
export function defaultVoice<T extends { lang: string; default: boolean }>(
  voices: T[],
  language: string,
  platform?: string
): T | undefined {
  const tag = (lang: string) => lang.replace('_', '-').toLowerCase();
  const mine = tag(language);
  return (
    (platform === 'linux' ? undefined : voices.find((v) => v.default)) ??
    voices.find((v) => tag(v.lang) === mine) ??
    voices.find((v) => tag(v.lang).startsWith(mine.slice(0, 2))) ??
    voices[0]
  );
}

/** The user's language: the system's (the app's own is always English) */
function userLanguage(): string {
  const w = window as { paperwing?: { languages?: string[] } };
  return w.paperwing?.languages?.[0] || navigator.language || 'en';
}

function languageName(lang: string): string {
  try {
    const names = new Intl.DisplayNames([navigator.language || 'en'], {
      type: 'language',
      // "English (United States)", not "American English"
      languageDisplay: 'standard',
    });
    return names.of(lang.replace('_', '-')) ?? lang;
  } catch {
    return lang;
  }
}

/** A voice's name without what its language group already says:
 *  "Microsoft David - English (United States)" → "David",
 *  "Eddy (English (United States))" → "Eddy" */
export function voiceName(name: string, language: string): string {
  let n = name.replace(/^Microsoft\s+/, '');
  n = n.replace(/\s+[-–]\s+[^-–]+$/, '');
  if (n.endsWith(`(${language})`)) n = n.slice(0, -language.length - 2).trim();
  return n || name;
}

/**
 * Where a point on the screen is on a page box, as fractions of its width
 * and height from its top left, however the box is turned (a rotated page)
 * or scaled: three markers at its corners show where they land
 */
export function pagePoint(
  box: HTMLElement,
  x: number,
  y: number
): { u: number; v: number } | null {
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
  // x,y = o + u·(ux − o) + v·(vy − o)
  const ax = ux.x - o.x;
  const ay = ux.y - o.y;
  const bx = vy.x - o.x;
  const by = vy.y - o.y;
  const det = ax * by - ay * bx;
  if (Math.abs(det) < 1e-6) return null;
  const px = x - o.x;
  const py = y - o.y;
  return { u: (px * by - py * bx) / det, v: (ax * py - ay * px) / det };
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  ...children: (Node | string | null | false)[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...(children.filter(Boolean) as (Node | string)[]));
  return e;
}

export class ReadAloud {
  private session: Session | null = null;
  /** Each page's text, by tab and page ("tab:page"): kept while reading,
   *  dropped when reading starts again (a page may have changed since:
   *  its text recognized, the tab given another file) */
  private texts = new Map<string, Promise<PageText | null>>();
  private voices: SpeechSynthesisVoice[] = [];
  /** Kept so the browser doesn't drop it (and its events) while speaking */
  private utterance: SpeechSynthesisUtterance | null = null;
  private word: { page: number; at: number; length?: number } | null = null;
  /** The highlight follows the reading until the reader scrolls away */
  private following = true;
  /** This reading's notice of a scan with only a stamp or a page number
   *  typed on it (#116): the document's bytes to look at its pages, how
   *  many were looked at, and whether it was said */
  private scanCheck: {
    session: Session;
    bytes: Promise<ArrayBuffer | null>;
    looked: number;
    said: boolean;
  } | null = null;
  private bar: HTMLElement | null = null;
  private status: HTMLElement | null = null;
  private playBtn: HTMLButtonElement | null = null;
  private offs: (() => void)[] = [];
  private watchdog = 0;
  /** Voices that report no words (Linux): the highlight is moved through
   *  the piece by a clock instead, at the voice's measured pace */
  private noWordEvents =
    (window as { paperwing?: { platform?: string } }).paperwing?.platform ===
    'linux';
  /** Characters a second at rate 1, measured on the pieces spoken */
  private cps = CHARS_PER_SECOND;
  private wordClock = 0;
  /** Tests turn the voice down (times the reader's volume) */
  volume = 1;

  constructor(private host: ReadAloudHost) {}

  get active(): boolean {
    return !!this.session;
  }

  get paused(): boolean {
    return !!this.session?.paused;
  }

  get tabId(): string | null {
    return this.session?.tabId ?? null;
  }

  /**
   * Reads the page shown ('page') or from it to the end ('end'). With
   * text selected: 'page' reads the selection, 'end' reads from its start
   * to the end of the document.
   */
  async start(
    tabId: string,
    scope: 'page' | 'end',
    selection?: { from: TextPoint; to: TextPoint } | null
  ): Promise<void> {
    this.stop();
    this.texts.clear();
    const viewer = this.host.viewer;
    const info = viewer.pageInfo(tabId);
    if (!info) return;
    if (typeof speechSynthesis === 'undefined') {
      this.host.toast("Read aloud isn't available on this computer.");
      return;
    }
    const all = await loadVoices();
    this.voices =
      (window as { paperwing?: { platform?: string } }).paperwing?.platform ===
      'linux'
        ? onePerLanguage(all)
        : all;
    if (!this.voices.length) {
      this.host.toast(
        'No voices are installed on this computer. Add one in your system’s speech settings, then try again.'
      );
      return;
    }
    const first = selection ? selection.from.page : info.current - 1;
    const last =
      scope === 'end' ? info.total - 1 : selection ? selection.to.page : first;
    // (the selection's end is its last character, inclusive)
    const end =
      scope === 'page' && selection ? selection.to.index + 1 : undefined;
    const page = await this.nextPageWithText(tabId, first, last);
    if (page < 0) {
      this.host.toast(
        scope === 'page'
          ? 'This page has no text to read. If it’s a scanned page, recognize its text first.'
          : 'There’s no text to read from this page on. If these are scanned pages, recognize their text first.',
        {
          label: 'Recognize text',
          onClick: () => this.host.recognizeText(tabId),
        }
      );
      return;
    }
    const pos = selection && page === first ? selection.from.index : 0;
    this.session = { tabId, page, last, end, pos, paused: false, gen: 0 };
    void this.noteScan(this.session, page);
    this.following = true;
    this.showBar();
    this.listen();
    void this.speakFrom(page, pos, true);
  }

  /** Reads on from the word at `at` (clicked while reading or paused) */
  async readFrom(at: TextPoint): Promise<void> {
    const s = this.session;
    if (!s) return;
    const t = await this.text(s.tabId, at.page);
    if (!t || this.session !== s) return;
    // Past what was to be read: on to the end of that page
    if (
      at.page > s.last ||
      (at.page === s.last && s.end != null && at.index >= s.end)
    ) {
      s.last = at.page;
      s.end = undefined;
    }
    s.paused = false;
    this.following = true;
    this.word = null;
    this.updateBar();
    void this.speakFrom(at.page, wordStart(t, at.index), true, false);
  }

  /**
   * Read previous paragraph (|<): back to the start of the
   * paragraph being read, or, from its first sentence, to the one before
   * (on an earlier page if need be), as a music player's "previous" goes
   * back to the start of the song first. Paused, it stays paused there.
   */
  async previousParagraph(): Promise<void> {
    const s = this.session;
    if (!s) return;
    const t = await this.text(s.tabId, s.page);
    if (!t || this.session !== s) return;
    const here = paragraphAt(t, s.pos);
    const firstSentence = chunkAt(t, here);
    if (firstSentence && s.pos >= firstSentence[1])
      return this.goTo(s.page, here);
    const before = t.paragraphs.filter((p) => p < here).pop();
    if (before != null) return this.goTo(s.page, before);
    for (let page = s.page - 1; page >= 0; page--) {
      const prev = await this.text(s.tabId, page);
      if (this.session !== s) return;
      const last = prev?.spoken.trim() ? prev.paragraphs.at(-1) : undefined;
      if (last != null) return this.goTo(page, last);
    }
    return this.goTo(s.page, here);
  }

  /** Read next paragraph (>|): past the last one, reading ends */
  async nextParagraph(): Promise<void> {
    const s = this.session;
    if (!s) return;
    const t = await this.text(s.tabId, s.page);
    if (!t || this.session !== s) return;
    const within = (page: number, p: number) =>
      page < s.last || s.end == null || p < s.end;
    const next = t.paragraphs.find((p) => p > s.pos);
    if (next != null && within(s.page, next)) return this.goTo(s.page, next);
    const page = await this.nextPageWithText(s.tabId, s.page + 1, s.last);
    if (this.session !== s) return;
    if (page >= 0) void this.noteScan(s, page);
    const first =
      page < 0 ? undefined : (await this.text(s.tabId, page))?.paragraphs[0];
    if (this.session !== s) return;
    if (first != null && within(page, first)) return this.goTo(page, first);
    this.stop();
  }

  /** Moves the reading to `pos` on `page`: reads from there, or (paused)
   *  shows where it will go on from */
  private goTo(page: number, pos: number) {
    const s = this.session;
    if (!s) return;
    const turned = page !== s.page;
    this.following = true;
    if (!s.paused) {
      void this.speakFrom(page, pos, true, turned);
      return;
    }
    s.page = page;
    s.pos = pos;
    if (turned) this.host.turnTo(s.tabId, page + 1);
    this.updateBar();
    this.mark(page, pos);
  }

  pause() {
    const s = this.session;
    if (!s || s.paused) return;
    s.paused = true;
    s.gen++;
    clearTimeout(this.watchdog);
    clearInterval(this.wordClock);
    speechSynthesis.cancel();
    this.updateBar();
  }

  resume() {
    const s = this.session;
    if (!s || !s.paused) return;
    s.paused = false;
    this.following = true;
    this.updateBar();
    this.speakFrom(s.page, s.pos, true);
  }

  togglePause() {
    if (this.session?.paused) this.resume();
    else this.pause();
  }

  stop() {
    const s = this.session;
    if (!s) return;
    s.gen++;
    this.session = null;
    clearTimeout(this.watchdog);
    clearInterval(this.wordClock);
    speechSynthesis.cancel();
    this.utterance = null;
    this.word = null;
    this.texts.clear();
    this.offs.forEach((off) => off());
    this.offs = [];
    this.clearHighlight();
    this.bar?.remove();
    this.bar = null;
    document.body.classList.remove('is-reading-aloud');
  }

  /** The document changed (pages edited, another file in the tab) */
  documentChanged(tabId: string) {
    for (const key of [...this.texts.keys()])
      if (key.startsWith(`${tabId}:`)) this.texts.delete(key);
    if (this.session?.tabId !== tabId) return;
    this.stop();
  }

  private text(tabId: string, page: number): Promise<PageText | null> {
    const key = `${tabId}:${page}`;
    let t = this.texts.get(key);
    if (!t) {
      t = this.host.viewer
        .pageText(tabId, page)
        .then((r) => (r ? prepareText(r.text, r.boxes) : null))
        .catch((): null => null);
      this.texts.set(key, t);
    }
    return t;
  }

  /**
   * Says once a reading that the page it reads is a scan with only a
   * little typed text on it (a stamp or a page number): only that is read,
   * the rest of its words being in its picture. Looks at 20 such pages at
   * most a reading.
   */
  private async noteScan(s: Session, page: number): Promise<void> {
    const text = (await this.text(s.tabId, page))?.spoken ?? '';
    if (!hasLittleText(text)) return;
    if (this.scanCheck?.session !== s) {
      const ed = this.host.viewer.engineDoc(s.tabId);
      if (!ed) return;
      this.scanCheck = {
        session: s,
        bytes: Promise.resolve(ed.engine.saveAsCopy(ed.doc).toPromise()).catch(
          (): null => null
        ),
        looked: 0,
        said: false,
      };
    }
    const check = this.scanCheck;
    if (check.said || check.looked >= 20) return;
    check.looked++;
    const bytes = await check.bytes;
    if (!bytes || this.session !== s || check.said) return;
    const scans = await unreadScans(
      bytes,
      [{ index: page, text }],
      this.host.viewer.password(s.tabId)
    );
    if (!scans.length || this.session !== s || check.said) return;
    check.said = true;
    this.host.toast(
      'This page is a scan with only a little typed text on it (a stamp or a page number), so only that is read. Recognize its text to read the rest.',
      {
        label: 'Recognize text',
        onClick: () => this.host.recognizeText(s.tabId),
      }
    );
  }

  private async nextPageWithText(
    tabId: string,
    from: number,
    last: number
  ): Promise<number> {
    for (let p = from; p <= last; p++) {
      const t = await this.text(tabId, p);
      if (t && t.spoken.trim()) return p;
    }
    return -1;
  }

  private voice(): SpeechSynthesisVoice | undefined {
    const { voice } = readAloudPrefs();
    return (
      this.voices.find((v) => v.voiceURI === voice) ??
      defaultVoice(
        this.voices,
        userLanguage(),
        (window as { paperwing?: { platform?: string } }).paperwing?.platform
      )
    );
  }

  /** Speaks from `pos` on page `page`, a sentence at a time */
  private async speakFrom(
    page: number,
    pos: number,
    restart = false,
    /** false: the page is on the screen (a word on it was clicked) */
    turn = true,
    /** Times this piece was spoken and didn't start */
    tries = 0
  ) {
    const s = this.session;
    if (!s) return;
    const gen = ++s.gen;
    clearInterval(this.wordClock);
    if (restart) {
      speechSynthesis.cancel();
      // (speaking straight after cancelling loses the new words on some
      // systems; longer when that has just happened)
      await new Promise((r) => setTimeout(r, tries ? 250 : 60));
      if (gen !== s.gen) return;
    }
    const t = await this.text(s.tabId, page);
    if (gen !== s.gen || this.session !== s) return;
    const pageChanged = page !== s.page;
    s.page = page;
    s.pos = pos;
    let chunk = t ? chunkAt(t, pos) : null;
    // The end of a selection
    if (chunk && page === s.last && s.end != null) {
      if (chunk[0] >= s.end) chunk = null;
      else chunk = [chunk[0], Math.min(chunk[1], s.end)];
    }
    if (!t || !chunk) {
      const next = await this.nextPageWithText(s.tabId, page + 1, s.last);
      if (gen !== s.gen || this.session !== s) return;
      if (next < 0) this.stop();
      else this.speakFrom(next, 0);
      return;
    }
    if (pageChanged || restart) {
      if (turn && (this.following || pageChanged))
        this.host.turnTo(s.tabId, page + 1);
      this.updateBar();
    }
    const [a, b] = chunk;
    const u = new SpeechSynthesisUtterance(t.spoken.slice(a, b));
    const voice = this.voice();
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    }
    u.rate = readAloudPrefs().rate;
    u.volume = this.volume * readAloudPrefs().volume;
    // A voice that never starts (no sound device, a broken voice): say so
    // rather than show "Reading" with nothing heard
    clearTimeout(this.watchdog);
    this.watchdog = window.setTimeout(() => {
      if (gen !== s.gen || this.session !== s) return;
      this.stop();
      this.host.toast(
        'The voice didn’t start. Check your computer’s sound and speech settings, or choose another voice.'
      );
    }, START_TIMEOUT);
    let started = false;
    if (tries + 1 < START_TRIES)
      window.setTimeout(() => {
        if (started || gen !== s.gen || this.session !== s) return;
        void this.speakFrom(page, pos, true, false, tries + 1);
      }, START_RETRY);
    const words = wordStarts(t.spoken.slice(a, b));
    let wordEvents = 0;
    let startedAt = 0;
    u.onstart = () => {
      started = true;
      clearTimeout(this.watchdog);
      if (gen !== s.gen) return;
      s.pos = a;
      this.mark(page, a);
      startedAt = performance.now();
      // No words from this voice: a clock moves the highlight on
      let shown = 0;
      const rate = u.rate || 1;
      const runClock = () => {
        clearInterval(this.wordClock);
        this.wordClock = window.setInterval(() => {
          if (gen !== s.gen || this.session !== s || s.paused) {
            clearInterval(this.wordClock);
            return;
          }
          const w = wordAtTime(
            words,
            (performance.now() - startedAt) / 1000,
            this.cps * rate
          );
          if (!w || w.at === shown) return;
          shown = w.at;
          s.pos = a + w.at;
          this.mark(page, s.pos, w.length);
        }, 50);
      };
      if (this.noWordEvents) runClock();
      // A voice that does say its words can still skip a piece (Linux's,
      // at times, right after a jump): the clock starts if none comes soon
      else
        window.setTimeout(() => {
          if (!wordEvents && gen === s.gen && this.session === s) runClock();
        }, 900);
    };
    u.onboundary = (e) => {
      started = true;
      // (macOS also reports the end of the text as a word)
      if (gen !== s.gen || e.name !== 'word' || e.charIndex >= b - a) return;
      // The voice says which word: no clock needed
      wordEvents++;
      this.noWordEvents = false;
      clearInterval(this.wordClock);
      s.pos = a + e.charIndex;
      this.mark(page, s.pos, e.charLength);
    };
    u.onend = () => {
      if (gen !== s.gen) return;
      clearInterval(this.wordClock);
      // A piece of several words, and not one reported: from now on the
      // clock moves the highlight. Its pace is learned from the pieces
      // (a long enough one, so the pauses around it count little)
      if (words.length > 1 && !wordEvents) this.noWordEvents = true;
      const seconds = startedAt ? (performance.now() - startedAt) / 1000 : 0;
      if (this.noWordEvents && seconds > 1.5 && b - a > 20) {
        const measured = (b - a) / seconds / (u.rate || 1);
        if (measured > 4 && measured < 60)
          this.cps = this.cps * 0.5 + measured * 0.5;
      }
      void this.speakFrom(page, b);
    };
    u.onerror = (e) => {
      clearTimeout(this.watchdog);
      if (gen !== s.gen) return;
      if (e.error === 'interrupted' || e.error === 'canceled') return;
      this.stop();
      this.host.toast(`The voice stopped reading (${e.error}).`);
    };
    this.utterance = u;
    speechSynthesis.speak(u);
  }

  /* Highlight ----------------------------------------------------------- */

  private mark(page: number, at: number, length?: number) {
    this.word = { page, at, length };
    void this.draw();
  }

  private clearHighlight() {
    this.host.viewer
      .shadow()
      ?.querySelectorAll('.pw-ra-layer')
      .forEach((l) => l.remove());
  }

  /** Draws the word's highlight on its page (again after the pages move) */
  private async draw() {
    const s = this.session;
    const w = this.word;
    if (!s || !w) return;
    const t = await this.text(s.tabId, w.page);
    if (!t || this.word !== w) return;
    const viewer = this.host.viewer;
    const root = viewer.shadow();
    const layout = viewer.pageLayout(s.tabId);
    const size = viewer.pageSizes(s.tabId)[w.page];
    if (!root || !layout || !size || !viewer.isShowing(s.tabId)) return;
    const shown = findPages(root, layout);
    const target = shown.find((p) => p.index === w.page)?.page;
    // Highlights left on other pages
    root.querySelectorAll<HTMLElement>('.pw-ra-layer').forEach((l) => {
      if (l.parentElement !== target) l.remove();
    });
    const { color } = readAloudPrefs();
    if (!target || !color) {
      target?.querySelector('.pw-ra-layer')?.remove();
      return;
    }
    let layer = target.querySelector<HTMLElement>(':scope > .pw-ra-layer');
    if (!layer) {
      layer = el('div', { class: 'pw-ra-layer', 'aria-hidden': 'true' });
      // (multiply, like a highlighter: the text stays dark under the
      // colour; the layer blends with the page drawn under it)
      Object.assign(layer.style, {
        position: 'absolute',
        inset: '0',
        pointerEvents: 'none',
        mixBlendMode: 'multiply',
      });
      target.append(layer);
    }
    const rects = wordRects(t, w.at, w.length);
    const pad = 1.5;
    layer.replaceChildren(
      ...rects.map((r) => {
        const d = el('div', { class: 'pw-ra-word' });
        Object.assign(d.style, {
          position: 'absolute',
          left: `${((r.x - pad) / size.width) * 100}%`,
          top: `${((r.y - pad) / size.height) * 100}%`,
          width: `${((r.w + 2 * pad) / size.width) * 100}%`,
          height: `${((r.h + 2 * pad) / size.height) * 100}%`,
          background: color,
          opacity: '0.6',
          borderRadius: '2px',
        });
        return d;
      })
    );
    this.keepInView(layer.firstElementChild as HTMLElement | null);
  }

  /** Scrolls the word into view, unless the reader has scrolled away */
  private keepInView(word: HTMLElement | null) {
    if (!word || this.host.presenting()) return;
    const area = this.area();
    if (!area) return;
    // (the client box: what the scroll bars leave visible)
    const a = area.getBoundingClientRect();
    const top = a.top + area.clientTop;
    const left = a.left + area.clientLeft;
    const r = word.getBoundingClientRect();
    const across =
      r.left >= left + 24 && r.right <= left + area.clientWidth - 24;
    const down = r.top >= top + 24 && r.bottom <= top + area.clientHeight - 24;
    if (across && down) {
      this.following = true;
      return;
    }
    if (!this.following) return;
    this.scrolling = true;
    // A third of the way down; across too when the page is wider than the
    // window (zoomed in, or a turned page)
    if (!down) area.scrollTop += r.top - (top + area.clientHeight / 3);
    if (!across)
      area.scrollLeft += r.left + r.width / 2 - (left + area.clientWidth / 2);
    setTimeout(() => (this.scrolling = false), 200);
  }

  private scrolling = false;

  private area(): HTMLElement | null {
    return (
      this.host.viewer.shadow()?.querySelector<HTMLElement>('.bg-bg-app') ??
      null
    );
  }

  private listen() {
    const viewer = this.host.viewer;
    this.offs.push(
      viewer.onPagesMoved((tabId) => {
        if (tabId === this.session?.tabId) void this.draw();
      })
    );
    // Scrolling by hand: the highlight stops pulling the page along
    const away = () => {
      if (!this.scrolling) this.following = false;
    };
    const area = this.area();
    if (area) {
      // (pointerdown: dragging the scroll bar, or clicking in the pages)
      const events = ['wheel', 'touchmove', 'pointerdown', 'keydown'];
      for (const type of events)
        area.addEventListener(type, away, { passive: true });
      this.offs.push(() => {
        for (const type of events) area.removeEventListener(type, away);
      });
      // Clicking a word (while reading or paused) reads on from it.
      // Only a plain click: not a drag (selecting
      // text), not on a link, field or comment, not with a drawing tool.
      let down: { x: number; y: number; time: number } | null = null;
      const press = (e: PointerEvent) => {
        const plain =
          e.button === 0 &&
          !e.shiftKey &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey;
        down = plain ? { x: e.clientX, y: e.clientY, time: Date.now() } : null;
      };
      const release = (e: PointerEvent) => {
        const d = down;
        down = null;
        const s = this.session;
        if (!d || !s || e.button !== 0) return;
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) return;
        if (Date.now() - d.time > 800) return;
        const target = e.composedPath()[0];
        if (
          target instanceof Element &&
          target.closest(
            'a, button, input, textarea, select, [contenteditable], [role="button"]'
          )
        )
          return;
        const x = e.clientX;
        const y = e.clientY;
        // (after the viewer has handled the click: one that picks a comment
        // or a link isn't "read from here")
        setTimeout(async () => {
          if (this.session !== s || this.host.viewer.clickTaken(s.tabId))
            return;
          const at = await this.pointAt(x, y);
          if (at && this.session === s) void this.readFrom(at);
        }, 50);
      };
      area.addEventListener('pointerdown', press, true);
      area.addEventListener('pointerup', release, true);
      this.offs.push(() => {
        area.removeEventListener('pointerdown', press, true);
        area.removeEventListener('pointerup', release, true);
      });
    }
  }

  /** The word under a point on the screen */
  private async pointAt(x: number, y: number): Promise<TextPoint | null> {
    const s = this.session;
    const viewer = this.host.viewer;
    const root = viewer.shadow();
    const layout = s && viewer.pageLayout(s.tabId);
    if (!s || !root || !layout) return null;
    for (const { page, index } of findPages(root, layout)) {
      const r = page.getBoundingClientRect();
      if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      const size = viewer.pageSizes(s.tabId)[index];
      const p = size && pagePoint(page, x, y);
      const t = p && (await this.text(s.tabId, index));
      if (!size || !p || !t) return null;
      const i = wordAt(t, p.u * size.width, p.v * size.height);
      return i == null ? null : { page: index, index: i };
    }
    return null;
  }

  /* The control bar ------------------------------------------------------ */

  private showBar() {
    this.bar?.remove();
    const play = el('button', {
      type: 'button',
      class: 'ra-btn ra-play',
    }) as HTMLButtonElement;
    play.addEventListener('click', () => this.togglePause());
    const prev = el(
      'button',
      {
        type: 'button',
        class: 'ra-btn ra-prev',
        'aria-label': 'Read previous paragraph',
        title: 'Read previous paragraph',
      },
      icon('previous', 16)
    );
    prev.addEventListener('click', () => void this.previousParagraph());
    const next = el(
      'button',
      {
        type: 'button',
        class: 'ra-btn ra-next',
        'aria-label': 'Read next paragraph',
        title: 'Read next paragraph',
      },
      icon('next', 16)
    );
    next.addEventListener('click', () => void this.nextParagraph());
    const stop = el(
      'button',
      {
        type: 'button',
        class: 'ra-btn ra-stop',
        'aria-label': 'Stop reading',
        title: `Stop reading (${this.host.shortcut('readStop')})`,
      },
      icon('stop', 16)
    );
    stop.addEventListener('click', () => this.stop());

    const voice = el('select', {
      class: 'pref-select ra-voice',
      'aria-label': 'Voice',
      title: 'Voice',
    });
    this.fillVoices(voice);
    voice.addEventListener('change', () => {
      savePrefs({ voice: voice.value });
      this.restartAtWord();
    });

    const speed = el('select', {
      class: 'pref-select ra-speed',
      'aria-label': 'Speed',
      title: 'Speed',
    });
    for (const r of SPEEDS)
      speed.append(el('option', { value: String(r) }, `${r}×`));
    speed.value = String(readAloudPrefs().rate);
    speed.addEventListener('change', () => {
      savePrefs({ rate: Number(speed.value) });
      this.restartAtWord();
    });

    const swatch = el('span', { class: 'ra-swatch' });
    const colorBtn = el(
      'button',
      {
        type: 'button',
        class: 'ra-btn ra-color',
        'aria-label': 'Highlight colour',
        title: 'Highlight colour',
        'aria-haspopup': 'menu',
      },
      swatch
    ) as HTMLButtonElement;
    colorBtn.addEventListener('click', () => {
      const current = readAloudPrefs().color;
      const known = HIGHLIGHT_COLORS.some(([, c]) => c === current);
      this.host.menu(colorBtn, [
        ...HIGHLIGHT_COLORS.map(([name, c]) => ({
          label: name,
          icon: this.swatchIcon(c),
          checked: c === current,
          onClick: () => this.setColor(c),
        })),
        {
          label: 'Custom colour…',
          icon: this.swatchIcon(known || !current ? 'custom' : current),
          checked: !known && !!current,
          onClick: () => {
            const picker = colorPicker(
              current || READ_ALOUD_DEFAULTS.color,
              (c) => this.setColor(c)
            );
            this.host.popover(colorBtn, picker);
            picker.querySelector<HTMLElement>('[role="slider"]')?.focus();
          },
        },
        {
          label: 'No highlight',
          icon: this.swatchIcon(''),
          checked: !current,
          onClick: () => this.setColor(''),
        },
      ]);
    });

    this.status = el('span', { class: 'ra-status', 'aria-live': 'polite' });
    this.playBtn = play;
    this.bar = el(
      'div',
      { class: 'ra-bar', role: 'toolbar', 'aria-label': 'Read aloud' },
      prev,
      play,
      next,
      stop,
      this.status,
      el('span', { class: 'ra-sep' }),
      voice,
      speed,
      this.volumeButton(),
      colorBtn
    );
    document.body.append(this.bar);
    document.body.classList.add('is-reading-aloud');
    this.updateBar();
  }

  /** Volume: a button showing how loud, with a slider over it */
  private volumeButton(): HTMLButtonElement {
    const btn = el('button', {
      type: 'button',
      class: 'ra-btn ra-volume',
      'aria-haspopup': 'dialog',
    }) as HTMLButtonElement;
    const show = () => {
      const v = readAloudPrefs().volume;
      const pct = Math.round(v * 100);
      btn.replaceChildren(
        icon(v === 0 ? 'volumeOff' : v < 0.5 ? 'volumeLow' : 'volume', 16)
      );
      btn.setAttribute('aria-label', `Volume ${pct}%`);
      btn.title = `Volume: ${pct}%`;
    };
    show();
    /** Last volume heard, for unmuting */
    let before = readAloudPrefs().volume || 1;
    btn.addEventListener('click', () => {
      const slider = el('input', {
        type: 'range',
        class: 'ra-volume-slider',
        min: '0',
        max: '100',
        step: '5',
        'aria-label': 'Volume',
      }) as HTMLInputElement;
      const label = el('span', { class: 'ra-volume-pct' });
      const mute = el('button', {
        type: 'button',
        class: 'ra-btn',
      }) as HTMLButtonElement;
      const paint = () => {
        const v = readAloudPrefs().volume;
        slider.value = String(Math.round(v * 100));
        label.textContent = `${Math.round(v * 100)}%`;
        mute.replaceChildren(icon(v === 0 ? 'volumeOff' : 'volume', 16));
        mute.setAttribute('aria-label', v === 0 ? 'Unmute' : 'Mute');
        mute.title = v === 0 ? 'Unmute' : 'Mute';
        show();
      };
      const set = (v: number) => {
        if (v > 0) before = v;
        savePrefs({ volume: v });
        paint();
      };
      // (a voice's volume is fixed once it starts speaking: the sentence
      // starts again from the word, once the slider is let go)
      slider.addEventListener('input', () => set(Number(slider.value) / 100));
      slider.addEventListener('change', () => this.restartAtWord());
      mute.addEventListener('click', () => {
        set(readAloudPrefs().volume === 0 ? before : 0);
        this.restartAtWord();
      });
      paint();
      this.host.popover(
        btn,
        el(
          'div',
          { class: 'ra-volume-pop', role: 'group', 'aria-label': 'Volume' },
          mute,
          slider,
          label
        )
      );
      slider.focus();
    });
    return btn;
  }

  private swatchIcon(color: string): HTMLElement {
    const s = el('span', { class: 'ra-swatch' });
    if (color === 'custom') s.classList.add('is-custom');
    else if (color) s.style.background = color;
    else s.classList.add('is-none');
    return s;
  }

  private setColor(color: string) {
    savePrefs({ color });
    this.updateBar();
    if (color) void this.draw();
    else this.clearHighlight();
  }

  private fillVoices(select: HTMLSelectElement) {
    const current = this.voice();
    const mine = userLanguage().slice(0, 2).toLowerCase();
    const groups = new Map<string, SpeechSynthesisVoice[]>();
    for (const v of this.voices) {
      const name = languageName(v.lang);
      groups.set(name, [...(groups.get(name) ?? []), v]);
    }
    const order = [...groups.keys()].sort((x, y) => {
      const mx = groups.get(x)![0].lang.toLowerCase().startsWith(mine);
      const my = groups.get(y)![0].lang.toLowerCase().startsWith(mine);
      return mx === my ? x.localeCompare(y) : mx ? -1 : 1;
    });
    select.replaceChildren(
      ...order.map((name) =>
        el(
          'optgroup',
          { label: name },
          ...groups
            .get(name)!
            .sort((x, y) => x.name.localeCompare(y.name))
            .map((v) =>
              el('option', { value: v.voiceURI }, voiceName(v.name, name))
            )
        )
      )
    );
    if (current) select.value = current.voiceURI;
  }

  /** A new voice or speed: from the word being read, at once */
  private restartAtWord() {
    const s = this.session;
    if (!s || s.paused) return;
    void this.speakFrom(s.page, s.pos, true);
  }

  private updateBar() {
    const s = this.session;
    if (!s || !this.bar) return;
    const total = this.host.viewer.pageInfo(s.tabId)?.total ?? s.last + 1;
    if (this.status)
      this.status.textContent = s.paused
        ? `Paused · page ${s.page + 1} of ${total}`
        : `Reading page ${s.page + 1} of ${total}`;
    if (this.playBtn) {
      const label = s.paused ? 'Go on reading' : 'Pause reading';
      this.playBtn.replaceChildren(icon(s.paused ? 'play' : 'pause', 16));
      this.playBtn.setAttribute('aria-label', label);
      this.playBtn.title = `${label} (${this.host.shortcut('readPause')})`;
    }
    const color = readAloudPrefs().color;
    const swatch = this.bar.querySelector<HTMLElement>('.ra-color .ra-swatch');
    if (swatch) {
      swatch.style.background = color || '';
      swatch.classList.toggle('is-none', !color);
    }
  }
}
