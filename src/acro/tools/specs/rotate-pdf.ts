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

/** How a turn is pressed: which of the page's two buttons (Left, Right),
 *  and how many times */
const PRESSES: Record<string, { side: 'left' | 'right'; times: number }> = {
  left: { side: 'left', times: 1 },
  right: { side: 'right', times: 1 },
  half: { side: 'right', times: 2 },
};

/** Rotate PDF (src/pages/rotate-pdf.html, logic/rotate-pdf-page.ts):
 *  BentoPDF's Left / Right turn every page by 90° (one press each), and
 *  each page's thumbnail has its own Left / Right (no ids: the first and
 *  second button under the thumbnail). Here: the pages chosen (their own
 *  buttons) or, with Pages blank, every page (Left / Right for all); 180°
 *  is two presses. */
export default defineTool({
  id: 'rotate-pdf',
  groups: [
    {
      fields: [
        {
          kind: 'pages',
          key: 'pages',
          label: 'Pages',
          hint: 'Leave blank to turn every page.',
          default: '',
          bento: (v, all) => {
            const p = PRESSES[String(all.direction)] ?? PRESSES.right;
            const nth = p.side === 'left' ? 1 : 2;
            return Object.fromEntries(
              pagesOf(String(v ?? '')).map((n): [string, unknown] => [
                `@#page-thumbnails [data-page-number="${n}"] button:nth-of-type(${nth})`,
                p.times,
              ])
            );
          },
        },
        {
          kind: 'segmented',
          key: 'direction',
          label: 'Turn',
          default: 'right',
          options: [
            { value: 'left', label: '90° left' },
            { value: 'right', label: '90° right' },
            { value: 'half', label: '180°' },
          ],
          // Pages blank: the page's Left / Right for all, pressed as needed
          bento: (v, all) => {
            if (pagesOf(String(all.pages ?? '')).length) return {};
            const p = PRESSES[String(v)] ?? PRESSES.right;
            return { ['#rotate-all-' + p.side]: p.times };
          },
        },
      ],
    },
  ],
  action: {
    label: 'Rotate',
    busy: 'Rotating…',
    bento: '#process-btn',
  },
  // The page draws thumbnails as they scroll into view: the chosen pages'
  // placeholders are shown to it first
  reveal: (v) =>
    pagesOf(String(v.pages ?? '')).map(
      (n) => `#page-thumbnails [data-page-number="${n}"]`
    ),
  result: 'apply',
  done: 'Rotated the pages',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
