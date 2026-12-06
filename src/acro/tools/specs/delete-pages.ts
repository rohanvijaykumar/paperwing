import { defineTool } from '../spec';

/** How many pages a range names ("2, 4-6"; open ranges, "9-" or "9-end",
 *  run to the document's last page); null when it isn't a range (the
 *  button then says just "Delete pages") */
function countPages(range: string, total: number): number | null {
  const pages = new Set<number>();
  for (const part of range.split(',').map((s) => s.trim())) {
    if (!part) continue;
    const m = /^(\d+)(?:\s*(-)\s*(\d+|end)?)?$/i.exec(part);
    if (!m) return null;
    const a = Number(m[1]);
    const b = !m[2] ? a : !m[3] || /end/i.test(m[3]) ? total : Number(m[3]);
    if (!a || b < a || (total > 0 && b > total)) return null;
    for (let i = a; i <= b; i++) pages.add(i);
  }
  return pages.size || null;
}

/** Delete pages (src/pages/delete-pages.html, logic/delete-pages-page.ts).
 *  Marking pages on the thumbnails is Paperwing's Page thumbnails panel,
 *  linked to the Pages field, built separately (spec-notes-A.md). */
export default defineTool({
  id: 'delete-pages',
  groups: [
    {
      fields: [
        {
          kind: 'pages',
          key: 'pages',
          label: 'Pages to delete',
          hint: 'Or mark them in the page thumbnails.',
          default: '',
          required: true,
          bento: '#pages-to-delete',
        },
      ],
    },
  ],
  action: {
    label: (v, ctx) => {
      const n = countPages(String(v.pages ?? ''), ctx.pageCount);
      return n === 1
        ? 'Delete 1 page'
        : n
          ? `Delete ${n} pages`
          : 'Delete pages';
    },
    busy: 'Deleting…',
    bento: '#process-btn',
  },
  result: 'apply',
  done: 'Deleted pages',
  ignore: {
    '#file-input': 'the open document, given by the shell',
    '#alert-ok': "the page's alert, answered by the engine",
  },
});
