/**
 * PDFs asking for a signature, made with the app's own code (Prepare a
 * form's buildForm, writeRequest), for check-sign-page.mjs.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const SAMPLE = resolve(
  ROOT,
  'docs/screenshots/samples/Service Agreement - Northbeam.pdf'
);

/** The app's modules, bundled for Node */
export async function appModules() {
  const { rolldown } = await import(
    pathToFileURL(resolve(ROOT, 'node_modules/rolldown/dist/index.mjs')).href
  );
  const from = (p) => JSON.stringify(resolve(ROOT, p).replace(/\\/g, '/'));
  const entry = '\0app-modules';
  const bundle = await rolldown({
    input: entry,
    platform: 'node',
    logLevel: 'silent',
    transform: { define: { 'import.meta.env.BASE_URL': '"/"' } },
    plugins: [
      {
        name: 'entry',
        // (one pdf-lib, for the app's code and the benches')
        resolveId: (id) =>
          id === entry
            ? id
            : id === 'pdf-lib'
              ? resolve(ROOT, 'node_modules/pdf-lib/es/index.js')
              : null,
        load: (id) =>
          id === entry
            ? [
                `export * from ${from('src/acro/tools/custom/form-creator-build.ts')};`,
                `export * from ${from('src/acro/tools/custom/form-creator-model.ts')};`,
                `export * from ${from('src/acro/sign-request/request-pdf.ts')};`,
                `export * from ${from('src/acro/sign-request/returned.ts')};`,
                `export * as pdfLib from 'pdf-lib';`,
              ].join('\n')
            : null,
      },
    ],
  });
  const { output } = await bundle.generate({
    format: 'esm',
    codeSplitting: false,
  });
  const dir = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-mods-'));
  try {
    const file = join(dir, 'app-modules.mjs');
    writeFileSync(file, output[0].code);
    return await import(pathToFileURL(file).href);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

export const SENDER = { name: 'Daniel Reyes', email: 'daniel@example.com' };
export const SIGNER = { name: '', email: 'maya@example.com' };

/** The client's fields in the sample contract: type, role, page, place */
const FIELDS = [
  ['signature', 'initials', 'Initials_1', 0, 463, 757, 64, 30, true],
  ['signature', 'signature', 'Signature_1', 1, 317, 342, 210, 42, true],
  ['date', 'date', 'Date_1', 1, 346, 446, 130, 14, true],
  ['text', 'name', 'Name_1', 1, 317, 496, 210, 20, true],
  ['text', 'title', 'Title_1', 1, 317, 538, 210, 20, false],
  ['checkbox', 'other', 'Agree_1', 1, 317, 574, 13, 13, true],
  ['text', 'name', 'Name_2', 1, 317, 620, 210, 20, true],
  // Not the signer's
  ['text', null, 'Office_use', 1, 68, 496, 210, 20, false],
];

const LABELS = [
  ['Full name', 317, 490],
  ['Title (if any)', 317, 532],
  ['I have read Schedules A to C', 336, 584],
  ['Name for the invoice', 317, 614],
  ['Office use', 68, 490],
];

/** The contract with its fields and the request; `turn` turns its pages */
export async function contract(app, { request = true, turn = 0 } = {}) {
  const { PDFDocument, StandardFonts, degrees, grayscale } = app.pdfLib;
  const base = await PDFDocument.load(readFileSync(SAMPLE));
  const font = await base.embedFont(StandardFonts.Helvetica);
  const page = base.getPage(1);
  for (const [text, x, y] of LABELS)
    page.drawText(text, {
      x,
      y: page.getHeight() - y,
      size: 8,
      font,
      color: grayscale(0.35),
    });
  const fields = FIELDS.map(([type, , name, p, x, y, w, h, required], i) => ({
    ...app.newField(`f${i}`, type, i + 1, p, x, y, w, h),
    name,
    required,
    hideBorder: type !== 'checkbox',
    transparentBackground: true,
    fontSize: 11,
  }));
  const built = await app.buildForm(await base.save(), fields);
  const doc = await PDFDocument.load(built, { updateMetadata: false });
  if (turn) for (const p of doc.getPages()) p.setRotation(degrees(turn));
  if (request)
    app.writeRequest(doc, {
      id: 'bench-0123456789',
      from: SENDER,
      signers: [SIGNER],
      fields: Object.fromEntries(
        FIELDS.filter(([, role]) => role).map(([type, role, name]) => [
          name,
          {
            role,
            signer: 0,
            ...(type === 'date' ? { format: 'mmmm d, yyyy' } : {}),
          },
        ])
      ),
      sent: '2026-12-01T10:00:00.000Z',
    });
  return Buffer.from(await doc.save());
}

/** An order: a number in a range, an amount and a total in dollars, an
 *  email address and a date, each held to its settings */
export async function order(app) {
  const { PDFDocument } = app.pdfLib;
  const doc = await PDFDocument.create();
  doc.addPage([612, 792]);
  const money = {
    kind: 'number',
    decimals: 2,
    sep: 0,
    neg: 0,
    currency: '$',
    place: 'before',
  };
  const field = (type, name, y, over = {}) => ({
    ...app.newField(name, type, 1, 0, 200, y, 200, 24),
    name,
    tooltip: name,
    required: true,
    ...over,
  });
  const fields = [
    field('text', 'Boxes', 60, {
      format: { ...money, decimals: 0, currency: '' },
      validate: { kind: 'range', min: 1, max: 500 },
    }),
    field('text', 'Delivery', 100, { format: money }),
    field('text', 'Total', 140, {
      required: false,
      readOnly: true,
      format: money,
      calculate: { kind: 'simple', op: 'SUM', fields: ['Boxes', 'Delivery'] },
    }),
    field('text', 'Email', 180),
    field('date', 'Needed by', 220, { dateFormat: 'mm/dd/yyyy' }),
    field('signature', 'Signature', 260),
  ];
  const role = { Email: 'email', Signature: 'signature' };
  const request = {
    id: 'bench-order-01',
    from: SENDER,
    signers: [SIGNER],
    fields: Object.fromEntries(
      fields.map((f) => [
        f.name,
        {
          role: role[f.name] ?? 'other',
          signer: 0,
          ...(f.calculate
            ? { calc: { op: f.calculate.op, fields: f.calculate.fields } }
            : {}),
        },
      ])
    ),
    sent: '2026-12-01T10:00:00.000Z',
  };
  const built = await app.buildForm(await doc.save(), fields, [], {
    finish: (d) => app.writeRequest(d, request),
  });
  return { bytes: Buffer.from(built), request };
}

/** A PDF with no fields */
export const plain = () => readFileSync(SAMPLE);

/** One that asks for a password before anything else */
export async function locked(app) {
  const { PDFDocument, PDFHexString, PDFName } = app.pdfLib;
  const doc = await PDFDocument.create();
  doc.addPage();
  const key = (c) => PDFHexString.of(c.repeat(64));
  const { context } = doc;
  context.trailerInfo.Encrypt = context.register(
    context.obj({
      Filter: PDFName.of('Standard'),
      V: 1,
      R: 2,
      O: key('a'),
      U: key('b'),
      P: -4,
    })
  );
  context.trailerInfo.ID = context.obj([key('c'), key('c')]);
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

/** `file` with these objects added at its end, the way apps add to a PDF
 *  (object number → what's in it, as text or bytes) */
export function addTo(file, trailer, objects) {
  const parts = [Buffer.from(file), Buffer.from('\n')];
  let at = file.length + 1;
  const rows = [];
  for (const [num, body] of Object.entries(objects)) {
    const o = Buffer.concat([
      Buffer.from(`${num} 0 obj\n`),
      Buffer.from(body),
      Buffer.from('\nendobj\n'),
    ]);
    rows.push(`${num} 1\n${String(at).padStart(10, '0')} 00000 n\r\n`);
    parts.push(o);
    at += o.length;
  }
  const last = Buffer.from(file).subarray(-60).toString('latin1');
  const prev = /startxref\s+(\d+)/.exec(last)[1];
  parts.push(
    Buffer.from(
      `xref\n${rows.join('')}trailer\n<< /Size ${trailer.size} /Prev ${prev} /Root ${trailer.root} /Info ${trailer.info} >>\nstartxref\n${at}\n%%EOF\n`
    )
  );
  return Buffer.concat(parts);
}
