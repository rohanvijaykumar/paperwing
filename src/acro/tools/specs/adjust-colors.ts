import { defineTool } from '../spec';
import type { AdjustColorsSettings } from '../../../js/types/adjust-colors-type';
import { applyColorAdjustments } from '../../../js/utils/image-effects';
import { PREVIEW_CSS, floatOr, intOr } from '../preview-draw';
import { drawPixels } from '../preview-pixels';

/** adjust-colors-page.ts getSettings, from the panel's values */
function settingsOf(v: Record<string, unknown>): AdjustColorsSettings {
  // (parseInt / parseFloat of the sliders, as the page reads them)
  const int = (x: unknown) => intOr(x, 0);
  return {
    brightness: int(v.brightness),
    contrast: int(v.contrast),
    saturation: int(v.saturation),
    hueShift: int(v.hue),
    temperature: int(v.temperature),
    tint: int(v.tint),
    gamma: floatOr(v.gamma, 1),
    sepia: int(v.sepia),
  };
}

/** Adjust colours (src/pages/adjust-colors.html,
 *  logic/adjust-colors-page.ts). The live preview runs BentoPDF's own pixel
 *  code on the viewer's image of each page shown (preview-pixels.ts). */
export default defineTool({
  id: 'adjust-colors',
  groups: [
    {
      title: 'Colour',
      fields: [
        {
          kind: 'range',
          key: 'brightness',
          label: 'Brightness',
          default: 0,
          min: -100,
          max: 100,
          step: 1,
          bento: '#setting-brightness',
        },
        {
          kind: 'range',
          key: 'contrast',
          label: 'Contrast',
          default: 0,
          min: -100,
          max: 100,
          step: 1,
          bento: '#setting-contrast',
        },
        {
          kind: 'range',
          key: 'saturation',
          label: 'Saturation',
          default: 0,
          min: -100,
          max: 100,
          step: 1,
          bento: '#setting-saturation',
        },
        {
          kind: 'range',
          key: 'hue',
          label: 'Hue',
          default: 0,
          min: 0,
          max: 360,
          step: 1,
          unit: '°',
          bento: '#setting-hue-shift',
        },
        {
          kind: 'range',
          key: 'temperature',
          label: 'Temperature',
          default: 0,
          min: -50,
          max: 50,
          step: 1,
          bento: '#setting-temperature',
        },
        {
          kind: 'range',
          key: 'tint',
          label: 'Tint',
          default: 0,
          min: -50,
          max: 50,
          step: 1,
          bento: '#setting-tint',
        },
        {
          kind: 'range',
          key: 'gamma',
          label: 'Gamma',
          default: 1,
          min: 0.2,
          max: 5,
          step: 0.1,
          bento: '#setting-gamma',
        },
        {
          kind: 'range',
          key: 'sepia',
          label: 'Sepia',
          default: 0,
          min: 0,
          max: 100,
          step: 1,
          bento: '#setting-sepia',
        },
        {
          kind: 'note',
          key: 'raster',
          label:
            "Pages become images: text can't be selected or searched afterwards.",
          default: '',
        },
      ],
    },
  ],
  action: {
    label: 'Adjust colours',
    busy: 'Adjusting colours…',
    bento: '#process-btn',
  },
  // The pages shown, through BentoPDF's own applyColorAdjustments
  // (image-effects.ts:216) on the viewer's image of each page
  // (preview-pixels.ts). CSS filters would be close at best: see
  // preview-notes.md.
  preview: {
    draw: (page, v) => {
      const settings = settingsOf(v);
      // (nothing changes the pixels: no need to draw anything)
      if (
        Object.entries(settings).every(([k, x]) =>
          k === 'gamma' ? x === 1 : x === 0
        )
      )
        return;
      drawPixels(page, (source, out) =>
        applyColorAdjustments(source, out, settings)
      );
    },
    css: PREVIEW_CSS,
  },
  result: 'apply',
  done: 'Adjusted colours',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
    '#reset-settings-btn':
      "Reset: the panel's own Reset to defaults, which restores the same values",
  },
});
