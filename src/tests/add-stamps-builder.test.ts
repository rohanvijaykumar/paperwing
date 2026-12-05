import { describe, expect, it } from 'vitest';
import {
  DATE_FORMATS,
  defaultStampOptions,
  formatStampDate,
  konvaFont,
  stampLayout,
  stampSize,
  stampSubText,
  uploadSize,
  wrapLines,
  type Measure,
} from '../acro/tools/custom/add-stamps-builder';

/** Every character half the font size wide */
const measure: Measure = (text, font) => {
  const size = Number(/(\d+(?:\.\d+)?)px/.exec(font)?.[1] ?? 10);
  return Array.from(text).length * size * 0.5;
};
/** Saturday 5 December 2026, 14:07:09.045 (local time) */
const when = new Date(2026, 11, 5, 14, 7, 9, 45);

describe('Add stamps: date formats (dayjs, English)', () => {
  it('formats every format the dialog offers', () => {
    const got = Object.fromEntries(
      DATE_FORMATS.flatMap((g) => g.formats).map((f) => [
        f,
        formatStampDate(when, f),
      ])
    );
    expect(got).toEqual({
      'YYYY-MM-DD': '2026-12-05',
      'YYYY/MM/DD': '2026/12/05',
      YYYY年MM月DD日: '2026年12月05日',
      'DD-MM-YYYY': '05-12-2026',
      'DD/MM/YYYY': '05/12/2026',
      'MM/DD/YYYY': '12/05/2026',
      'dddd, MMMM D, YYYY': 'Saturday, December 5, 2026',
      'MMM D, YYYY': 'Dec 5, 2026',
      'D MMMM YYYY': '5 December 2026',
      'HH:mm:ss': '14:07:09',
      'HH:mm': '14:07',
      'hh:mm A': '02:07 PM',
      'h:mm A': '2:07 PM',
      'HH:mm:ss.SSS': '14:07:09.045',
      'YYYY-MM-DD HH:mm:ss': '2026-12-05 14:07:09',
      'YYYY-MM-DD HH:mm': '2026-12-05 14:07',
      'DD/MM/YYYY HH:mm': '05/12/2026 14:07',
      'MM/DD/YYYY hh:mm A': '12/05/2026 02:07 PM',
      'YYYY年MM月DD日 HH:mm': '2026年12月05日 14:07',
      'dddd, MMMM D, YYYY HH:mm': 'Saturday, December 5, 2026 14:07',
      'D MMMM YYYY HH:mm': '5 December 2026 14:07',
    });
  });

  it('shows midnight and noon on a 12-hour clock', () => {
    expect(formatStampDate(new Date(2026, 0, 1, 0, 0), 'h:mm A')).toBe(
      '12:00 AM'
    );
    expect(formatStampDate(new Date(2026, 0, 1, 12, 5), 'hh:mm a')).toBe(
      '12:05 pm'
    );
  });

  it('keeps text in brackets as it is', () => {
    expect(formatStampDate(when, '[Day] D')).toBe('Day 5');
  });
});

describe('Add stamps: the stamp builder', () => {
  it('quotes font families with spaces, as Konva does', () => {
    expect(konvaFont('normal', 30, 'Times New Roman')).toBe(
      'normal normal 30px "Times New Roman"'
    );
    expect(
      konvaFont(
        'bold',
        16,
        'SimSun, Songti SC, STSong, 宋体, "Noto Serif SC", serif'
      )
    ).toBe(
      'bold normal 16px SimSun, "Songti SC", STSong, 宋体, "Noto Serif SC", serif'
    );
  });

  it('starts with the extension’s defaults', () => {
    const o = defaultStampOptions();
    expect(o).toMatchObject({
      text: 'Draft',
      textColor: '#ffffff',
      fontFamily: 'Arial',
      backgroundColor: '#00b445',
      borderColor: null,
      borderStyle: 'solid',
      showName: true,
      showDate: true,
      dateFormat: 'YYYY-MM-DD',
    });
  });

  it('joins name, date and extra text with " · "', () => {
    const o = defaultStampOptions();
    expect(stampSubText(o, when)).toBe('Unknown User · 2026-12-05');
    expect(
      stampSubText({ ...o, userName: '  Alex ', extraText: ' ok ' }, when)
    ).toBe('Alex · 2026-12-05 · ok');
    expect(stampSubText({ ...o, showName: false }, when)).toBe('2026-12-05');
    expect(stampSubText({ ...o, showName: false, showDate: false }, when)).toBe(
      ''
    );
  });

  it('lays out a stamp with a second line', () => {
    const l = stampLayout(defaultStampOptions(), when, measure);
    // "Draft" 75 wide, "Unknown User · 2026-12-05" 200: 200 + 60
    expect(l.rect).toEqual({ x: 105, y: 19.5, width: 260, height: 81 });
    expect(l.main).toMatchObject({
      font: 'normal normal 30px Arial',
      size: 30,
      y: 34.5,
    });
    expect(l.main.lines).toEqual([{ text: 'Draft', width: 75 }]);
    expect(l.sub).toMatchObject({
      text: 'Unknown User · 2026-12-05',
      font: 'normal normal 16px Arial',
      y: 74.5,
    });
    expect(l.underlineY).toBeNull();
    expect(l.strikeY).toBeNull();
  });

  it('makes the text bigger, and centred, with no second line', () => {
    const o = {
      ...defaultStampOptions(),
      showName: false,
      showDate: false,
      fontStyle: ['bold', 'italic', 'underline', 'strikeout'] as const,
    };
    const l = stampLayout({ ...o, fontStyle: [...o.fontStyle] }, when, measure);
    // at least 180 wide (75 + 60 is less)
    expect(l.rect).toEqual({ x: 145, y: 19.5, width: 180, height: 81 });
    expect(l.main.size).toBe(36);
    expect(l.main.font).toBe('italic bold normal 36px Arial');
    expect(l.main.y).toBe(19.5 + 81 / 2 - 18);
    expect(l.sub).toBeNull();
    expect(l.underlineY).toBe(l.main.y + 36 + 4);
    expect(l.strikeY).toBe(l.main.y + 18);
  });

  it('wraps long text at words, as Konva does', () => {
    const tenEach: Measure = (t) => Array.from(t).length * 10;
    expect(
      wrapLines('hello world again', 100, '', tenEach).map((l) => l.text)
    ).toEqual(['hello', 'world', 'again']);
    expect(
      wrapLines('abcdefghijkl', 100, '', tenEach).map((l) => l.text)
    ).toEqual(['abcdefghij', 'kl']);
    expect(wrapLines('short', 100, '', tenEach)).toEqual([
      { text: 'short', width: 50 },
    ]);
  });

  it('places pictures at most 120 points on their longer side', () => {
    expect(stampSize(640, 639)).toEqual({ width: 120, height: 119.8125 });
    expect(stampSize(180, 81)).toEqual({ width: 120, height: 54 });
    expect(stampSize(100, 50)).toEqual({ width: 100, height: 50 });
  });

  it('scales uploads to 800 pixels as the extension does', () => {
    expect(uploadSize(1600, 1200)).toEqual({ width: 800, height: 600 });
    expect(uploadSize(600, 1600)).toEqual({ width: 300, height: 800 });
    expect(uploadSize(1000, 1000)).toEqual({ width: 800, height: 800 });
    expect(uploadSize(500, 400)).toEqual({ width: 500, height: 400 });
  });
});
