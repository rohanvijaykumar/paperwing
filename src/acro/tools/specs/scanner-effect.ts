import { defineTool } from '../spec';
import type { ScanSettings } from '../../../js/types/scanner-effect-type';
import { applyScannerEffect } from '../../../js/utils/image-effects';
import { PREVIEW_CSS, floatOr, intOr } from '../preview-draw';
import { drawPixels } from '../preview-pixels';

/** scanner-effect-page.ts getSettings, from the panel's values */
function settingsOf(v: Record<string, unknown>): ScanSettings {
  return {
    grayscale: v.greyscale === true,
    border: v.border === true,
    rotate: floatOr(v.tilt, 0),
    rotateVariance: floatOr(v.tiltVariance, 0),
    brightness: intOr(v.brightness, 0),
    contrast: intOr(v.contrast, 0),
    blur: floatOr(v.blur, 0),
    // (parseInt of the slider: 0 stays 0)
    noise: parseInt(String(v.noise ?? '10'), 10) || 0,
    yellowish: intOr(v.yellowish, 0),
    resolution: intOr(v.resolution, 150),
  };
}

/** Scanner effect (src/pages/scanner-effect.html,
 *  logic/scanner-effect-page.ts, utils/image-effects.ts): every page is
 *  redrawn as an image with the effect. The live preview runs BentoPDF's own
 *  applyScannerEffect on the viewer's image of the page shown
 *  (preview-pixels.ts). */
export default defineTool({
  id: 'scanner-effect',
  groups: [
    {
      title: 'Scan settings',
      fields: [
        {
          kind: 'checkbox',
          key: 'greyscale',
          label: 'Greyscale',
          default: false,
          bento: '#setting-grayscale',
        },
        {
          kind: 'checkbox',
          key: 'border',
          label: 'Border',
          default: false,
          bento: '#setting-border',
        },
        {
          kind: 'range',
          key: 'tilt',
          label: 'Tilt',
          default: 0,
          min: -5,
          max: 5,
          step: 0.1,
          unit: '°',
          bento: '#setting-rotate',
        },
        {
          kind: 'range',
          key: 'tiltVariance',
          label: 'Random tilt per page',
          default: 0,
          min: 0,
          max: 3,
          step: 0.1,
          unit: '°',
          bento: '#setting-rotate-variance',
        },
        {
          kind: 'range',
          key: 'brightness',
          label: 'Brightness',
          default: 0,
          min: -50,
          max: 50,
          step: 1,
          bento: '#setting-brightness',
        },
        {
          kind: 'range',
          key: 'contrast',
          label: 'Contrast',
          default: 0,
          min: -50,
          max: 50,
          step: 1,
          bento: '#setting-contrast',
        },
        {
          kind: 'range',
          key: 'blur',
          label: 'Blur',
          default: 0,
          min: 0,
          max: 3,
          step: 0.1,
          unit: 'px',
          bento: '#setting-blur',
        },
        {
          kind: 'range',
          key: 'noise',
          label: 'Noise',
          default: 10,
          min: 0,
          max: 50,
          step: 1,
          bento: '#setting-noise',
        },
        {
          kind: 'range',
          key: 'yellowish',
          label: 'Yellow tint',
          default: 0,
          min: 0,
          max: 50,
          step: 1,
          bento: '#setting-yellowish',
        },
      ],
    },
    {
      more: true,
      fields: [
        {
          kind: 'range',
          key: 'resolution',
          label: 'Resolution',
          default: 150,
          min: 72,
          max: 300,
          step: 1,
          unit: ' DPI',
          bento: '#setting-resolution',
        },
      ],
    },
    {
      fields: [
        {
          kind: 'note',
          key: 'images',
          label:
            "Pages become images: text can't be selected or searched afterwards.",
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Apply scanner effect',
    busy: 'Applying…',
    bento: '#process-btn',
  },
  // The page shown, through BentoPDF's own applyScannerEffect
  // (image-effects.ts:78) on the viewer's image of it, at the strength the
  // output gets (preview-pixels.ts; preview-notes.md)
  preview: {
    pages: (_v, index, ctx) => index === ctx.currentPage - 1,
    draw: (page, v) => {
      const settings = settingsOf(v);
      const dpiScale = settings.resolution / 72;
      drawPixels(page, (source, out, pxPerPt) =>
        // The engine renders at Resolution and scales blur and noise by
        // dpiScale: blur is in points then, and noise's strength grows with
        // the resolution. Here blur is scaled to the image's pixels, and
        // noise to the strength the output gets. Like BentoPDF's own
        // preview, the tilt is the fixed one (the random part differs on
        // every run).
        applyScannerEffect(
          source,
          out,
          { ...settings, noise: (settings.noise * dpiScale) / pxPerPt },
          settings.rotate,
          pxPerPt
        )
      );
    },
    css: PREVIEW_CSS,
  },
  result: 'apply',
  done: 'Applied the scanner effect',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#reset-settings-btn': 'Reset: the panel resets its own fields',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
