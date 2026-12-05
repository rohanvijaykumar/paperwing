import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import {
  BUILTIN_PRESETS,
  buildRequest,
  chooseDevice,
  cleanSettings,
  colorChoices,
  defaultAfterPass,
  defaultPaper,
  defaultSettings,
  fileNames,
  glassBox,
  insertAfter,
  interleave,
  nearestResolution,
  offeredResolutions,
  paperChoices,
  passTogether,
  previewRequest,
  reorderPages,
  scanName,
  settingsSummary,
  splitIntoFiles,
  startingSettings,
  visibility,
  type ScanSettings,
} from '../acro/scan-settings';
import { buildPdf, imageSettings } from '../acro/scan-process';
import { pageList, scanErrorMessage } from '../acro/scan';
import type { ScanCaps, ScanDevice, ScanSource } from '../acro/desktop';

const range = (min: number, max: number, step = 1, def = 0) => ({
  min,
  max,
  step,
  default: def,
});

const flatbed: ScanSource = {
  id: 'flatbed',
  duplex: false,
  resolutions: [75, 150, 300, 600, 1200],
  resolutionRange: null,
  colors: ['color', 'gray', 'bw'],
  maxWidth: 8.5,
  maxHeight: 11.69,
  minWidth: 0,
  minHeight: 0,
  canPreview: true,
  paperSizes: [],
  autoSize: true,
  autoDeskew: false,
  autoCrop: false,
  blankPageSkip: false,
  doubleFeed: false,
  invert: true,
  brightness: range(-1000, 1000, 1, 0),
  contrast: null,
  threshold: range(0, 100, 1, 50),
  sharpen: null,
  feederLoaded: null,
};
const feeder: ScanSource = {
  ...flatbed,
  id: 'feeder',
  duplex: false,
  resolutions: [100, 150, 200, 300, 400, 600],
  resolutionRange: range(100, 600, 50, 300),
  colors: ['gray'],
  maxHeight: 14,
  canPreview: false,
  autoSize: false,
  autoDeskew: true,
  blankPageSkip: true,
  doubleFeed: true,
  invert: false,
  brightness: null,
  threshold: null,
};
const caps = (
  driver: ScanCaps['driver'],
  ...sources: ScanSource[]
): ScanCaps => ({
  driver,
  nativeUi: driver === 'twain',
  sources,
});
const device = (driver: ScanDevice['driver']): ScanDevice => ({
  id: `${driver}:x`,
  driver,
  label: driver,
  name: 'X',
});
const settings = (patch: Partial<ScanSettings> = {}): ScanSettings => ({
  ...defaultSettings('en-US'),
  ...patch,
});

// A 2×1 white PNG
const PNG = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAC0lEQVR4nGP4DwYAFPIF+6QNfF4AAAAASUVORK5CYII='
  ),
  (c) => c.charCodeAt(0)
);

describe('which settings a scanner shows', () => {
  it('a flatbed and feeder: Source; Pages only for the feeder', () => {
    const c = caps('twain', flatbed, feeder);
    const devs = [device('twain'), device('wia')];
    let v = visibility(c, flatbed, settings(), devs);
    expect(v.source).toBe(true);
    expect(v.sides).toBe(false);
    expect(v.preview).toBe(true);
    expect(v.driver).toBe(true);
    expect(v.nativeUi).toBe(true);
    expect(v.transfer).toBe(true);
    v = visibility(
      c,
      feeder,
      settings({ source: 'feeder', sides: 'both' }),
      devs
    );
    expect(v.sides).toBe(true);
    expect(v.flipBacks).toBe(true);
    expect(v.preview).toBe(false);
    expect(v.doubleFeedStop).toBe(true);
    expect(v.customDpi).toBe(true);
  });

  it('a network scanner: its timeout, no TWAIN options, one driver', () => {
    const v = visibility(caps('escl', flatbed), flatbed, settings(), [
      device('escl'),
    ]);
    expect(v.source).toBe(false);
    expect(v.networkTimeout).toBe(true);
    expect(v.transfer).toBe(false);
    expect(v.nativeUi).toBe(false);
    expect(v.driver).toBe(false);
  });

  it('threshold with black and white; size fields with a custom size', () => {
    expect(
      visibility(null, flatbed, settings({ color: 'bw' }), []).threshold
    ).toBe(true);
    expect(
      visibility(null, flatbed, settings({ color: 'gray' }), []).threshold
    ).toBe(false);
    expect(
      visibility(null, flatbed, settings({ paper: 'custom' }), []).customSize
    ).toBe(true);
    expect(
      visibility(null, flatbed, settings({ paper: 'card' }), []).orientation
    ).toBe(true);
  });

  it('color modes: Autodetect needs color; black and white always', () => {
    expect(colorChoices(flatbed)).toEqual(['auto', 'color', 'gray', 'bw']);
    // (made black and white after the scan)
    expect(colorChoices(feeder)).toEqual(['gray', 'bw']);
  });

  it('paper sizes that fit, auto if it can, the preview box once drawn', () => {
    const fb = paperChoices(flatbed, false).map(([k]) => k);
    expect(fb).toContain('auto');
    expect(fb).toContain('letter');
    expect(fb).toContain('a4'); // 8.27 × 11.69 on an 8.5 × 11.69 glass
    expect(fb).not.toContain('legal');
    expect(fb).not.toContain('tabloid');
    expect(fb.slice(-2)).toEqual(['max', 'custom']);
    // (the preview box is on the glass: not for the feeder)
    const fd = paperChoices(feeder, true).map(([k]) => k);
    expect(fd).not.toContain('preview');
    expect(fd).toContain('legal');
    expect(fd).not.toContain('auto');
  });

  it('resolutions: the usual ones it has; the nearest to what was wanted', () => {
    expect(offeredResolutions(flatbed)).toEqual([75, 150, 300, 600, 1200]);
    expect(offeredResolutions(undefined)).toEqual([150, 200, 300, 600]);
    expect(nearestResolution([150, 300, 600], 400)).toBe(300);
    expect(nearestResolution([150, 300, 600], 500)).toBe(600);
  });

  it('a driver choice picks that device, else the best', () => {
    const devs = [device('twain'), device('wia'), device('escl')];
    expect(chooseDevice(devs, 'auto')?.driver).toBe('twain');
    expect(chooseDevice(devs, 'escl')?.driver).toBe('escl');
    expect(chooseDevice(devs, 'ica')?.driver).toBe('twain');
  });
});

describe('the request, and what is done afterwards', () => {
  it('black and white, brightness and contrast are done here, as the preview shows them', () => {
    const { request, plan } = buildRequest(
      settings({
        color: 'bw',
        threshold: 102,
        brightness: 50,
        contrast: 20,
        invert: true,
      }),
      caps('twain', flatbed),
      flatbed,
      null
    );
    // Gray from the scanner, nothing adjusted by it (each driver has its
    // own scale: this one's brightness runs -1000 to 1000)
    expect(request).toMatchObject({
      source: 'flatbed',
      duplex: false,
      color: 'gray',
      dpi: 300,
      paper: { width: 8.5, height: 11 },
      transfer: 'native',
    });
    for (const k of ['brightness', 'contrast', 'threshold', 'invert'] as const)
      expect(request[k]).toBeUndefined();
    expect(plan).toMatchObject({
      color: 'bw',
      threshold: 102,
      brightness: 50,
      contrast: 20,
      invert: true,
    });
    expect(plan.deskew).toBe(true);
    // Only a scanner that can't scan gray makes black and white itself
    const bwOnly = { ...flatbed, colors: ['bw'] as ScanSource['colors'] };
    const r = buildRequest(
      settings({ color: 'bw', threshold: 102 }),
      caps('twain', bwOnly),
      bwOnly,
      null
    );
    expect(r.request.color).toBe('bw');
    expect(r.request.threshold).toBe(40); // 102 of 255 on its 0-100 scale
    // Invert is for black and white only
    expect(
      buildRequest(
        settings({ color: 'gray', invert: true }),
        null,
        flatbed,
        null
      ).plan.invert
    ).toBe(false);
  });

  it('black and white from a scanner without it: gray, then made so', () => {
    const { request, plan } = buildRequest(
      settings({
        source: 'feeder',
        color: 'bw',
        threshold: 140,
        invert: true,
        sides: 'both',
      }),
      caps('twain32', feeder),
      feeder,
      null
    );
    expect(request.color).toBe('gray');
    expect(request.duplex).toBe(false); // one-sided feeder: Scan reverse sides
    expect(plan.threshold).toBe(140);
    expect(plan.invert).toBe(true);
    // The feeder straightens pages itself, and skips blank ones
    expect(request.autoDeskew).toBe(true);
    expect(plan.deskew).toBe(false);
    expect(request.doubleFeedStop).toBe(true);
  });

  it('Autodetect scans in color and decides per page', () => {
    const { request, plan } = buildRequest(
      settings(),
      caps('wia', flatbed),
      flatbed,
      null
    );
    expect(request.color).toBe('color');
    expect(plan.color).toBe('auto');
  });

  it('a box from the preview: asked for from the glass corner, cut out here', () => {
    const box = { x: 1, y: 1.2, width: 6.3, height: 8 };
    const { request, plan } = buildRequest(
      settings({ paper: 'preview' }),
      null,
      flatbed,
      box
    );
    // (a driver that ignores where an area starts, or the area, still
    // sends the corner of the glass: the box is cut from there)
    expect(request.area).toEqual({ x: 0, y: 0, width: 7.3, height: 9.2 });
    expect(plan.crop).toEqual(box);
    // Kept on the glass
    const off = buildRequest(settings({ paper: 'preview' }), null, flatbed, {
      x: 5,
      y: 9,
      width: 6,
      height: 6,
    });
    expect(off.request.area).toEqual({ x: 0, y: 0, width: 8.5, height: 11.69 });
    expect(off.plan.crop).toEqual({ x: 5, y: 9, width: 3.5, height: 2.69 });
    expect(
      buildRequest(settings({ paper: 'auto' }), null, flatbed, null).request
        .paper
    ).toBe('auto');
    // A scanner that can't: the whole area, cropped afterwards
    const r = buildRequest(settings({ paper: 'auto' }), null, feeder, null);
    expect(r.request.paper).toEqual({ width: 8.5, height: 14 });
    expect(r.plan.autoCrop).toBe(true);
  });

  it('a paper size on a flatbed is cut from the glass corner (whatever the driver sends)', () => {
    const letter = buildRequest(
      settings({ paper: 'letter' }),
      null,
      flatbed,
      null
    );
    expect(letter.request.paper).toEqual({ width: 8.5, height: 11 });
    expect(letter.plan.crop).toEqual({ x: 0, y: 0, width: 8.5, height: 11 });
    // A feeder's pages aren't cut (where the paper lies is the feeder's say)
    expect(
      buildRequest(
        settings({ source: 'feeder', paper: 'letter' }),
        null,
        feeder,
        null
      ).plan.crop
    ).toBeNull();
    // The whole glass isn't cut either
    expect(
      buildRequest(settings({ paper: 'max' }), null, flatbed, null).plan.crop
    ).toBeNull();
  });

  it('landscape and custom sizes; never bigger than the glass', () => {
    // A5 lies across the glass
    const a5 = buildRequest(
      settings({ paper: 'a5', orientation: 'landscape' }),
      null,
      flatbed,
      null
    );
    expect(a5.request.paper).toEqual({ width: 8.27, height: 5.83 });
    expect(a5.plan.rotate).toBe(0);
    // Letter doesn't fit across: it's scanned upright and the page turned
    const letter = buildRequest(
      settings({ paper: 'letter', orientation: 'landscape', rotate: 90 }),
      null,
      flatbed,
      null
    );
    expect(letter.request.paper).toEqual({ width: 8.5, height: 11 });
    expect(letter.plan.rotate).toBe(0); // 90 + 270
    expect(
      buildRequest(
        settings({ paper: 'custom', customWidth: 20, customHeight: 4 }),
        null,
        flatbed,
        null
      ).request.paper
    ).toEqual({ width: 8.5, height: 4 });
  });

  it('the box shown on the glass for each paper choice', () => {
    expect(glassBox(settings({ paper: 'letter' }), flatbed, null)).toEqual({
      x: 0,
      y: 0,
      width: 8.5,
      height: 11,
    });
    expect(
      glassBox(
        settings({ paper: 'a5', orientation: 'landscape' }),
        flatbed,
        null
      )
    ).toEqual({
      x: 0,
      y: 0,
      width: 8.27,
      height: 5.83,
    });
    expect(glassBox(settings({ paper: 'max' }), flatbed, null)).toEqual({
      x: 0,
      y: 0,
      width: 8.5,
      height: 11.69,
    });
    expect(glassBox(settings({ paper: 'auto' }), flatbed, null)).toBeNull();
    const box = { x: 1, y: 2, width: 3, height: 4 };
    expect(glassBox(settings({ paper: 'preview' }), flatbed, box)).toEqual(box);
  });

  it('the preview is the whole glass, in color, with nothing adjusted', () => {
    const r = previewRequest(
      settings({
        color: 'bw',
        brightness: 80,
        contrast: -40,
        invert: true,
        paper: 'a5',
      }),
      caps('twain', flatbed),
      flatbed
    );
    expect(r).toMatchObject({
      source: 'flatbed',
      color: 'color',
      dpi: 75,
      paper: { width: 8.5, height: 11.69 },
    });
    expect(
      r.brightness ?? r.contrast ?? r.threshold ?? r.invert ?? r.area
    ).toBeUndefined();
  });

  it("a network scanner's own sharpening: shown, and sent in its units", () => {
    const net = { ...flatbed, sharpen: range(0, 10, 1, 5) };
    expect(visibility(null, flatbed, settings(), []).sharpness).toBe(false);
    expect(visibility(null, net, settings(), []).sharpness).toBe(true);
    expect(
      buildRequest(settings({ sharpness: 100 }), caps('escl', net), net, null)
        .request.sharpen
    ).toBe(10);
    expect(
      buildRequest(settings(), caps('escl', net), net, null).request.sharpen
    ).toBeUndefined();
  });

  it('network scanners get their timeout; blank pages are looked for', () => {
    const { request, plan } = buildRequest(
      settings({
        networkTimeout: 120,
        removeBlank: true,
        blankSensitivity: 30,
      }),
      caps('escl', flatbed),
      flatbed,
      null
    );
    expect(request.timeout).toBe(120);
    expect(plan.blankSensitivity).toBe(30);
    expect(request.transfer).toBeUndefined();
  });
});

describe('presets and what is remembered', () => {
  it("Acrobat's presets, My settings first", () => {
    expect(BUILTIN_PRESETS.map((p) => p.label)).toEqual([
      'My settings',
      'Autodetect colour mode',
      'Black and white document',
      'Greyscale document',
      'Colour document',
      'Colour photograph',
    ]);
  });

  it('a preset, its saved changes, this scanner and the output choices', () => {
    const bw = BUILTIN_PRESETS.find((p) => p.id === 'bw')!;
    const s = startingSettings('en-GB', bw, {
      preset: { dpi: 400, despeckle: false, driver: 'wia' },
      scanner: { driver: 'escl', paper: 'legal', dpi: 75 },
      output: { output: 'multiple', perFile: 2, color: 'color' },
    });
    expect(s.color).toBe('bw');
    expect(s.dpi).toBe(400); // the preset's own change
    expect(s.despeckle).toBe(false);
    expect(s.driver).toBe('escl'); // per scanner, not per preset
    expect(s.paper).toBe('legal');
    expect(s.output).toBe('multiple');
    expect(s.perFile).toBe(2);
  });

  it('anything odd read back is dropped', () => {
    expect(
      cleanSettings({
        color: 'sepia',
        dpi: 300.5,
        rotate: 45,
        paper: 'preview',
        prefix: 'x'.repeat(500),
        ocrLanguage: 'eng+deu',
        background: 'high',
        quality: 2,
      })
    ).toEqual({ ocrLanguage: 'eng+deu', background: 'high' });
    expect(cleanSettings(null)).toEqual({});
  });

  it('a summary line like Acrobat’s', () => {
    expect(
      settingsSummary(
        settings({ color: 'gray', source: 'feeder', sides: 'both' })
      )
    ).toBe('Greyscale, Letter, 300 dpi, Both sides');
    expect(settingsSummary(settings({ paper: 'preview' }))).toBe(
      'Autodetect, From preview, 300 dpi'
    );
  });

  it('after a pass the last choice is offered first, not always "complete"', () => {
    expect(defaultAfterPass(undefined, true)).toBe('more');
    expect(defaultAfterPass('done', true)).toBe('done');
    expect(defaultAfterPass('reverse', true)).toBe('reverse');
    expect(defaultAfterPass('reverse', false)).toBe('more');
  });
});

describe('after the scan', () => {
  it('Scan reverse sides weaves the backs (last page first) in after their fronts', () => {
    expect(interleave([1, 3, 5], [6, 4, 2])).toEqual([1, 2, 3, 4, 5, 6]);
    expect(interleave([1, 3, 5], [4, 2])).toEqual([1, 2, 3, 4, 5]);
    expect(interleave([], [2])).toEqual([2]);
  });

  it('Reorder (#58): interleave and deinterleave as NAPS2 does', () => {
    // First half: the first ceil(n/2) pages
    expect(reorderPages([1, 2, 3, 4, 5, 6], 'interleave')).toEqual([
      1, 4, 2, 5, 3, 6,
    ]);
    expect(reorderPages([1, 2, 3, 4, 5], 'interleave')).toEqual([
      1, 4, 2, 5, 3,
    ]);
    expect(reorderPages([1, 2, 3, 4, 5, 6], 'alternateInterleave')).toEqual([
      1, 6, 2, 5, 3, 4,
    ]);
    expect(reorderPages([1, 2, 3, 4, 5], 'alternateInterleave')).toEqual([
      1, 5, 2, 4, 3,
    ]);
    expect(reorderPages([1, 2, 3, 4, 5, 6], 'deinterleave')).toEqual([
      1, 3, 5, 2, 4, 6,
    ]);
    expect(reorderPages([1, 2, 3, 4, 5], 'alternateDeinterleave')).toEqual([
      1, 3, 5, 4, 2,
    ]);
    expect(reorderPages([1, 2, 3], 'reverse')).toEqual([3, 2, 1]);
    expect(reorderPages([1, 2], 'alternateInterleave')).toEqual([1, 2]);
    expect(reorderPages([7], 'interleave')).toEqual([7]);
    expect(reorderPages([], 'deinterleave')).toEqual([]);
  });

  it('Alternate interleave does what Scan reverse sides does', () => {
    // Fronts 1F 2F 3F, then the stack turned over: 3B 2B 1B
    const scanned = ['1F', '2F', '3F', '3B', '2B', '1B'];
    expect(reorderPages(scanned, 'alternateInterleave')).toEqual(
      interleave(['1F', '2F', '3F'], ['3B', '2B', '1B'])
    );
    expect(reorderPages(scanned, 'alternateInterleave')).toEqual([
      '1F',
      '1B',
      '2F',
      '2B',
      '3F',
      '3B',
    ]);
  });

  it('each deinterleave undoes its interleave, and back again (odd and even counts)', () => {
    for (let n = 0; n <= 9; n++) {
      const x = Array.from({ length: n }, (_, k) => k + 1);
      for (const [weave, unweave] of [
        ['interleave', 'deinterleave'],
        ['alternateInterleave', 'alternateDeinterleave'],
      ] as const) {
        expect(reorderPages(reorderPages(x, weave), unweave)).toEqual(x);
        expect(reorderPages(reorderPages(x, unweave), weave)).toEqual(x);
      }
      expect(reorderPages(reorderPages(x, 'reverse'), 'reverse')).toEqual(x);
    }
  });

  it('Reorder keeps the pages themselves (their flags go with them)', () => {
    const pages = [
      { id: 1, rotation: 90 },
      { id: 2, blank: true },
      { id: 3, unreadable: true },
    ];
    const out = reorderPages(pages, 'interleave');
    expect(out.map((p) => p.id)).toEqual([1, 3, 2]);
    expect(out[0]).toBe(pages[0]);
    expect(out[1]).toBe(pages[2]);
  });

  it('Scan reverse sides: only while the last pass is together, in its order', () => {
    expect(passTogether([3, 4, 5], [1, 2, 3, 4, 5])).toBe(true);
    expect(passTogether([3, 4, 5], [3, 4, 5, 1, 2])).toBe(true);
    // Split up by Alternate interleave
    expect(passTogether([4, 5, 6], [1, 6, 2, 5, 3, 4])).toBe(false);
    // Reversed
    expect(passTogether([1, 2], [2, 1])).toBe(false);
    // Undone: together again
    const pages = [1, 2, 3, 6, 5, 4];
    const woven = reorderPages(pages, 'alternateInterleave');
    expect(passTogether([6, 5, 4], woven)).toBe(false);
    expect(
      passTogether([6, 5, 4], reorderPages(woven, 'alternateDeinterleave'))
    ).toBe(true);
    expect(passTogether([], [1])).toBe(false);
    expect(passTogether([9], [1])).toBe(false);
  });

  it('Save multiple files: pages per file, the last one short', () => {
    expect(splitIntoFiles(5, 2)).toEqual([[0, 1], [2, 3], [4]]);
    expect(splitIntoFiles(3, 1)).toEqual([[0], [1], [2]]);
    expect(splitIntoFiles(2, 0)).toEqual([[0], [1]]);
    expect(fileNames('Invoice', 3)).toEqual([
      'Invoice 1.pdf',
      'Invoice 2.pdf',
      'Invoice 3.pdf',
    ]);
    expect(fileNames(' ', 12)[0]).toBe('Scan 01.pdf');
  });

  it('Insert pages: before or after the first, last or nth page', () => {
    expect(
      insertAfter({ position: 'before', page: 'first', number: 1 }, 10)
    ).toBe(-1);
    expect(
      insertAfter({ position: 'after', page: 'first', number: 1 }, 10)
    ).toBe(0);
    expect(
      insertAfter({ position: 'after', page: 'last', number: 1 }, 10)
    ).toBe(9);
    expect(
      insertAfter({ position: 'before', page: 'last', number: 1 }, 10)
    ).toBe(8);
    expect(
      insertAfter({ position: 'after', page: 'number', number: 4 }, 10)
    ).toBe(3);
    expect(
      insertAfter({ position: 'before', page: 'number', number: 4 }, 10)
    ).toBe(2);
    expect(
      insertAfter({ position: 'after', page: 'number', number: 40 }, 10)
    ).toBe(9);
  });

  it('a new scan is named by when it was made', () => {
    expect(scanName(new Date(2026, 10, 6, 18, 5))).toBe(
      'Scan 2026-11-06 18.05.pdf'
    );
  });

  it('Letter where it is used, A4 elsewhere', () => {
    expect(defaultPaper('en-US')).toBe('letter');
    expect(defaultPaper('fr-CA')).toBe('letter');
    expect(defaultPaper('en-GB')).toBe('a4');
    expect(defaultSettings('de-DE').units).toBe('mm');
  });
});

describe('pages', () => {
  it('the plan becomes scan-image’s settings (flipped backs too)', () => {
    const { plan } = buildRequest(
      settings({
        color: 'bw',
        threshold: 150,
        removeBlank: true,
        blankSensitivity: 70,
        background: 'high',
        sharpen: 'low',
        rotate: 90,
      }),
      caps('wia', flatbed),
      flatbed,
      null
    );
    expect(imageSettings(plan, true)).toEqual({
      crop: { x: 0, y: 0, width: 8.5, height: 11 },
      colorMode: 'bw',
      threshold: 150,
      brightness: 0,
      contrast: 0,
      invert: false,
      deskew: true,
      autoCrop: false,
      backgroundRemoval: 'high',
      descreen: false,
      textSharpening: 'low',
      despeckle: false,
      edgeShadowRemoval: false,
      removeBlank: { enabled: true, sensitivity: 70 },
      autoRotate: false,
      rotate: 90,
      flip: true,
    });
  });

  it('the PDF has a page per scan at its real size, and PDF pages as they were', async () => {
    const other = await PDFDocument.create();
    other.addPage([300, 400]);
    other.addPage([500, 200]);
    const otherBytes = await other.save();
    const pdf = await buildPdf([
      {
        kind: 'image',
        page: { bytes: PNG, kind: 'png', width: 2, height: 1, dpi: 72 },
        rotation: 0,
      },
      // 850 × 1100 px at 100 dpi is a Letter page; turned in review
      {
        kind: 'image',
        page: { bytes: PNG, kind: 'png', width: 850, height: 1100, dpi: 100 },
        rotation: 90,
      },
      { kind: 'pdf', bytes: otherBytes, index: 1, rotation: 180 },
    ]);
    const doc = await PDFDocument.load(pdf, { updateMetadata: false });
    expect(doc.getPageCount()).toBe(3);
    expect(doc.getPage(0).getSize()).toEqual({ width: 2, height: 1 });
    const letter = doc.getPage(1).getSize();
    expect(letter.width).toBeCloseTo(612);
    expect(letter.height).toBeCloseTo(792);
    expect(doc.getPage(1).getRotation().angle).toBe(90);
    expect(doc.getPage(2).getSize()).toEqual({ width: 500, height: 200 });
    expect(doc.getPage(2).getRotation().angle).toBe(180);
    expect(doc.getProducer()).toBe('Paperwing');
  });
});

describe('messages', () => {
  it('say what happened and what to do', () => {
    expect(scanErrorMessage('feeder-empty', undefined, false)).toMatch(
      /feeder is empty/
    );
    expect(scanErrorMessage('double-feed', undefined, false)).toMatch(
      /Two sheets/
    );
    expect(scanErrorMessage('blocked', undefined, false)).toMatch(
      /IT department/
    );
    expect(scanErrorMessage('blocked', undefined, true)).toMatch(
      /Local Network/
    );
    expect(scanErrorMessage('failed', 'Device error', false)).toBe(
      "The scan didn't work: Device error"
    );
  });

  it("an empty feeder doesn't name a button (it may be Scan reverse sides)", () => {
    const m = scanErrorMessage('feeder-empty', undefined, false);
    expect(m).toBe(
      'The document feeder is empty. Put the pages in, then try again.'
    );
    expect(m).not.toMatch(/select/);
  });

  it('pages that could not be read, by number', () => {
    expect(pageList([2])).toBe('Page 2');
    expect(pageList([2, 5])).toBe('Pages 2 and 5');
    expect(pageList([2, 3, 5])).toBe('Pages 2, 3 and 5');
  });
});
