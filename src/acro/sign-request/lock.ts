/**
 * Locks the fields someone has filled in and signed, as they send the PDF
 * on: the form's own "read only", so that no app lets them be changed by
 * accident. Like the answers, it's added to the end of the file, and what
 * was there stays as it was. (It isn't what shows that nothing changed:
 * the check on what comes back is, returned.ts.)
 */
import {
  isName,
  Pdf,
  PdfRef,
  PdfText,
  written,
  type PdfDict,
  type PdfValue,
} from './pdf-objects';

export const READ_ONLY = 1;

/** The form's fields by their full name: each one's own object, and its
 *  flags (they may be a parent's) */
async function flagsOf(pdf: Pdf) {
  const root = await pdf.dict(pdf.trailer.get('Root'));
  const form = await pdf.dict(root?.get('AcroForm'));
  const out = new Map<string, { ref: PdfRef; flags: number }>();
  const seen = new Set<number>();
  const walk = async (v: PdfValue, path: string[], above: number) => {
    if (!(v instanceof PdfRef) || seen.has(v.num)) return;
    seen.add(v.num);
    const d = await pdf.dict(v);
    if (!d) return;
    const t = await pdf.follow(d.get('T'));
    const name = t instanceof PdfText ? [...path, t.text] : path;
    const ff = await pdf.follow(d.get('Ff'));
    const flags = typeof ff === 'number' ? ff : above;
    let named = false;
    for (const k of (await pdf.array(d.get('Kids'))) ?? [])
      if ((await pdf.dict(k))?.has('T')) {
        named = true;
        await walk(k, name, flags);
      }
    if (!named) out.set(name.join('.'), { ref: v, flags });
  };
  for (const f of (await pdf.array(form?.get('Fields'))) ?? [])
    await walk(f, [], 0);
  return out;
}

const bytesOf = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));

/** `file` with these fields read only (itself, when they are already) */
export async function lockFields(
  file: Uint8Array,
  names: string[]
): Promise<Uint8Array> {
  const pdf = await Pdf.open(file);
  // (its strings are encrypted by where they are: none is sent like that)
  if (pdf.trailer.has('Encrypt')) throw new Error('an encrypted file');
  const fields = await flagsOf(pdf);
  const objects: [PdfRef, PdfDict][] = [];
  for (const name of names) {
    const f = fields.get(name);
    if (!f) throw new Error(`no field ${name}`);
    if (f.flags & READ_ONLY) continue;
    const d = new Map((await pdf.dict(f.ref))!);
    d.set('Ff', f.flags | READ_ONLY);
    objects.push([f.ref, d]);
  }
  if (!objects.length) return file;

  let body = '\n';
  const rows: { num: number; gen: number; at: number }[] = [];
  for (const [ref, d] of objects.sort((a, b) => a[0].num - b[0].num)) {
    rows.push({ num: ref.num, gen: ref.gen, at: file.length + body.length });
    body += `${ref.num} ${ref.gen} obj\n${written(d)}\nendobj\n`;
  }
  const start = file.length + body.length;
  const size = pdf.trailer.get('Size') as number;
  const trailer: PdfDict = new Map<string, PdfValue>([['Prev', pdf.start]]);
  for (const key of ['Root', 'Info', 'ID'])
    if (pdf.trailer.has(key)) trailer.set(key, pdf.trailer.get(key)!);

  // (a table after a table, a stream after a stream: readers want one kind)
  if (isName(pdf.trailer.get('Type'), 'XRef')) {
    rows.push({ num: size, gen: 0, at: start });
    const data = rows
      .map(({ gen, at }) =>
        String.fromCharCode(
          1,
          (at >>> 24) & 255,
          (at >>> 16) & 255,
          (at >>> 8) & 255,
          at & 255,
          gen >> 8,
          gen & 255
        )
      )
      .join('');
    const dict: PdfDict = new Map<string, PdfValue>([
      ...trailer,
      ['Size', size + 1],
      ['W', [1, 4, 2]],
      ['Index', rows.flatMap((r) => [r.num, 1])],
      ['Length', data.length],
    ]);
    body += `${size} 0 obj\n${written(dict).replace('<<', '<< /Type /XRef')}\nstream\n${data}\nendstream\nendobj\n`;
  } else {
    trailer.set('Size', size);
    body += `xref\n${rows
      .map(
        ({ num, gen, at }) =>
          `${num} 1\n${String(at).padStart(10, '0')} ${String(gen).padStart(5, '0')} n\r\n`
      )
      .join('')}trailer\n${written(trailer)}\n`;
  }
  body += `startxref\n${start}\n%%EOF\n`;

  const out = new Uint8Array(file.length + body.length);
  out.set(file);
  out.set(bytesOf(body), file.length);

  // What was written has to read back as it was meant
  const now = await flagsOf(await Pdf.open(out));
  if (
    now.size !== fields.size ||
    names.some((n) => !(now.get(n)!.flags & READ_ONLY))
  )
    throw new Error('the fields weren’t locked');
  return out;
}
