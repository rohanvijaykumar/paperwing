/**
 * Request signature: the check on a PDF that comes back
 * (src/acro/sign-request/returned.ts), on files with an addition written by
 * hand. What the signing page really adds is checked in a browser, by
 * desktop/bench/check-request-return.mjs.
 */
import { beforeAll, describe, expect, it } from 'vitest';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { buildForm } from '../acro/tools/custom/form-creator-build';
import {
  newField,
  type FieldType,
  type PrepField,
} from '../acro/tools/custom/form-creator-model';
import { writeRequest } from '../acro/sign-request/request-pdf';
import type { Role, SignRequest } from '../acro/sign-request/request';
import {
  objectAt,
  OddPdf,
  Pdf,
  PdfName,
  PdfRef,
  PdfText,
  same,
  type PdfDict,
  type PdfValue,
} from '../acro/sign-request/pdf-objects';
import { lockFields } from '../acro/sign-request/lock';
import {
  checkReturned,
  type Filled,
  type Returned,
} from '../acro/sign-request/returned';
import { filledVerdict, looksVerdict } from '../acro/sign-request/return-check';
import { differing } from '../acro/sign-request/rewritten';

const bytesOf = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0));
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};

const FIELDS: [FieldType, string, Role | null, Partial<PrepField>][] = [
  ['signature', 'Signature', 'signature', { required: true }],
  ['text', 'Name', 'name', { required: true, tooltip: 'Full name' }],
  ['text', 'Title', 'title', {}],
  ['checkbox', 'Agree', 'other', { required: true }],
  ['text', 'Price', 'other', { defaultValue: '$100' }],
  ['text', 'Office', null, {}],
];

let sent: Uint8Array;
let request: SignRequest;
let pdf: Pdf;
let page: PdfRef;
const refs: Record<string, number> = {};
/** The place each field shows at: an object of its own */
const places: Record<string, number> = {};

beforeAll(async () => {
  const doc = await PDFDocument.create();
  const p = doc.addPage([612, 792]);
  p.drawText('The price is $48,000.', {
    x: 60,
    y: 700,
    font: await doc.embedFont(StandardFonts.Helvetica),
  });
  request = {
    id: 'abcd-1234',
    from: { name: 'Alex', email: 'alex@example.com' },
    signers: [{ name: 'Sam Lee', email: 'sam@example.com' }],
    fields: Object.fromEntries(
      FIELDS.filter(([, , role]) => role).map(([, name, role]) => [
        name,
        { role: role!, signer: 0 },
      ])
    ),
    sent: '2026-12-25T10:00:00.000Z',
  };
  const out = await buildForm(
    (await doc.save()).slice().buffer,
    FIELDS.map(([type, name, , over], i) => ({
      ...newField(name, type, i + 1, 0, 60, 200 + i * 60),
      name,
      ...over,
    })),
    [],
    { finish: (d) => writeRequest(d, request) }
  );
  sent = new Uint8Array(out);
  pdf = await Pdf.open(sent);
  [page] = await pdf.pages();
  const root = await pdf.dict(pdf.trailer.get('Root'));
  const form = await pdf.dict(root!.get('AcroForm'));
  for (const f of (await pdf.array(form!.get('Fields')))!) {
    const d = (await pdf.dict(f))!;
    const name = (d.get('T') as PdfText).text;
    refs[name] = (f as PdfRef).num;
    const kids = d.get('Kids') as PdfRef[] | undefined;
    places[name] = kids?.[0].num ?? refs[name];
  }
});

/** A value as it's written in a file */
function write(v: PdfValue): string {
  if (v === null) return 'null';
  if (v instanceof PdfName) return `/${v.name.replace(/ /g, '#20')}`;
  if (v instanceof PdfText)
    return `<${[...v.bytes].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('')}>`;
  if (v instanceof PdfRef) return `${v.num} ${v.gen} R`;
  if (Array.isArray(v)) return `[${v.map(write).join(' ')}]`;
  if (v instanceof Map)
    return `<< ${[...v].map(([k, x]) => `/${k} ${write(x)}`).join(' ')} >>`;
  return String(v);
}

/** `file` with these objects added at its end, as an app would */
function add(
  file: Uint8Array,
  objects: Record<number, string>,
  how: { prev?: number; trailer?: string; shift?: number; after?: string } = {}
): Uint8Array {
  let at = file.length + 1;
  let body = '\n';
  const rows: string[] = [];
  for (const [num, text] of Object.entries(objects)) {
    rows.push(
      `${num} 1\n${String(at + (how.shift ?? 0)).padStart(10, '0')} 00000 n\r\n`
    );
    const o = `${num} 0 obj\n${text}\nendobj\n`;
    body += o;
    at += o.length;
  }
  const last = String.fromCharCode(...file.subarray(-40));
  const prev = how.prev ?? Number(/startxref\s+(\d+)/.exec(last)![1]);
  const t = pdf.trailer;
  body += `xref\n${rows.join('')}trailer\n<< /Size 900 /Prev ${prev} /Root ${write(t.get('Root')!)} /Info ${write(t.get('Info')!)} ${how.trailer ?? ''}>>\nstartxref\n${at}\n%%EOF\n${how.after ?? ''}`;
  return join(file, bytesOf(body));
}

const stream = (dict: string, data: string) =>
  `<< ${dict} /Length ${data.length} >>\nstream\n${data}\nendstream`;
const drawing = (data = '0 0 m 10 10 l S') =>
  stream('/Type /XObject /Subtype /Form /BBox [0 0 100 20]', data);

/** A typed answer as PDF.js draws it */
const typed = (s: string) =>
  drawing(
    `/Tx BMC q 1 g 0 0 200 20 re f BT /Helv 12 Tf 0 g 1 0 0 1 2 5 Tm (${s}) Tj ET Q EMC`
  );

/** The objects of a field with these changed: its value in one, where and
 *  how it shows in the other */
async function field(name: string, over: Record<string, PdfValue | undefined>) {
  const out: Record<number, string> = {};
  const mine = (k: string) =>
    (['V', 'T', 'Ff'].includes(k) ? refs : places)[name];
  for (const num of new Set(Object.keys(over).map(mine))) {
    const d: PdfDict = new Map((await pdf.dict(new PdfRef(num, 0)))!);
    for (const [k, v] of Object.entries(over))
      if (mine(k) === num)
        if (v === undefined) d.delete(k);
        else d.set(k, v);
    out[num] = write(d);
  }
  return out;
}
const text = (s: string) => new PdfText(s);
const looks = (num: number): PdfValue => new Map([['N', new PdfRef(num, 0)]]);

/** The page with signatures added: each `num` an annotation in `box` */
async function signedPage(...nums: number[]) {
  const d = new Map((await pdf.dict(page))!);
  const annots = (await pdf.array(d.get('Annots')))!;
  d.set('Annots', [...annots, ...nums.map((n) => new PdfRef(n, 0))]);
  return write(d);
}
async function stamp(over = '', move = 0) {
  const d = (await pdf.dict(new PdfRef(places.Signature, 0)))!;
  const [a, b, c, e] = d.get('Rect') as number[];
  return `<< /Type /Annot /Subtype /Stamp /Rect [${a + 2 + move} ${b + 2} ${c - 2 + move} ${e - 2}] /F 4 /AP << /N 801 0 R >> ${over}>>`;
}

/** Everything filled in and signed, as the page does it */
const complete = async (): Promise<Record<number, string>> => ({
  ...(await field('Name', {
    V: text('Sam Lee'),
    AP: looks(803),
    M: text('D:20261225'),
  })),
  ...(await field('Agree', {
    V: new PdfName('Yes'),
    AS: new PdfName('Yes'),
  })),
  [page.num]: await signedPage(800),
  800: await stamp(),
  801: drawing(),
  803: typed('Sam Lee'),
});

const check = (file: Uint8Array) => checkReturned(sent, file, request);
const why = (r: Returned) => (r.kind === 'changed' ? r.why : r.kind);

describe('a PDF that comes back', () => {
  it('is as it should be with every marked field filled in', async () => {
    const r = await check(add(sent, await complete()));
    expect(r).toEqual({
      kind: 'filled',
      filled: {
        untouched: false,
        missing: [],
        waiting: [],
        replaced: [],
        redone: [],
        names: ['Sam Lee'],
      },
    });
  });

  it('says what isn’t filled in, by the name people see', async () => {
    const all = await complete();
    for (const n of [refs.Name, places.Name, 803, refs.Agree, places.Agree])
      delete all[n];
    const r = await check(add(sent, all));
    expect(r.kind === 'filled' && r.filled.missing).toEqual([
      'Full name',
      'Agree',
    ]);
    const nothing = await check(sent);
    expect(nothing.kind === 'filled' && nothing.filled).toMatchObject({
      untouched: true,
      missing: ['Signature', 'Full name', 'Agree'],
    });
  });

  it('filled in twice, one addition after the other', async () => {
    const all = await complete();
    const first: Record<number, string> = {};
    for (const n of [refs.Agree, places.Agree]) {
      first[n] = all[n];
      delete all[n];
    }
    const r = await check(add(add(sent, first), all));
    expect(r.kind === 'filled' && r.filled.missing).toEqual([]);
  });

  it('filled in, then put right: how it looked before stays, unused', async () => {
    const again = await field('Name', {
      V: text('Sam Leigh'),
      AP: looks(804),
      M: text('D:20261226'),
    });
    const first = add(sent, await complete());
    const r = await check(add(first, { ...again, 804: typed('Sam Leigh') }));
    expect(r.kind === 'filled' && r.filled).toMatchObject({
      missing: [],
      names: ['Sam Leigh'],
    });
    expect(
      why(
        await check(
          add(first, { ...again, 804: typed('Sam Leigh'), 805: '(x)' })
        )
      )
    ).toBe('something that isn’t used');
  });

  it('says when what the sender had filled in is something else now', async () => {
    const r = await check(
      add(sent, {
        ...(await complete()),
        ...(await field('Price', {
          V: text('$1'),
          AP: undefined,
        })),
      })
    );
    expect(r.kind === 'filled' && r.filled.replaced).toEqual(['Price']);
  });

  it('from two signers, one after the other', async () => {
    const two: SignRequest = {
      ...request,
      signers: [...request.signers, { name: 'Priya Shah', email: '' }],
      fields: { ...request.fields, Agree: { role: 'other', signer: 1 } },
    };
    const all = await complete();
    const second: Record<number, string> = {};
    for (const n of [refs.Agree, places.Agree]) {
      second[n] = all[n];
      delete all[n];
    }
    const first = add(sent, all);
    const states = async (file: Uint8Array) => {
      const r = await checkReturned(sent, file, two);
      return r.kind === 'filled' ? r.filled : why(r);
    };
    expect(await states(first)).toMatchObject({
      missing: ['Agree'],
      waiting: [1],
      names: ['Sam Lee', ''],
      redone: [],
    });
    expect(await states(add(first, second))).toMatchObject({
      missing: [],
      redone: [],
    });
    // The second changes what the first filled in
    const over = await field('Name', {
      V: text('Sam Leigh'),
      AP: undefined,
      M: text('D:20261226'),
    });
    expect(await states(add(first, { ...second, ...over }))).toMatchObject({
      missing: [],
      redone: ['Full name'],
    });
    // …or takes their signature away, or draws over it
    expect(
      await states(add(first, { ...second, 801: drawing('0 0 m S') }))
    ).toBe('something in the document');
    expect(
      await states(add(first, { ...second, [page.num]: await signedPage() }))
    ).not.toHaveProperty('missing', []);
  });

  it('says when a later signer signs over an earlier one', async () => {
    const two: SignRequest = {
      ...request,
      signers: [...request.signers, { name: 'Priya Shah', email: '' }],
    };
    const first = add(sent, await complete());
    const r = await checkReturned(
      sent,
      add(first, {
        [page.num]: await signedPage(800, 805),
        805: (await stamp()).replace('801', '806'),
        806: drawing('1 1 1 rg 0 0 100 20 re f'),
      }),
      two
    );
    expect(r).toMatchObject({
      kind: 'filled',
      filled: { redone: ['Signature'] },
    });
  });

  it('with an answer shown as its field shows it', async () => {
    const as = async (value: string, shown: string) =>
      why(
        await check(
          add(sent, {
            ...(await field('Price', { V: text(value), AP: looks(820) })),
            820: typed(shown),
          })
        )
      );
    expect(await as('1250.5', '$1,250.50')).toBe('filled');
    expect(await as('0.25', '25%')).toBe('filled');
    expect(await as('1250.5', '1.250,50 kr')).toBe('filled');
    expect(await as('caf\xe9 au lait', 'caf\xe9 au lait')).toBe('filled');
    for (const [value, shown] of [
      ['100', '$1,000'],
      ['100', '100 a month for life'],
      ['no', 'yes'],
      ['Sam', ''],
    ])
      expect(await as(value, shown)).toMatch(/shows something else/);
  });

  it('is rewritten when it doesn’t begin with what was sent', async () => {
    const other = sent.slice();
    other[40] ^= 1;
    expect(why(await check(other))).toBe('rewritten');
    expect(why(await check(sent.slice(0, -5)))).toBe('rewritten');
  });
});

describe('fields that are locked once they’re filled in', () => {
  const MINE = ['Signature', 'Name', 'Title', 'Agree'];
  const flags = async (file: Uint8Array) => {
    const doc = await PDFDocument.load(file, { updateMetadata: false });
    return Object.fromEntries(
      doc
        .getForm()
        .getFields()
        .map((f) => [f.getName(), f.isReadOnly()])
    );
  };

  it('are read only, the others aren’t, and it’s still as it should be', async () => {
    const filled = add(sent, await complete());
    const locked = await lockFields(filled, MINE);
    expect([...locked.subarray(0, filled.length)]).toEqual([...filled]);
    expect(await flags(locked)).toEqual({
      Signature: true,
      Name: true,
      Title: true,
      Agree: true,
      Price: false,
      Office: false,
    });
    expect(await check(locked)).toEqual(await check(filled));
    // (already locked: nothing to add)
    expect(await lockFields(locked, MINE)).toBe(locked);
  });

  it('in a file with a cross-reference table, and with a stream', async () => {
    const tables = new Uint8Array(
      await (
        await PDFDocument.load(sent, { updateMetadata: false })
      ).save({ useObjectStreams: false })
    );
    for (const file of [sent, tables]) {
      const locked = await lockFields(file, ['Name']);
      const end = Array.from(locked.subarray(file.length), (c) =>
        String.fromCharCode(c)
      ).join('');
      expect(end.includes('\nxref\n')).toBe(file === tables);
      expect((await flags(locked)).Name).toBe(true);
      const r = await checkReturned(file, locked, request);
      expect(r.kind === 'filled' && r.filled.untouched).toBe(true);
    }
  });

  it('but no other flag may change, nor a field that wasn’t marked', async () => {
    const flag = async (name: string, over: number) =>
      why(await check(add(sent, await field(name, { Ff: over }))));
    expect(await flag('Title', 1)).toBe('filled');
    for (const ff of [0x1000, 2, 1 << 13])
      expect(await flag('Title', ff)).toBe('/Ff of a field');
    // (required, and no longer)
    expect(await flag('Name', 1)).toBe('/Ff of a field');
    expect(await flag('Office', 1)).toBe('something else');
  });

  it('by each signer in turn', async () => {
    const two: SignRequest = {
      ...request,
      signers: [...request.signers, { name: 'Priya Shah', email: '' }],
      fields: { ...request.fields, Agree: { role: 'other', signer: 1 } },
    };
    const all = await complete();
    const second: Record<number, string> = {};
    for (const n of [refs.Agree, places.Agree]) {
      second[n] = all[n];
      delete all[n];
    }
    const first = await lockFields(add(sent, all), ['Signature', 'Name']);
    const both = await lockFields(add(first, second), ['Agree']);
    expect(await checkReturned(sent, both, two)).toMatchObject({
      kind: 'filled',
      filled: { missing: [], redone: [], replaced: [] },
    });
    // The second changes what the first filled in, and locked
    const over = await field('Name', {
      V: text('Sam Leigh'),
      AP: undefined,
      Ff: undefined,
    });
    const r = await checkReturned(
      sent,
      add(first, { ...second, ...over }),
      two
    );
    expect(r.kind === 'filled' ? r.filled.redone : why(r)).not.toEqual([]);
  });
});

describe('anything else that was added is a change', () => {
  /** A finished file: up to its table, and from there */
  const parts = async (): Promise<[string, string]> => {
    const all = Array.from(add(sent, await complete()), (c) =>
      String.fromCharCode(c)
    ).join('');
    const at = all.lastIndexOf('\nxref\n') + 1;
    return [all.slice(0, at), all.slice(at)];
  };
  const moved = (table: string, by: number) =>
    table.replace(/startxref\n(\d+)/, (_, n) => `startxref\n${Number(n) + by}`);
  const changes: [string, RegExp, () => Promise<Uint8Array>][] = [
    [
      'the page’s text',
      /^something else$|^something in the document$/,
      async () => {
        const d = (await pdf.dict(page))!;
        const c = d.get('Contents');
        const num = (Array.isArray(c) ? c[0] : c) as PdfRef;
        return add(sent, {
          ...(await complete()),
          [num.num]: stream('', 'BT (The price is $4.) Tj ET'),
        });
      },
    ],
    [
      'other contents for the page',
      /Contents of page 1/,
      async () => {
        const d = new Map((await pdf.dict(page))!);
        d.set('Contents', new PdfRef(810, 0));
        return add(sent, { [page.num]: write(d), 810: stream('', 'BT ET') });
      },
    ],
    [
      'something drawn over other text',
      /outside its field/,
      async () =>
        add(sent, { ...(await complete()), 800: await stamp('', 40) }),
    ],
    [
      'a white box as an annotation of another kind',
      /put on a page/,
      async () => {
        const all = await complete();
        all[800] = (await stamp()).replace('/Stamp', '/Square');
        return add(sent, all);
      },
    ],
    [
      'a link on a signature',
      /\/A on a signature/,
      async () =>
        add(sent, {
          ...(await complete()),
          800: await stamp('/A << /S /URI /URI (https://example.com) >>'),
        }),
    ],
    [
      'an annotation taken off the page',
      /on page 1/,
      async () => {
        const d = new Map((await pdf.dict(page))!);
        d.set('Annots', (await pdf.array(d.get('Annots')))!.slice(1));
        return add(sent, { [page.num]: write(d) });
      },
    ],
    [
      'a field that wasn’t marked',
      /something else/,
      async () => add(sent, { ...(await field('Office', { V: text('x') })) }),
    ],
    [
      'a field moved over something else',
      /\/Rect of a field/,
      async () =>
        add(sent, {
          ...(await field('Name', {
            V: text('Sam'),
            Rect: [60, 690, 300, 720],
          })),
        }),
    ],
    [
      'a script on a field',
      /\/AA of a field/,
      async () =>
        add(sent, {
          ...(await field('Name', {
            V: text('Sam'),
            AA: new Map([['K', new PdfRef(810, 0)]]),
          })),
          810: '<< /S /JavaScript /JS (app.alert\\(1\\)) >>',
        }),
    ],
    [
      'other looks for a checkbox',
      /its looks/,
      async () =>
        add(sent, {
          ...(await field('Agree', {
            V: new PdfName('Yes'),
            AP: looks(803),
          })),
          803: drawing(),
        }),
    ],
    [
      'a certificate’s signature',
      /another kind/,
      async () =>
        add(sent, {
          ...(await field('Signature', {
            V: new PdfRef(810, 0),
          })),
          810: '<< /Type /Sig /ByteRange [0 1 2 3] >>',
        }),
    ],
    [
      'the document’s own object',
      /something else/,
      async () => {
        const root = pdf.trailer.get('Root') as PdfRef;
        const d = new Map((await pdf.dict(root))!);
        d.set('OpenAction', new PdfRef(810, 0));
        return add(sent, {
          [root.num]: write(d),
          810: '<< /S /JavaScript /JS (x) >>',
        });
      },
    ],
    [
      'an object nothing uses',
      /isn’t used/,
      async () => add(sent, { ...(await complete()), 850: '<< /Hidden 1 >>' }),
    ],
    [
      'an object the table doesn’t list where it is',
      /says otherwise/,
      async () => add(sent, await complete(), { shift: 1 }),
    ],
    [
      'an object that isn’t listed',
      /twice|aren’t listed/,
      async () => {
        const all = add(sent, await complete());
        const s = Array.from(all, (c) => String.fromCharCode(c)).join('');
        const at = s.lastIndexOf('\nxref\n') + 1;
        const extra = `${page.num} 0 obj\n<< /Type /Page >>\nendobj\n`;
        return bytesOf(
          s.slice(0, at) +
            extra +
            s
              .slice(at)
              .replace(
                /startxref\n(\d+)/,
                (_, n) => `startxref\n${Number(n) + extra.length}`
              )
        );
      },
    ],
    [
      'an addition that skips what was sent',
      /another beginning/,
      async () => add(sent, await complete(), { prev: 0 }),
    ],
    [
      'encryption',
      /its trailer/,
      async () => add(sent, await complete(), { trailer: '/Encrypt 810 0 R ' }),
    ],
    [
      'the page’s text taken out, and an object that makes up the number',
      /taken out/,
      async () => {
        const c = (await pdf.dict(page))!.get('Contents');
        const num = ((Array.isArray(c) ? c[0] : c) as PdfRef).num;
        const [body, table] = await parts();
        const extra = '899 0 obj\nnull\nendobj\n';
        return bytesOf(
          body +
            extra +
            moved(table, extra.length).replace(
              'xref\n',
              `xref\n${num} 1\n0000000000 65535 f\r\n`
            )
        );
      },
    ],
    [
      'the same, in a cross-reference stream that leaves itself out',
      /taken out/,
      async () => {
        const c = (await pdf.dict(page))!.get('Contents');
        const num = ((Array.isArray(c) ? c[0] : c) as PdfRef).num;
        const [body, table] = await parts();
        const rows = [[num, 0, 0]];
        for (const m of table.matchAll(/(\d+) 1\n(\d{10}) 00000 n/g))
          rows.push([Number(m[1]), 1, Number(m[2])]);
        const data = rows
          .map(([, kind, at]) =>
            String.fromCharCode(kind, at >> 16, (at >> 8) & 255, at & 255, 0)
          )
          .join('');
        return bytesOf(
          `${body}898 0 obj\n${stream(
            `/Type /XRef /W [1 3 1] /Index [${rows.map((r) => `${r[0]} 1`).join(' ')}] /Size 900 /Prev ${pdf.start} /Root ${write(pdf.trailer.get('Root')!)} /Info ${write(pdf.trailer.get('Info')!)}`,
            data
          )}\nendobj\nstartxref\n${body.length}\n%%EOF\n`
        );
      },
    ],
    [
      'a size that leaves objects out',
      /its size/,
      async () => {
        const [body, table] = await parts();
        return bytesOf(body + table.replace('/Size 900', '/Size 4'));
      },
    ],
    [
      'an object as another edition of itself',
      /edition/,
      async () => {
        const [body, table] = await parts();
        const own = `${page.num} 1\n`;
        const at = table.indexOf(own) + own.length;
        const place = Number(table.slice(at, at + 10));
        return bytesOf(
          body.slice(0, place) +
            body.slice(place).replace(/^(\d+) 0 obj/, '$1 1 obj') +
            table.slice(0, at + 11) +
            '00001' +
            table.slice(at + 16)
        );
      },
    ],
    [
      'a signature that’s hidden',
      /isn’t seen/,
      async () =>
        add(sent, {
          ...(await complete()),
          800: (await stamp()).replace('/F 4', '/F 2'),
        }),
    ],
    [
      'a signature with nothing in it',
      /nothing in it/,
      async () => add(sent, { ...(await complete()), 801: drawing('q Q') }),
    ],
    [
      'an answer with something else drawn over it',
      /in an answer/,
      async () =>
        add(sent, {
          ...(await complete()),
          803: drawing(
            '/Tx BMC q BT /Helv 12 Tf (Sam Lee) Tj ET 0 0 200 20 re f Q EMC'
          ),
        }),
    ],
    [
      'an answer in the signer’s own font',
      /another font/,
      async () =>
        add(sent, {
          ...(await complete()),
          803: stream(
            '/Type /XObject /Subtype /Form /BBox [0 0 100 20] /Resources << /Font << /Helv 830 0 R >> >>',
            '/Tx BMC q BT /Helv 12 Tf (Sam Lee) Tj ET Q EMC'
          ),
          830: '<< /Type /Font /Subtype /Type3 >>',
        }),
    ],
    [
      'a box that’s kept as ticked, and looks as if it isn’t',
      /isn’t as it looks/,
      async () =>
        add(sent, {
          ...(await complete()),
          ...(await field('Agree', { V: new PdfName('Yes') })),
          ...(await field('Agree', { AS: new PdfName('Off') })),
          ...(refs.Agree === places.Agree
            ? await field('Agree', {
                V: new PdfName('Yes'),
                AS: new PdfName('Off'),
              })
            : {}),
        }),
    ],
    [
      'something after the end',
      /./,
      async () => add(sent, await complete(), { after: 'more' }),
    ],
    [
      'a key given twice',
      /\/Rect twice/,
      async () => {
        const all = await complete();
        all[800] = await stamp('/Rect [0 0 600 700] ');
        return add(sent, all);
      },
    ],
    [
      'the form’s fields',
      /\/Fields of the form/,
      async () => {
        const root = await pdf.dict(pdf.trailer.get('Root'));
        const ref = root!.get('AcroForm') as PdfRef;
        const d = new Map((await pdf.dict(ref))!);
        d.set('Fields', (await pdf.array(d.get('Fields')))!.slice(1));
        return add(sent, { [ref.num]: write(d) });
      },
    ],
  ];
  it.each(changes)('%s', async (_, reason, make) => {
    const r = await check(await make());
    expect(r.kind).toBe('changed');
    expect(why(r)).toMatch(reason);
  });

  it('but the form may ask readers to draw the values', async () => {
    const root = await pdf.dict(pdf.trailer.get('Root'));
    const ref = root!.get('AcroForm') as PdfRef;
    const d = new Map((await pdf.dict(ref))!);
    d.set('NeedAppearances', true);
    const r = await check(
      add(sent, { ...(await complete()), [ref.num]: write(d) })
    );
    expect(why(r)).toBe('filled');
  });

  it('whatever byte of the addition is damaged, it isn’t passed as something else', async () => {
    // (it may still read the same: a letter of the name, a stroke)
    const good = add(sent, await complete());
    for (let i = sent.length; i < good.length; i += 7) {
      const file = good.slice();
      file[i] = file[i] === 0x20 ? 0x2f : 0x20;
      const r = await check(file);
      if (r.kind === 'filled') expect(r.filled.replaced).toEqual([]);
      else expect(r.kind).toBe('changed');
    }
  });
});

describe('the strict reader', () => {
  const read = (s: string) => objectAt(bytesOf(`1 0 obj ${s} endobj`), 0).value;

  it('reads values however they’re written', () => {
    expect(
      same(
        read('<< /A (a\\(b\\)\\101\\n) /B [1 .5 -2. 3 0 R] /C#20D true >>'),
        read('<</C#20D true/B[1.0 0.5 -2 3 0 R]/A<612862294 10a>>>')
      )
    ).toBe(true);
    expect((read('<FEFF00E9>') as PdfText).text).toBe('é');
  });

  it('refuses what readers don’t agree about', () => {
    for (const bad of [
      '<< /A 1 /A 2 >>',
      '<< /A >>',
      '(never ends',
      '[1 2',
      '<< /Length 5 >> stream\nabc\nendstream',
      '1..2',
      '--1',
      'endobj',
    ])
      expect(() => read(bad), bad).toThrow(OddPdf);
  });

  it('finds the objects of a file pdf-lib saved, and an older kind', async () => {
    for (const useObjectStreams of [true, false]) {
      const doc = await PDFDocument.create();
      doc.addPage();
      doc.addPage();
      const p = await Pdf.open(await doc.save({ useObjectStreams }));
      expect((await p.pages()).length).toBe(2);
    }
  });
});

describe('what the banner says', () => {
  const filled = (over: Partial<Filled> = {}): Filled => ({
    untouched: false,
    missing: [],
    waiting: over.missing?.length ? [0] : [],
    replaced: [],
    redone: [],
    names: ['Sam Lee'],
    ...over,
  });
  const says = (over: Partial<Filled>) => {
    const { tone, text } = filledVerdict(filled(over), request);
    return `${tone}: ${text}`;
  };

  it('that it’s complete, or what isn’t', () => {
    expect(says({})).toBe(
      'ok: Sam Lee filled in everything. Nothing else changed.'
    );
    expect(says({ missing: ['Title'] })).toBe(
      'missing: Sam Lee hasn’t filled in Title. Nothing else changed.'
    );
    expect(says({ missing: ['A', 'B', 'C'] })).toContain('A, B and C.');
    expect(says({ missing: ['A', 'B', 'C', 'D', 'E'] })).toContain(
      'A, B and 3 more fields.'
    );
    expect(says({ replaced: ['Price'] })).toBe(
      'missing: Sam Lee filled in everything, and changed what was in Price. Nothing else changed.'
    );
    expect(says({ untouched: true, names: [''] })).toMatch(
      /^missing: Nothing is filled in yet/
    );
    // (no name filled in: as they were asked)
    expect(says({ names: [''] })).toContain('Sam Lee filled in everything');
  });

  it('never that it’s fine when the pages differ, or something else was added', () => {
    const looks = (over: object, rewritten: boolean) =>
      looksVerdict(
        {
          pages: [],
          count: { sent: 2, back: 2 },
          filled: filled(),
          totals: true,
          ...over,
        },
        request,
        rewritten
      );
    expect(looks({ pages: [2] }, true).tone).toBe('changed');
    expect(looks({ pages: [1, 3] }, false).text).toContain(
      'pages 1 and 3 are different'
    );
    expect(looks({ pages: [1, 2, 3, 4] }, true).text).toContain(
      'pages 1, 2, 3 and others are different'
    );
    expect(looks({ count: { sent: 2, back: 3 } }, true).tone).toBe('changed');
    expect(looks({ totals: false }, true).tone).toBe('changed');
    expect(looks({}, false).tone).toBe('unsure');
    expect(looks({}, true).tone).toBe('ok');
    expect(looks({ filled: filled({ missing: ['X'] }) }, true).tone).toBe(
      'missing'
    );
  });
});

describe('pictures of two pages', () => {
  const W = 40;
  const image = (draw: (x: number, y: number) => boolean) => {
    const data = new Uint8ClampedArray(W * W * 4).fill(255);
    for (let y = 0; y < W; y++)
      for (let x = 0; x < W; x++)
        if (draw(x, y)) data.fill(0, (y * W + x) * 4, (y * W + x) * 4 + 3);
    return { data, width: W, height: W };
  };
  const line = image((x, y) => y === 20 && x > 5 && x < 30);

  it('are the same when a line is a pixel off, not when it’s gone or moved', () => {
    const near = image((x, y) => y === 21 && x > 5 && x < 30);
    expect(differing(line, near, [])).toBe(0);
    const gone = image(() => false);
    expect(differing(line, gone, [])).toBe(24);
    const moved = image((x, y) => y === 25 && x > 5 && x < 30);
    expect(differing(line, moved, [])).toBe(48);
  });

  it('may differ inside the marked fields', () => {
    const gone = image(() => false);
    const box = { x0: 5, y0: 18, x1: 31, y1: 23 };
    expect(differing(line, gone, [box])).toBe(0);
    expect(differing(line, gone, [{ ...box, x1: 20 }])).toBe(10);
    expect(differing(line, gone, [], box)).toBe(24);
  });

  it('differ by small print in a light grey', () => {
    const paper = image(() => false);
    const print = image(() => false);
    for (let y = 10; y < 14; y++)
      for (let x = 2; x < 38; x++)
        if (x % 2) print.data.fill(205, (y * W + x) * 4, (y * W + x) * 4 + 3);
    expect(differing(paper, print, [])).toBe(0);
    expect(differing(paper, print, [], undefined, 18)).toBeGreaterThan(60);
  });

  it('of another size are never the same', () => {
    expect(differing(line, { ...line, width: 20, height: 80 }, [])).toBe(
      Infinity
    );
  });
});
