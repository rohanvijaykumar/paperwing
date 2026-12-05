import { defineTool } from '../spec';

/** "1-3, 5" -> [1, 2, 3, 5] (1-based; parts that aren't a page or a range
 *  are skipped) */
function pagesOf(text: string): number[] {
  const out: number[] = [];
  for (const part of text.split(',')) {
    const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(part);
    if (!m) continue;
    const a = Number(m[1]);
    const b = m[2] === undefined ? a : Number(m[2]);
    for (let n = Math.min(a, b); n <= Math.max(a, b); n++)
      if (n >= 1 && !out.includes(n)) out.push(n);
  }
  return out;
}

/** Rotate by custom degrees (src/pages/rotate-custom.html,
 *  logic/rotate-custom-page.ts). BentoPDF gives every page its own angle
 *  (per-page inputs, #page-angle-<i>) or one angle to all ("Apply to
 *  All"). Here: one angle for the pages chosen, or for every page when
 *  Pages is blank; run again for other pages. */
export default defineTool({
  id: 'rotate-custom',
  groups: [
    {
      fields: [
        {
          kind: 'pages',
          key: 'pages',
          label: 'Pages',
          default: '',
          // Each chosen page's own angle input (0-based ids). They exist
          // only once that page's thumbnail has rendered, so the run first
          // shows the hidden page those thumbnails (`reveal`).
          bento: (v, all) =>
            Object.fromEntries(
              pagesOf(String(v ?? '')).map((n): [string, unknown] => [
                `#page-angle-${n - 1}`,
                all.angle,
              ])
            ),
        },
        {
          kind: 'number',
          key: 'angle',
          label: 'Angle',
          hint: 'Positive angles turn clockwise.',
          default: 0,
          min: -360,
          max: 360,
          step: 0.1,
          unit: '°',
          // Blank Pages: the angle, then Apply to All (every page)
          bento: (v, all) =>
            pagesOf(String(all.pages ?? '')).length
              ? { '#batch-custom-angle': v }
              : { '#batch-custom-angle': v, '#batch-apply': true },
        },
      ],
    },
  ],
  action: {
    label: 'Rotate',
    busy: 'Rotating…',
    bento: '#process-btn',
  },
  // The page draws thumbnails (and their angle inputs) as they scroll into
  // view, past the first 16: the chosen pages' placeholders are shown to it
  reveal: (v) =>
    pagesOf(String(v.pages ?? '')).map(
      (n) => `#page-thumbnails [data-page-number="${n}"]`
    ),
  result: 'apply',
  done: 'Rotated the pages',
  ignore: {
    '#page-angle-*':
      "each page's own angle: set for the pages chosen, with the Angle field",
    '#file-input': 'the open document, given by the shell',
    '#batch-decrement': "Angle's own − button",
    '#batch-increment': "Angle's own + button",
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
