import { describe, expect, it } from 'vitest';
import {
  drawOverlayOnApply,
  overlayDraws,
  overlayPreview,
  turnedBox,
} from '../acro/redact-overlay';
import { LINE_HEIGHT } from '../acro/redact-props';

/** Every letter half the font size wide (and a space too) */
const measure = (text: string) => text.length * 0.5;
const rect = (x: number, y: number, width: number, height: number) => ({
  origin: { x, y },
  size: { width, height },
});

/** Rows drawn: inside their rect, across and down */
function inside(d: {
  rect: ReturnType<typeof rect>;
  size: number;
  rows: string[];
}) {
  for (const r of d.rows)
    expect(measure(r) * d.size).toBeLessThanOrEqual(d.rect.size.width);
  expect(d.rows.length * d.size * LINE_HEIGHT).toBeLessThanOrEqual(
    d.rect.size.height + 1e-9
  );
}

describe("a mark's overlay text, as drawn", () => {
  it('nothing without overlay text', () => {
    expect(overlayDraws({ rect: rect(0, 0, 100, 20) }, false, measure)).toEqual(
      []
    );
  });

  it('a text mark: each line its own rows, inside it', () => {
    const d = overlayDraws(
      {
        rect: rect(50, 100, 300, 30),
        segmentRects: [rect(50.4, 100.2, 300, 14), rect(50.4, 116, 60, 14)],
        overlayText: 'Redacted',
        overlayTextRepeat: true,
        fontSize: 12,
        fontFamily: 4,
      },
      false,
      measure
    );
    expect(d).toHaveLength(2);
    d.forEach(inside);
    // (whole points inside each line)
    expect(d[0].rect.origin.y).toBe(101);
    expect(d[0].rect.size.height).toBe(13);
    expect(d[0].rows[0].split(' ').length).toBeGreaterThan(
      d[1].rows[0].split(' ').length
    );
  });

  it('narrow, short and tall areas: rows inside, words whole, or nothing', () => {
    const base = {
      overlayText: 'Redacted',
      overlayTextRepeat: true,
      fontSize: 12,
      fontFamily: 4,
    };
    for (const r of [
      rect(60, 200, 18, 220),
      rect(120, 200, 280, 12),
      rect(120, 260, 280, 177),
      rect(450, 200, 30, 15),
    ]) {
      for (const d of overlayDraws({ ...base, rect: r }, false, measure)) {
        inside(d);
        expect(d.rows.every((row) => /^Redacted( Redacted)*$/.test(row))).toBe(
          true
        );
        expect(d.rect.origin.x).toBeGreaterThanOrEqual(r.origin.x);
        expect(d.rect.origin.y + d.rect.size.height).toBeLessThanOrEqual(
          r.origin.y + r.size.height
        );
      }
    }
    // 8 wide: not even at 4pt, nothing at all
    expect(
      overlayDraws({ ...base, rect: rect(0, 0, 8, 200) }, false, measure)
    ).toEqual([]);
  });

  it('on a page turned a quarter, laid out across its height', () => {
    const [d] = overlayDraws(
      { rect: rect(0, 0, 20, 200), overlayText: 'Redacted', fontSize: 12 },
      true,
      measure
    );
    expect(d.size).toBe(12);
  });
});

/** A pretend engine: its tasks, and what's called */
function fakeEngine(opts: { updateFails?: boolean } = {}) {
  const calls: { name: string; a?: any }[] = [];
  class Task<T> {
    private p: Promise<T>;
    resolve!: (v: T) => void;
    reject!: (e: unknown) => void;
    constructor(v?: T, fail = false) {
      this.p = new Promise<T>((res, rej) => {
        this.resolve = res;
        this.reject = rej;
      });
      if (arguments.length) {
        if (fail) this.reject(v);
        else this.resolve(v as T);
      }
    }
    toPromise() {
      return this.p;
    }
  }
  const engine: any = {
    applyRedaction: (_d: unknown, _p: unknown, a: any) => {
      calls.push({ name: 'apply', a });
      return new Task(true);
    },
    updatePageAnnotation: (_d: unknown, _p: unknown, a: any) => {
      calls.push({ name: 'update', a });
      return new Task(opts.updateFails ? 'nope' : true, !!opts.updateFails);
    },
    createPageAnnotation: (_d: unknown, _p: unknown, a: any) => {
      calls.push({ name: 'create', a });
      return new Task(a.id);
    },
    flattenAnnotation: (_d: unknown, _p: unknown, a: any) => {
      calls.push({ name: 'flatten', a });
      return new Task(true);
    },
  };
  return { engine, calls };
}

const mark = {
  id: 'm1',
  type: 28,
  rect: rect(100, 100, 200, 60),
  segmentRects: [] as ReturnType<typeof rect>[],
  overlayText: 'Redacted',
  overlayTextRepeat: true,
  fontSize: 10,
  fontFamily: 8,
  fontColor: '#FF0000',
  textAlign: 2,
  color: '#000000',
};

describe('applying a mark with overlay text', () => {
  it('the engine applies it without the words; they are drawn in after', async () => {
    const { engine, calls } = fakeEngine();
    drawOverlayOnApply(engine);
    const ok = await engine
      .applyRedaction({}, { index: 0, rotation: 0 }, mark)
      .toPromise();
    expect(ok).toBe(true);
    expect(calls.map((c) => c.name)).toEqual([
      'update',
      'apply',
      'create',
      'flatten',
    ]);
    expect(calls[0].a.overlayText).toBe('');
    expect(calls[0].a.color).toBe('#000000');
    expect(calls[1].a.overlayText).toBe('');
    const ft = calls[2].a;
    expect(ft).toMatchObject({
      type: 3,
      fontFamily: 8,
      fontColor: '#FF0000',
      textAlign: 2,
      verticalAlign: 1,
      color: 'transparent',
      strokeWidth: 0,
    });
    // inside the mark, in whole points
    expect(ft.rect.origin.x).toBeGreaterThanOrEqual(100);
    expect(ft.rect.origin.x + ft.rect.size.width).toBeLessThanOrEqual(300);
    expect(Number.isInteger(ft.rect.origin.x)).toBe(true);
    const rows = ft.contents.split('\r');
    expect(rows.length * ft.fontSize * LINE_HEIGHT).toBeLessThanOrEqual(60);
    expect(calls[3].a.id).toBe(ft.id);
  });

  it('a mark without overlay text, or anything else, is the engine’s', async () => {
    const { engine, calls } = fakeEngine();
    drawOverlayOnApply(engine);
    await engine
      .applyRedaction({}, { index: 0 }, { ...mark, overlayText: '' })
      .toPromise();
    expect(calls.map((c) => c.name)).toEqual(['apply']);
  });

  it("if the words can't be taken off it's still applied (as the engine draws it)", async () => {
    const { engine, calls } = fakeEngine({ updateFails: true });
    drawOverlayOnApply(engine);
    const ok = await engine.applyRedaction({}, { index: 0 }, mark).toPromise();
    expect(ok).toBe(true);
    expect(calls.map((c) => c.name)).toEqual(['update', 'apply']);
    expect(calls[1].a.overlayText).toBe('Redacted');
  });

  it('on a turned page the words turn back to read across it', async () => {
    for (const [rotation, turn, swapped] of [
      [1, 270, true],
      [2, 180, false],
      [3, 90, true],
    ] as const) {
      const { engine, calls } = fakeEngine();
      drawOverlayOnApply(engine);
      await engine.applyRedaction({}, { index: 0, rotation }, mark).toPromise();
      const ft = calls.find((c) => c.name === 'create')!.a;
      expect(ft.rotation).toBe(turn);
      const u = ft.unrotatedRect;
      // the box the rows were laid out for, in the middle of the plate
      expect(u.size.width).toBeCloseTo(
        swapped ? ft.rect.size.height : ft.rect.size.width
      );
      expect(u.size.height).toBeCloseTo(
        swapped ? ft.rect.size.width : ft.rect.size.height
      );
      expect(u.origin.x + u.size.width / 2).toBeCloseTo(
        ft.rect.origin.x + ft.rect.size.width / 2
      );
      expect(u.origin.y + u.size.height / 2).toBeCloseTo(
        ft.rect.origin.y + ft.rect.size.height / 2
      );
    }
    // not turned: no rotation at all
    const { engine, calls } = fakeEngine();
    drawOverlayOnApply(engine);
    await engine
      .applyRedaction({}, { index: 0, rotation: 0 }, mark)
      .toPromise();
    const ft = calls.find((c) => c.name === 'create')!.a;
    expect(ft.rotation).toBeUndefined();
    expect(ft.unrotatedRect).toBeUndefined();
  });

  it('is put on an engine once', async () => {
    const { engine, calls } = fakeEngine();
    drawOverlayOnApply(engine);
    drawOverlayOnApply(engine);
    await engine.applyRedaction({}, { index: 0 }, mark).toPromise();
    expect(calls.filter((c) => c.name === 'update')).toHaveLength(1);
  });
});

describe('the preview on the page', () => {
  const h = (type: string, props: Record<string, any>) => ({ type, props });

  it('the rows applying draws, in the same place, scaled', () => {
    const v: any = overlayPreview(
      h,
      {
        text: 'Redacted',
        repeat: true,
        size: 12,
        font: 4,
        align: 1,
        color: '#FFFFFF',
        rect: rect(120.2, 260, 280, 177),
        scale: 2,
      },
      measure
    );
    const [d] = overlayDraws(
      {
        rect: rect(120.2, 260, 280, 177),
        overlayText: 'Redacted',
        overlayTextRepeat: true,
        fontSize: 12,
        fontFamily: 4,
      },
      false,
      measure
    );
    expect(v.props.children).toHaveLength(d.rows.length);
    expect(v.props.style.fontSize).toBe(`${d.size * 2}px`);
    expect(v.props.style.overflow).toBe('hidden');
    expect(v.props.style.left).toBe(`${(d.rect.origin.x - 120.2) * 2}px`);
    expect(v.props.style.height).toBe(`${d.rect.size.height * 2}px`);
    expect(v.props.children[0].props.style.whiteSpace).toBe('pre');
  });

  it('on a turned page, the box turned back and in the middle', () => {
    const args = {
      text: 'Redacted',
      repeat: true,
      size: 12,
      font: 4,
      align: 1,
      color: '#FFFFFF',
      rect: rect(100, 100, 120, 300),
      scale: 2,
    };
    const flat: any = overlayPreview(h, args, measure, 0);
    expect(flat.props.style.transform).toBeUndefined();
    for (const [turn, deg] of [
      [1, 270],
      [3, 90],
    ]) {
      const v: any = overlayPreview(h, args, measure, turn);
      const [d] = overlayDraws(
        {
          rect: args.rect,
          overlayText: 'Redacted',
          overlayTextRepeat: true,
          fontSize: 12,
          fontFamily: 4,
        },
        true,
        measure
      );
      const { box } = turnedBox(d, turn);
      expect(v.props.style.transform).toBe(`rotate(${deg}deg)`);
      expect(v.props.style.width).toBe(`${d.rect.size.height * 2}px`);
      expect(v.props.style.height).toBe(`${d.rect.size.width * 2}px`);
      expect(v.props.style.left).toBe(`${(box.origin.x - 100) * 2}px`);
      // rows laid out across the plate's height
      expect(v.props.children).toHaveLength(d.rows.length);
      for (const r of d.rows)
        expect(measure(r) * d.size).toBeLessThanOrEqual(d.rect.size.height);
    }
    const upside: any = overlayPreview(h, args, measure, 2);
    expect(upside.props.style.transform).toBe('rotate(180deg)');
    expect(upside.props.style.width).toBe(flat.props.style.width);
  });

  it('nothing when no word fits', () => {
    expect(
      overlayPreview(
        h,
        {
          text: 'Redacted',
          repeat: false,
          size: 12,
          font: 4,
          align: 1,
          color: '#FFF',
          rect: rect(0, 0, 8, 100),
          scale: 1,
        },
        measure
      )
    ).toBeNull();
  });
});
