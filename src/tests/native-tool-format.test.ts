import { describe, it, expect, beforeEach } from 'vitest';
import { HYPER_PRESETS } from 'hyper-compress-wasm';
import {
  bentoSteps,
  coveredKeys,
  defaults,
  doneText,
  type DoneInfo,
  perPageSteps,
  resultOf,
  type Values,
} from '../acro/tools/spec';
import compress, { LEVELS, matchLevel } from '../acro/tools/specs/compress-pdf';
import pageLabels from '../acro/tools/specs/add-page-labels';
import editMetadata from '../acro/tools/specs/edit-metadata';
import watermark from '../acro/tools/specs/add-watermark';
import rotateCustom from '../acro/tools/specs/rotate-custom';
import duplex from '../acro/tools/specs/duplex-collate';
import booklet from '../acro/tools/specs/pdf-booklet';
import posterize from '../acro/tools/specs/posterize-pdf';
import {
  revealControls,
  setControls,
  statusKind,
  trackObservers,
} from '../reskin/engine';
import { toolPanel } from '../acro/tools/panel';

describe('compress-pdf levels', () => {
  it('match hyper-compress-wasm presets for every option the panel shows', () => {
    const presets = HYPER_PRESETS as unknown as Record<
      string,
      Record<string, unknown>
    >;
    for (const level of Object.keys(LEVELS)) {
      for (const [key, value] of Object.entries(LEVELS[level])) {
        const want = presets[level][key];
        expect(
          key === 'maxDpi' ? String(want) : want,
          `${level}.${key}`
        ).toEqual(value);
      }
    }
  });

  it('a level fills the switches; a switch moves the level', () => {
    const v: Values = { ...defaults(compress), level: 'high' };
    Object.assign(v, compress.link!('level', v) || {});
    expect(v.imageQuality).toBe(20);
    expect(v.removeStandardFonts).toBe(true);
    expect(matchLevel(v)).toBe('high');
    v.clipImages = false;
    expect(compress.link!('clipImages', v)).toEqual({ level: 'custom' });
    // Greyscale is kept across levels: it doesn't move the level
    expect(compress.link!('grayscale', { ...v, clipImages: true })).toBe(
      undefined
    );
  });
});

describe('repeat fields', () => {
  it('page labels: Add rule once for each card past the first, then fill', () => {
    const rule = { pages: '', style: 'DecimalArabic', prefix: '', start: 1 };
    const steps = bentoSteps(pageLabels, {
      ...defaults(pageLabels),
      rules: [rule, { ...rule, pages: '3-5' }, { ...rule, prefix: 'A-' }],
    });
    expect(steps[0]).toEqual({ '#add-rule-btn': 2 });
    expect(
      steps[1]['@#label-rules > div:nth-child(2) > div:nth-child(2) > input']
    ).toBe('3-5');
    expect(
      steps[1][
        '@#label-rules > div:nth-child(3) > div:nth-child(3) input[type="text"]'
      ]
    ).toBe('A-');
  });

  it('edit-metadata: clears the rows, adds one per row, fills them', () => {
    const steps = bentoSteps(editMetadata, {
      ...defaults(editMetadata),
      custom: [
        { key: 'Client', value: 'ACME' },
        { key: 'Ref', value: '42' },
      ],
    });
    const keys = steps.flatMap((s) => Object.keys(s));
    const clear = keys.indexOf('@@#custom-fields-container > div > button');
    const add = keys.indexOf('#add-custom-field');
    expect(clear).toBeGreaterThanOrEqual(0);
    expect(add).toBeGreaterThan(clear);
    expect(steps.find((s) => '#add-custom-field' in s)).toEqual({
      '#add-custom-field': 2,
    });
  });

  it('coverage tries a repeat with more rows', () => {
    const keys = coveredKeys(pageLabels);
    expect(keys.has('#add-rule-btn')).toBe(true);
  });
});

describe('values as functions', () => {
  it('duplex is apply, or tab when split into documents', () => {
    expect(resultOf(duplex, defaults(duplex))).toBe('apply');
    expect(resultOf(duplex, { ...defaults(duplex), grouped: true })).toBe(
      'tab'
    );
  });

  it('done toasts are worded from the run', () => {
    const run: DoneInfo = { messages: [], pageCount: 3, files: 1 };
    expect(
      doneText(posterize, { ...defaults(posterize), rows: 2, cols: 1 }, run)
    ).toBe('Posterized 3 pages into 6');
    expect(
      doneText(booklet, defaults(booklet), {
        ...run,
        messages: [
          {
            title: 'Success',
            text: 'Booklet created with 6 sheets!',
            kind: 'success',
          },
        ],
      })
    ).toBe('Created a booklet: 6 sheets');
  });
});

describe('per-page watermark', () => {
  it('sends page 1, then each page whose settings differ', () => {
    const base = { ...defaults(watermark), allPages: false };
    const pages = new Map<number, Values>([
      [1, { text: 'One' }],
      [2, { text: 'One' }],
      [3, { text: 'Three' }],
    ]);
    const steps = perPageSteps(watermark, base, pages);
    const navs = steps.filter((s) => '#page-num-input' in s);
    expect(navs).toEqual([{ '#page-num-input': 3 }]);
    const after = steps.slice(steps.indexOf(navs[0]) + 1);
    expect(after.some((s) => Object.values(s).includes('Three'))).toBe(true);
  });
});

describe('statusKind', () => {
  it('reads the status line colour, else the words', () => {
    const el = document.createElement('p');
    el.className = 'text-blue-400';
    expect(statusKind(el, 'Converting…')).toBe('info');
    el.className = 'text-red-400';
    expect(statusKind(el, 'Something')).toBe('error');
    el.className = 'text-green-400';
    expect(statusKind(el, 'Done')).toBe('success');
  });
});

describe('rotate-custom on a 40-page document', () => {
  /** A stand-in for jsdom's missing IntersectionObserver: nothing is ever
   *  in view, as in the hidden page */
  class FakeObserver {
    constructor(public cb: IntersectionObserverCallback) {}
    observe() {}
    unobserve() {}
    disconnect() {}
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }

  beforeEach(() => {
    (
      window as unknown as { IntersectionObserver: unknown }
    ).IntersectionObserver = FakeObserver;
    trackObservers(window);
    document.body.innerHTML =
      '<input id="batch-custom-angle" type="number" value="0"><div id="page-thumbnails"></div>';
    const list = document.getElementById('page-thumbnails')!;
    const draw = (n: number) => {
      const card = document.createElement('div');
      card.dataset.pageNumber = String(n);
      const input = document.createElement('input');
      input.type = 'number';
      input.id = `page-angle-${n - 1}`;
      input.value = '0';
      card.append(input);
      return card;
    };
    // As renderPagesProgressively: two batches of 8 drawn, then
    // placeholders drawn once they scroll into view
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const ph = e.target as HTMLElement;
        io.unobserve(ph);
        ph.replaceWith(draw(Number(ph.dataset.pageNumber)));
      }
    });
    for (let n = 1; n <= 40; n++) {
      if (n <= 16) list.append(draw(n));
      else {
        const ph = document.createElement('div');
        ph.dataset.pageNumber = String(n);
        ph.dataset.lazyLoad = 'true';
        list.append(ph);
        io.observe(ph);
      }
    }
  });

  it('draws the chosen pages past 16 before setting their angles', async () => {
    const values = {
      ...defaults(rotateCustom),
      pages: '5, 20, 38-40',
      angle: 12,
    };
    const steps = bentoSteps(rotateCustom, values);
    const keys = steps.flatMap((s) => Object.keys(s));
    expect(document.getElementById('page-angle-39')).toBeNull();
    const missing = await revealControls(
      rotateCustom.reveal!(values),
      keys,
      500
    );
    expect(missing).toEqual([]);
    for (const s of steps) expect(setControls(s)).toEqual([]);
    for (const i of [4, 19, 37, 38, 39])
      expect(
        (document.getElementById(`page-angle-${i}`) as HTMLInputElement).value
      ).toBe('12');
    // (pages not chosen stay lazy)
    expect(document.getElementById('page-angle-29')).toBeNull();
  });
});

describe('panel', () => {
  const host = {
    popover: () => {},
    docName: () => 'doc.pdf',
    pageCount: () => 12,
  };

  beforeEach(() => localStorage.clear());

  it('draws option groups', () => {
    const p = toolPanel(booklet, host, () => {});
    const groups = [...p.el.querySelectorAll('optgroup')].map((g) => g.label);
    expect(groups).toEqual([
      'US sizes',
      'A series',
      'B series',
      'C series (envelopes)',
    ]);
    // the computed note: 12 pages make 3 sheets, both sides
    expect(p.el.textContent).toContain('12 pages → 6 sheet sides');
  });

  it('a level fills the switches and a switch moves the level', () => {
    const p = toolPanel(compress, host, () => {});
    document.body.append(p.el);
    const level = p.el.querySelector<HTMLSelectElement>(
      'select[id^="tp-compress-pdf-level-"]'
    )!;
    level.value = 'high';
    level.dispatchEvent(new Event('change', { bubbles: true }));
    expect(p.values().imageQuality).toBe(20);
    const clip = p.el.querySelector<HTMLInputElement>(
      'input[id^="tp-compress-pdf-clipImages-"]'
    )!;
    clip.checked = !clip.checked;
    clip.dispatchEvent(new Event('change', { bubbles: true }));
    expect(p.values().level).toBe('custom');
    p.el.remove();
  });

  it("each page's own settings stay with it when pages move", () => {
    const p = toolPanel(watermark, { ...host, pageCount: () => 4 }, () => {});
    p.setValues({ allPages: false });
    const text = (value: string) => p.setValues({ text: value });
    text('one');
    p.showPage(3);
    text('three');
    const said = () =>
      Object.fromEntries(
        [...p.pageSettings()!].map(([page, v]) => [page, v.text])
      );
    expect(said()).toMatchObject({ 1: 'one', 3: 'three' });
    // Page 3 to the front: the panel still shows its settings
    p.pagesMoved([1, 2, 0, 3]);
    expect(said()).toMatchObject({ 1: 'three', 2: 'one' });
    text('three, again');
    p.showPage(2);
    expect(p.values().text).toBe('one');
    // The page shown is taken out: its settings go with it
    p.pagesMoved([0, -1, 1, 2]);
    p.showPage(1);
    expect(p.values().text).toBe('three, again');
    expect(Object.values(said())).not.toContain('one');
  });

  it('keeps following its controls however many times it is drawn again', () => {
    // (Markdown to PDF's preset: setValues on each pick; the second
    // redraw used to leave the tool reading the first one's values)
    const p = toolPanel(compress, host, () => {});
    document.body.append(p.el);
    const pick = (value: string) => {
      const level = p.el.querySelector<HTMLSelectElement>(
        'select[id^="tp-compress-pdf-level-"]'
      )!;
      level.value = value;
      level.dispatchEvent(new Event('change', { bubbles: true }));
    };
    for (const value of ['high', 'low', 'medium', 'high']) {
      p.setValues({ level: value });
      expect(p.values().level).toBe(value);
      expect(document.body.contains(p.el)).toBe(true);
    }
    pick('low');
    expect(p.values().level).toBe('low');
    // Reset draws it again too
    p.el.querySelector<HTMLButtonElement>('.tp-reset')!.click();
    pick('high');
    expect(p.values().level).toBe('high');
    expect(document.querySelectorAll('.tp-body').length).toBe(1);
    p.el.remove();
  });
});
