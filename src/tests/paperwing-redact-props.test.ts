import { beforeEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_PROPS,
  FIT_KEY,
  LINE_HEIGHT,
  MIN_SIZE,
  autoFontSize,
  cleanProps,
  fitDrawnMark,
  fitFontSize,
  fitRepeatSize,
  fontOf,
  layoutOverlay,
  loadProps,
  markFields,
  overlayPlate,
  overlayWords,
  saveProps,
  toolDefaults,
  type RedactProps,
} from '../acro/redact-props';

/** Every letter half the font size wide (and a space too) */
const measure = (text: string) => text.length * 0.5;
const rect = (width: number, height: number) => ({
  origin: { x: 10, y: 20 },
  size: { width, height },
});
const props = (p: Partial<RedactProps>): RedactProps => ({
  ...DEFAULT_PROPS,
  ...p,
});

describe('redaction properties', () => {
  it('cleans what was stored: anything wrong is the default', () => {
    const p = cleanProps({
      fill: 'red',
      outline: '#00ff00',
      font: 'comic',
      fontSize: 500,
      align: 'justify',
      codeSet: 'privacy',
      code: '(b)(6)',
    });
    expect(p.fill).toBe(DEFAULT_PROPS.fill);
    expect(p.outline).toBe('#00FF00');
    expect(p.font).toBe('helvetica');
    expect(p.fontSize).toBe(DEFAULT_PROPS.fontSize);
    expect(p.align).toBe('center');
    // (a code from another set: the set's first)
    expect(p.code).toBe('(d)(5)');
    expect(cleanProps({ fill: '' }).fill).toBe('');
  });

  it('overlay text is the custom text or the code, only when it is on', () => {
    expect(overlayWords(props({ overlay: false, text: 'X' }))).toBe('');
    expect(overlayWords(props({ overlay: true, text: ' Withheld ' }))).toBe(
      'Withheld'
    );
    expect(
      overlayWords(
        props({ overlay: true, overlayKind: 'code', code: '(b)(4)' })
      )
    ).toBe('(b)(4)');
  });
});

/** Every row of a layout fits the width (at 95%), and all of them the
 *  height */
function fits(
  l: { size: number; rows: string[] } | null,
  width: number,
  height: number
) {
  expect(l).not.toBeNull();
  for (const r of l!.rows)
    expect(measure(r) * l!.size).toBeLessThanOrEqual(width * 0.95 + 1e-9);
  expect(l!.rows.length * l!.size * LINE_HEIGHT).toBeLessThanOrEqual(
    height + 1e-9
  );
}

describe('overlay text layout', () => {
  it('is drawn in whole points inside the mark, 5% in from each side', () => {
    expect(
      overlayPlate({
        origin: { x: 100.00001, y: 19.6 },
        size: { width: 200, height: 14 },
      })
    ).toEqual({ x: 110, y: 20, width: 180, height: 13 });
    expect(
      overlayPlate({
        origin: { x: 5.2, y: 5.2 },
        size: { width: 0.5, height: 9 },
      })
    ).toBeNull();
  });

  it('repeated: whole rows fill the box, none past it', () => {
    // SECRET: 3 units at 1pt; 12pt → 36 wide, 13.8 a row
    const l = layoutOverlay('SECRET', 200, 100, 'helvetica', 12, true, measure);
    fits(l, 200, 100);
    expect(l!.size).toBe(12);
    // 7 rows of 13.8 fit 100 (8 would be 110.4)
    expect(l!.rows).toHaveLength(7);
    // 190 across: 4 copies (36 each, 6 a space between: 162; 5 is 204)
    expect(l!.rows[0]).toBe('SECRET SECRET SECRET SECRET');
    expect(new Set(l!.rows).size).toBe(1);
  });

  it('repeated in a short mark: one row, smaller if a row would not fit', () => {
    // 12pt tall: a 12pt row is 13.8, so 10pt (11.5) is the most that fits
    const l = layoutOverlay('SECRET', 300, 12, 'helvetica', 12, true, measure);
    fits(l, 300, 12);
    expect(l!.size).toBe(10);
    expect(l!.rows).toHaveLength(1);
  });

  it('never a word broken: a narrow mark gets the size that fits it, or nothing', () => {
    // 18 wide: "Redacted" (4 units) fits at 4pt (16 ≤ 17.1)
    const l = layoutOverlay(
      'Redacted',
      18,
      220,
      'helvetica',
      12,
      true,
      measure
    );
    fits(l, 18, 220);
    expect(l!.size).toBe(4);
    expect(l!.rows.every((r) => r === 'Redacted')).toBe(true);
    expect(l!.rows).toHaveLength(Math.floor(220 / (4 * LINE_HEIGHT)));
    // 10 wide: not even at 4pt, so nothing (no letters one under another)
    expect(
      layoutOverlay('Redacted', 10, 220, 'helvetica', 12, true, measure)
    ).toBeNull();
    expect(
      layoutOverlay('Redacted', 10, 220, 'helvetica', 12, false, measure)
    ).toBeNull();
  });

  it('too short for even the smallest row: nothing', () => {
    expect(
      layoutOverlay(
        'X',
        100,
        MIN_SIZE * LINE_HEIGHT - 0.1,
        'helvetica',
        12,
        false,
        measure
      )
    ).toBeNull();
  });

  it('once: as big as asked, wrapped at spaces when the mark is narrow', () => {
    const l = layoutOverlay(
      'Withheld by legal',
      60,
      100,
      'helvetica',
      10,
      false,
      measure
    );
    fits(l, 60, 100);
    expect(l!.size).toBe(10);
    expect(l!.rows.join(' ')).toBe('Withheld by legal');
    expect(l!.rows.length).toBeGreaterThan(1);
  });

  it('once, too much for the box: the whole rows that fit', () => {
    const l = layoutOverlay(
      'one two three four five six',
      40,
      5,
      'helvetica',
      10,
      false,
      measure
    );
    fits(l, 40, 5);
    expect(l!.rows).toHaveLength(1);
    expect('one two three four five six'.startsWith(l!.rows[0])).toBe(true);
  });

  it('a repeated text too wide once across is wrapped like single text', () => {
    // "AAAAAAAA BB" (5.5 units) doesn't fit 20 wide even at 4pt; its words do
    const l = layoutOverlay(
      'AAAAAAAA BB',
      20,
      40,
      'helvetica',
      12,
      true,
      measure
    );
    fits(l, 20, 40);
    expect(l!.rows.join(' ')).toBe('AAAAAAAA BB');
  });
});

describe('auto-size text', () => {
  it('fits the text in the box, as big as it goes (72 at most)', () => {
    // 8 letters: 4 units at 1pt; 95% of 100 is 95 → 23.5pt (one row)
    expect(fitFontSize('REDACTED', 100, 100, 'helvetica', measure)).toBe(23.5);
    // a line 16pt tall: 16 / 1.15 → 13.5
    expect(fitFontSize('REDACTED', 400, 16, 'helvetica', measure)).toBe(13.5);
    expect(fitFontSize('REDACTED', 2, 2, 'helvetica', measure)).toBe(4);
    expect(fitFontSize('X', 1000, 1000, 'helvetica', measure)).toBe(72);
  });

  it('several words in a tall narrow box: wrapped, bigger than on one row', () => {
    const one = (0.95 * 60) / measure('Withheld by legal');
    const size = fitFontSize(
      'Withheld by legal',
      60,
      200,
      'helvetica',
      measure
    );
    expect(size).toBeGreaterThan(one);
    fits(
      layoutOverlay(
        'Withheld by legal',
        60,
        200,
        'helvetica',
        size,
        false,
        measure
      ),
      60,
      200
    );
  });

  it('repeated: body text, smaller only to fit a row high or once across', () => {
    // 12 at most
    expect(fitRepeatSize('SECRET', 300, 50, 'helvetica', measure)).toBe(12);
    // a line 12 tall: one row of it, 12 / 1.15 → 10
    expect(fitRepeatSize('SECRET', 300, 12, 'helvetica', measure)).toBe(10);
    // 20 wide: once across, 95% of 20 / 3 → 6
    expect(fitRepeatSize('SECRET', 20, 50, 'helvetica', measure)).toBe(6);
    expect(fitRepeatSize('SECRET', 2, 50, 'helvetica', measure)).toBe(4);
  });

  it('a text mark is sized for its shortest line', () => {
    const lines = [rect(200, 16), rect(40, 16)];
    const p = overlayPlate(rect(40, 16))!;
    expect(autoFontSize('ABCD', 'helvetica', lines, false, measure)).toBe(
      fitFontSize('ABCD', p.width, p.height, 'helvetica', measure)
    );
  });

  it("a mark's fields: Repeat with Auto-size makes the text repeat", () => {
    const p = props({
      overlay: true,
      text: 'SECRET',
      repeat: true,
      autoSize: true,
    });
    const f = markFields(p, rect(300, 50), [], measure);
    expect(f.overlayText).toBe('SECRET');
    expect(f.overlayTextRepeat).toBe(true);
    expect(f.fontSize).toBe(12);
    const once = markFields(
      { ...p, repeat: false },
      rect(300, 50),
      [],
      measure
    );
    // (270 wide inside: 256.5 / 3 = 85.5, but 72 at most; 50 tall: 43)
    expect(once.fontSize).toBe(43);
  });

  it("a mark's fields: as set without Auto-size; no fill is transparent", () => {
    const f = markFields(
      props({
        fill: '',
        overlay: true,
        text: 'X',
        autoSize: false,
        fontSize: 9,
        font: 'times',
        align: 'right',
        outline: '#0055FF',
        fontColor: '#FF0000',
      }),
      rect(30, 10),
      [],
      measure
    );
    expect(f).toMatchObject({
      color: 'transparent',
      strokeColor: '#0055FF',
      fontSize: 9,
      fontFamily: 8,
      textAlign: 2,
      fontColor: '#FF0000',
      overlayColor: '#FF0000',
    });
  });

  it('standard fonts by family, bold and italic too', () => {
    expect([0, 3, 4, 7, 8, 11, -1, 12].map(fontOf)).toEqual([
      'courier',
      'courier',
      'helvetica',
      'helvetica',
      'times',
      'times',
      'helvetica',
      'helvetica',
    ]);
  });
});

describe('the default: no overlay text', () => {
  beforeEach(() => localStorage.clear());

  it("a fresh profile has none, on found marks or the tool's", () => {
    const p = loadProps();
    expect(p.overlay).toBe(false);
    expect(p.fill).toBe('#000000');
    expect(overlayWords(p)).toBe('');
    expect(markFields(p, rect(100, 20), [], measure).overlayText).toBe('');
    expect(toolDefaults(p).overlayText).toBe('');
  });

  it('turned on and saved, it stays on', () => {
    saveProps(props({ overlay: true, text: 'Withheld', repeat: true }));
    const p = loadProps();
    expect(p.overlay).toBe(true);
    expect(overlayWords(p)).toBe('Withheld');
  });

  it("saved by a test build (no version), it's off; its words are kept", () => {
    localStorage.setItem(
      'paperwing:redact-props',
      JSON.stringify({
        ...DEFAULT_PROPS,
        overlay: true,
        text: 'Redacted',
        repeat: true,
      })
    );
    const p = loadProps();
    expect(p.overlay).toBe(false);
    expect(p.text).toBe('Redacted');
    expect(p.repeat).toBe(true);
    expect(toolDefaults(p).overlayText).toBe('');
  });
});

describe('marks drawn by hand', () => {
  it('the tool defaults ask for fitting only with Auto-size and overlay text', () => {
    expect(
      toolDefaults(props({ overlay: true, text: 'X', autoSize: true }))[FIT_KEY]
    ).toBe(true);
    expect(
      toolDefaults(props({ overlay: true, text: 'X', autoSize: false }))[
        FIT_KEY
      ]
    ).toBe(false);
    expect(toolDefaults(props({ overlay: false }))[FIT_KEY]).toBe(false);
  });

  it('a drawn area is fitted, and the key taken off', () => {
    const drawn: Record<string, unknown> = {
      ...toolDefaults(
        props({ overlay: true, text: 'SECRET', autoSize: true, repeat: true })
      ),
      type: 28,
      rect: rect(60, 16),
      segmentRects: [],
    };
    const out = fitDrawnMark(drawn, measure);
    expect(FIT_KEY in out).toBe(false);
    // (54 wide inside it, 16 tall: one row, 16 / 1.15 → 13.5, 12 at most)
    expect(out.fontSize).toBe(12);
  });

  it('a drawn text mark is fitted to its lines', () => {
    const drawn: Record<string, unknown> = {
      ...toolDefaults(props({ overlay: true, text: 'ABCD', autoSize: true })),
      rect: rect(300, 40),
      segmentRects: [rect(300, 16), rect(40, 16)],
    };
    expect(fitDrawnMark(drawn, measure).fontSize).toBe(
      fitFontSize('ABCD', 40, 16, 'helvetica', measure)
    );
  });

  it('without the key (a mark of its own, or undone and redone) it is left as it is', () => {
    const a = { type: 28, fontSize: 30, overlayText: 'X', rect: rect(5, 5) };
    expect(fitDrawnMark(a, measure)).toBe(a);
    const off = { ...a, [FIT_KEY]: false };
    expect(fitDrawnMark(off, measure)).toEqual(a);
  });
});
