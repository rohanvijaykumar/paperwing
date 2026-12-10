import { describe, expect, it } from 'vitest';
import {
  DEFAULT_PROPS,
  FIT_KEY,
  autoFontSize,
  cleanProps,
  fitDrawnMark,
  fitFontSize,
  fitRepeatSize,
  markFields,
  overlayWords,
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

describe('auto-size text', () => {
  it('fits the text once across the mark, within its height', () => {
    // 8 letters: 4 units wide at 1pt; 90% of 100 wide is 22.5pt
    expect(fitFontSize('REDACTED', 100, 100, 'helvetica', measure)).toBe(22.5);
    // a line 16pt tall: 75% of it
    expect(fitFontSize('REDACTED', 400, 16, 'helvetica', measure)).toBe(12);
    expect(fitFontSize('REDACTED', 2, 2, 'helvetica', measure)).toBe(4);
  });

  it('repeated, it shows at least twice across, no bigger than body text', () => {
    // "SECRET SECRET": 6.5 units; 90% of 300 is 270 → 41pt, but 12 at most
    expect(fitRepeatSize('SECRET', 300, 50, 'helvetica', measure)).toBe(12);
    // 90% of 60 wide / 6.5 = 8.3 → 8pt: two copies fit
    const size = fitRepeatSize('SECRET', 60, 16, 'helvetica', measure);
    expect(size).toBe(8);
    expect(measure('SECRET SECRET') * size).toBeLessThanOrEqual(60);
    // smaller than the size that fits it once
    expect(size).toBeLessThan(
      fitFontSize('SECRET', 60, 16, 'helvetica', measure)
    );
  });

  it('a text mark is sized for its shortest line', () => {
    const lines = [rect(200, 16), rect(40, 16)];
    expect(autoFontSize('ABCD', 'helvetica', lines, false, measure)).toBe(
      fitFontSize('ABCD', 40, 16, 'helvetica', measure)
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
    expect(once.fontSize).toBe(37.5);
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
    expect(out.fontSize).toBe(8);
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
