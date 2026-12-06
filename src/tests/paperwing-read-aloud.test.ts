// Read aloud (src/acro/read-aloud.ts): how a page's text is cut into pieces
// to speak, which boxes a spoken word highlights, and how voices are named.
// The speaking itself runs in the desktop app (bench/check-read-aloud.mjs).
import { describe, expect, it } from 'vitest';
import {
  chunkAt,
  prepareText,
  readAloudPrefs,
  onePerLanguage,
  defaultVoice,
  wordStarts,
  wordAtTime,
  voiceName,
  paragraphAt,
  wordAt,
  wordRects,
  wordStart,
} from '../acro/read-aloud';
import { hexToHsv, hsvToHex, normalizeHex } from '../acro/color-picker';
import { setPrefs } from '../acro/prefs';

/** Text laid out as PDFium gives it: one box per character, lines 20pt
 *  apart, \r\n between lines (no size) */
function page(lines: string[]) {
  let text = '';
  const boxes: { x: number; y: number; w: number; h: number }[] = [];
  lines.forEach((line, n) => {
    if (n) {
      text += '\r\n';
      boxes.push({ x: 0, y: 0, w: 0, h: 0 }, { x: 0, y: 0, w: 0, h: 0 });
    }
    [...line].forEach((ch, i) => {
      text += ch;
      boxes.push(
        ch === ' '
          ? { x: 0, y: 0, w: 0, h: 0 }
          : { x: 10 + i * 6, y: 20 + n * 20, w: 5, h: 10 }
      );
    });
  });
  return prepareText(text, boxes);
}

/** Lines placed anywhere: [text, top, left] in points */
function placed(lines: [string, number, number?][]) {
  let text = '';
  const boxes: { x: number; y: number; w: number; h: number }[] = [];
  lines.forEach(([line, y, x = 10], n) => {
    if (n) {
      text += '\r\n';
      boxes.push({ x: 0, y: 0, w: 0, h: 0 }, { x: 0, y: 0, w: 0, h: 0 });
    }
    [...line].forEach((ch, i) => {
      text += ch;
      boxes.push(
        ch === ' '
          ? { x: 0, y: 0, w: 0, h: 0 }
          : { x: x + i * 6, y, w: 5, h: 10 }
      );
    });
  });
  return prepareText(text, boxes);
}
const starts = (t: ReturnType<typeof placed>) =>
  t.paragraphs.map((p) => t.spoken.slice(p, p + 8).trim());

describe('read aloud', () => {
  it('keeps the text the same length (indexes still match the boxes)', () => {
    const t = page(['One line.', 'Two lines.']);
    expect(t.spoken).toBe('One line.  Two lines.');
    expect(t.spoken.length).toBe(t.boxes.length);
  });

  it('speaks a sentence at a time', () => {
    const t = page(['First sentence. Second one!', 'Third?']);
    const pieces: string[] = [];
    for (let pos = 0, c = chunkAt(t, pos); c; pos = c[1], c = chunkAt(t, pos))
      pieces.push(t.spoken.slice(c[0], c[1]));
    expect(pieces).toEqual(['First sentence.', 'Second one!', 'Third?']);
  });

  it('pauses after a heading (a short line without punctuation)', () => {
    const t = page([
      'Introduction',
      'This paragraph runs over several lines, as',
      'paragraphs do, and its lines are about the',
      'same length until the sentence ends here.',
    ]);
    const first = chunkAt(t, 0)!;
    expect(t.spoken.slice(...first)).toBe('Introduction');
    const second = chunkAt(t, first[1])!;
    expect(t.spoken.slice(...second)).toBe(
      'This paragraph runs over several lines, as  paragraphs do, and its lines are about the  same length until the sentence ends here.'
    );
  });

  it('cuts a very long sentence at a space', () => {
    const long = Array.from({ length: 80 }, (_, i) => `word${i}`).join(' ');
    const t = page([long]);
    const [a, b] = chunkAt(t, 0)!;
    expect(b - a).toBeLessThanOrEqual(320);
    expect(t.spoken[b]).toBe(' ');
  });

  it('is done at the end of the text', () => {
    const t = page(['Only this.']);
    expect(chunkAt(t, t.spoken.length)).toBeNull();
    expect(chunkAt(page(['   ']), 0)).toBeNull();
  });

  it('highlights the whole word, one box per line', () => {
    const t = page(['Read these words']);
    // "these" starts at 5; the voice may not say how long the word is
    expect(wordRects(t, 5)).toEqual([{ x: 40, y: 20, w: 29, h: 10 }]);
    expect(wordRects(t, 5, 5)).toEqual([{ x: 40, y: 20, w: 29, h: 10 }]);
  });

  it('a word split over two lines gets two boxes', () => {
    const t = page(['hyphen-', 'ated']);
    expect(wordRects(t, 0, t.spoken.length)).toEqual([
      { x: 10, y: 20, w: 41, h: 10 },
      { x: 10, y: 40, w: 23, h: 10 },
    ]);
  });

  it('finds paragraphs: a gap, a heading, a bullet, a short last line', () => {
    const long = 'This line of the paragraph runs on to the right edge and';
    const t = placed([
      ['Heading', 10],
      [long, 24],
      ['ends here.', 38],
      // a gap
      [long, 66],
      [long, 80],
      ['the end of it.', 94],
      // no gap, but the line before ended short
      [long, 108],
      [long, 122],
      ['• A bullet point on its own line', 136],
      ['• Another one, that runs on to a', 150],
      ['  second line', 164, 22],
    ]);
    expect(starts(t)).toEqual([
      'Heading',
      'This lin',
      'This lin',
      'This lin',
      '• A bull',
      '• Anothe',
    ]);
    // (a paragraph's lines run on: no stop between them)
    expect(t.paragraphs).toHaveLength(6);
  });

  it('a new column is a new paragraph', () => {
    const line = 'Words in a column of text that goes on';
    const t = placed([
      [line, 10],
      [line, 24],
      [line, 38],
      [line, 10, 300],
      [line, 24, 300],
    ]);
    expect(t.paragraphs).toHaveLength(2);
    expect(t.paragraphs[1]).toBe(
      t.spoken.lastIndexOf(line, t.spoken.length - line.length - 3)
    );
  });

  it('the paragraph holding a word, and no piece runs into the next', () => {
    const long = 'This line of the paragraph runs on to the right edge and';
    const t = placed([
      [long, 10],
      ['no full stop', 24],
      [long, 60],
    ]);
    expect(t.paragraphs).toHaveLength(2);
    const second = t.paragraphs[1];
    expect(paragraphAt(t, second + 5)).toBe(second);
    expect(paragraphAt(t, 3)).toBe(0);
    const first = chunkAt(t, 0)!;
    expect(first[1]).toBeLessThanOrEqual(second);
  });

  it('names voices without what their language group says', () => {
    const us = 'English (United States)';
    expect(voiceName('Microsoft David - English (United States)', us)).toBe(
      'David'
    );
    expect(voiceName('Eddy (English (United States))', us)).toBe('Eddy');
    expect(voiceName('Samantha', us)).toBe('Samantha');
  });

  it('puts broken settings right', () => {
    setPrefs({ readAloud: { voice: 5, rate: 9, volume: 3, color: 'red' } });
    expect(readAloudPrefs()).toEqual({
      voice: '',
      rate: 1,
      volume: 1,
      color: '#ffd400',
    });
    setPrefs({ readAloud: { voice: 'x', rate: 1.5, volume: 0, color: '' } });
    expect(readAloudPrefs()).toEqual({
      voice: 'x',
      rate: 1.5,
      volume: 0,
      color: '',
    });
  });

  it('finds the word under a click', () => {
    const t = page(['Read these words', 'Second line here']);
    // in "these" (x 40–69, y 20–30)
    expect(wordAt(t, 55, 25)).toBe(5);
    // on its first letter's left edge
    expect(wordAt(t, 40.5, 21)).toBe(5);
    // just past the end of the line: its last word
    expect(wordAt(t, 112, 25)).toBe(11);
    // the second line
    const second = t.spoken.indexOf('line');
    expect(wordAt(t, 10 + 7 * 6 + 2, 45)).toBe(second);
    // just under a word still counts; far out in the margin doesn't
    expect(wordAt(t, 30, 34)).toBe(0);
    expect(wordAt(t, 400, 25)).toBeNull();
    expect(wordAt(t, 30, 60)).toBeNull();
  });

  it('starts at the beginning of a word', () => {
    const t = page(['Read these words']);
    expect(wordStart(t, 7)).toBe(5);
    expect(wordStart(t, 5)).toBe(5);
    expect(wordStart(t, 0)).toBe(0);
  });

  it('colour picker: hex codes and back', () => {
    expect(normalizeHex('#FFD400')).toBe('#ffd400');
    expect(normalizeHex('f00')).toBe('#ff0000');
    expect(normalizeHex('#12345')).toBeNull();
    expect(normalizeHex('red')).toBeNull();
    for (const hex of ['#ffd400', '#4ade80', '#60a5fa', '#000000', '#ffffff'])
      expect(hsvToHex(hexToHsv(hex))).toBe(hex);
    expect(hexToHsv('#ff0000')).toEqual({ h: 0, s: 1, v: 1 });
    expect(hsvToHex({ h: 120, s: 1, v: 1 })).toBe('#00ff00');
  });
});

describe('Linux voices (espeak-ng variants)', () => {
  const v = (name: string, lang: string) => ({ name, lang });
  it('keeps one voice per language: the plain one, or its first variant', () => {
    const voices = [
      v('English (America)', 'en-US'),
      v('English (America)+Adam', 'en-US'),
      v('English (America)+Annie', 'en-US'),
      v('English (Great Britain)+Adam', 'en-GB'),
      v('English (Great Britain)+Alex', 'en-GB'),
      v('Afrikaans espeak-ng', 'af'),
      v('Afrikaans+Adam', 'af'),
      v('en_US-lessac-medium', 'en-US'),
      v('en_US-amy-low', 'en-US'),
      v('Hindi+Adam', 'hi'),
    ];
    expect(onePerLanguage(voices).map((x) => x.name)).toEqual([
      'English (America)',
      'English (Great Britain)+Adam',
      'Afrikaans espeak-ng',
      'en_US-lessac-medium',
      'en_US-amy-low',
      'Hindi+Adam',
    ]);
  });
  it('leaves voices with no variants as they are (Windows, macOS)', () => {
    const voices = [
      v('Microsoft David - English (United States)', 'en-US'),
      v('Microsoft Zira - English (United States)', 'en-US'),
      v('Eddy (English (United States))', 'en-US'),
    ];
    expect(onePerLanguage(voices)).toEqual(voices);
  });
});

describe('the voice before one is picked', () => {
  const v = (name: string, lang: string, isDefault = false) => ({
    name,
    lang,
    default: isDefault,
  });
  // Chromium on Linux lists espeak-ng's voices alphabetically and flags the
  // first one, Afrikaans, as the default
  const linux = [
    v('Afrikaans espeak-ng', 'af', true),
    v('English (Great Britain)', 'en-GB'),
    v('English (America)', 'en-US'),
    v('German', 'de'),
  ];
  it('Linux: one in the user’s language, their region first', () => {
    expect(defaultVoice(linux, 'en-US', 'linux')?.name).toBe(
      'English (America)'
    );
    expect(defaultVoice(linux, 'en-IN', 'linux')?.name).toBe(
      'English (Great Britain)'
    );
    expect(defaultVoice(linux, 'de-DE', 'linux')?.name).toBe('German');
  });
  it('Linux: the first voice when none speaks the user’s language', () => {
    expect(defaultVoice(linux, 'ja-JP', 'linux')?.name).toBe(
      'Afrikaans espeak-ng'
    );
  });
  it('Windows and macOS: the system’s default voice comes first', () => {
    const voices = [
      v('Microsoft David - English (United States)', 'en-US'),
      v('Microsoft Hazel - English (United Kingdom)', 'en-GB', true),
    ];
    expect(defaultVoice(voices, 'en-US', 'win32')?.name).toBe(
      'Microsoft Hazel - English (United Kingdom)'
    );
    expect(defaultVoice(linux, 'en-US', 'darwin')?.name).toBe(
      'Afrikaans espeak-ng'
    );
  });
  it('no default: the user’s language (underscores too)', () => {
    const voices = [v('Amy', 'en_GB'), v('Lessac', 'en_US')];
    expect(defaultVoice(voices, 'en-US', 'win32')?.name).toBe('Lessac');
  });
});

describe('the word clock (voices that report no words: Linux)', () => {
  const words = wordStarts('One two  three, four.');
  it('finds where each word starts', () => {
    expect(words).toEqual([
      { at: 0, length: 3 },
      { at: 4, length: 3 },
      { at: 9, length: 6 },
      { at: 16, length: 5 },
    ]);
  });
  it('the word reached at an even pace', () => {
    expect(wordAtTime(words, 0, 10)).toEqual({ at: 0, length: 3 });
    expect(wordAtTime(words, 0.5, 10)).toEqual({ at: 4, length: 3 });
    expect(wordAtTime(words, 1, 10)).toEqual({ at: 9, length: 6 });
    expect(wordAtTime(words, 9, 10)).toEqual({ at: 16, length: 5 });
  });
  it('nothing in an empty piece', () => {
    expect(wordAtTime(wordStarts('   '), 1, 10)).toBeNull();
  });
});
