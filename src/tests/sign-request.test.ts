/**
 * Request signature: the request in a PDF (src/acro/sign-request/), and the
 * signing page's own logic (src/sign/). The page itself is checked in a
 * browser by desktop/bench/check-sign-page.mjs.
 */
import { describe, expect, it } from 'vitest';
import { PDFDocument, PDFName } from 'pdf-lib';
import {
  emailAddress,
  parseRequest,
  requestText,
  type SignRequest,
} from '../acro/sign-request/request';
import { readRequest, writeRequest } from '../acro/sign-request/request-pdf';
import { requestEmail, SIGN_PAGE } from '../acro/sign-request/email';
import { buildForm } from '../acro/tools/custom/form-creator-build';
import { loadForm } from '../acro/tools/custom/form-creator-load';
import { requestFields } from '../acro/tools/custom/request-signature';
import {
  formatDateExample,
  newField,
  type FieldType,
  type PrepField,
} from '../acro/tools/custom/form-creator-model';
import {
  inkPdfOps,
  inkSteps,
  type Ink,
} from '../acro/tools/custom/sign-pdf-ink';
import {
  fieldsLeft,
  initialsOf,
  nextLeft,
  repeatsOf,
  replyEmail,
  signedName,
  signFields,
  type Widget,
} from '../sign/fields';

const request = (over: Partial<SignRequest> = {}): SignRequest => ({
  id: 'abcd-1234',
  from: { name: 'Zoë Müller', email: 'zoe@example.com' },
  signers: [{ name: '山田 太郎', email: 'taro@example.com' }],
  fields: {
    Sig: { role: 'signature', signer: 0 },
    When: { role: 'date', signer: 0, format: 'd-mmm-yyyy' },
  },
  sent: '2026-12-25T10:00:00.000Z',
  ...over,
});

const widget = (name: string, over: Partial<Widget> = {}): Widget => ({
  id: `${name}-${over.page ?? 0}-${over.box?.y ?? 0}`,
  name,
  kind: 'text',
  page: 0,
  box: { x: 10, y: 10, width: 100, height: 20 },
  required: false,
  readOnly: false,
  hidden: false,
  label: '',
  ...over,
});
const at = (y: number, x = 10) => ({ x, y, width: 100, height: 20 });

describe('the request in a PDF', () => {
  it('is read back as it was written, whatever the names', async () => {
    const doc = await PDFDocument.create();
    doc.addPage();
    doc.setTitle('Contract');
    writeRequest(doc, request());
    const back = await PDFDocument.load(await doc.save());
    expect(JSON.parse(JSON.stringify(readRequest(back)))).toEqual(request());
    expect(back.getTitle()).toBe('Contract');
  });

  it('can be written without document information, and taken out', async () => {
    const doc = await PDFDocument.create({ updateMetadata: false });
    doc.addPage();
    doc.context.trailerInfo.Info = undefined;
    writeRequest(doc, null);
    expect(readRequest(doc)).toBeNull();
    writeRequest(doc, request());
    expect(readRequest(doc)?.id).toBe('abcd-1234');
    writeRequest(doc, null);
    expect(readRequest(doc)).toBeNull();
    doc.context.trailerInfo.Info = PDFName.of('NotOne');
    expect(readRequest(doc)).toBeNull();
  });

  it('is nothing when it is damaged, or from a later version', () => {
    for (const bad of [
      undefined,
      7,
      '',
      'null',
      '[]',
      '{',
      '{"v":2,"id":"abcd-1234"}',
      '{"v":1}',
      '{"v":1,"id":"../../x"}',
    ])
      expect(parseRequest(bad)).toBeNull();
    const least = parseRequest('{"v":1,"id":"abcd-1234","fields":7}')!;
    expect(least.signers).toEqual([{ name: '', email: '' }]);
    expect(Object.keys(least.fields)).toEqual([]);
  });

  it('takes only what it knows', () => {
    const r = parseRequest(
      JSON.stringify({
        v: 1,
        id: 'abcd-1234',
        from: { name: `A\n${'b'.repeat(500)}`, email: 'a@b.com?bcc=x@y.com' },
        signers: [{ name: 'S' }],
        fields: {
          constructor: { role: 'admin', signer: 9 },
          gone: null,
        },
      })
    )!;
    expect(r.from.name).toHaveLength(200);
    expect(r.from.name).not.toMatch(/\n/);
    expect(r.from.email).toBe('');
    expect(r.fields.constructor).toEqual({ role: 'other', signer: 0 });
    expect(r.fields.toString).toBeUndefined();
    expect('gone' in r.fields).toBe(false);
  });

  it('keeps an address to one plain address', () => {
    expect(emailAddress(' sam.lee+x@example.co.uk ')).toBe(
      'sam.lee+x@example.co.uk'
    );
    for (const bad of [
      'a@b.com,c@d.com',
      'a@b.com;c@d.com',
      'a@b.com&cc=c@d.com',
      'a@b.com%0ACc:c@d.com',
      'Sam <a@b.com>',
      'nobody',
      'a b@c.com',
    ])
      expect(emailAddress(bad)).toBe('');
  });

  it('keeps nothing in an address that can’t be seen', () => {
    for (const bad of [
      'dan\u200biel@example.com',
      'moc.live@\u202eelpmaxe@example.com',
      'dan\u202eiel@example.com',
      'dan\ud800@example.com',
      'dan\u00adiel@example.com',
    ])
      expect(emailAddress(bad)).toBe('');
    expect(emailAddress('jürgen@bücher.example')).toBe('jürgen@bücher.example');
  });

  it('leaves no half characters, nor signs that turn text around', () => {
    const r = parseRequest(
      JSON.stringify({
        v: 1,
        id: 'abcd-1234',
        // (cut in the middle of the last one)
        from: { name: `${'x'.repeat(199)}😀`, email: '' },
        signers: [{ name: '\u202egnp.exe 👩‍💻', email: '' }],
        fields: {},
        message: 'a\ud83d\nb',
      })
    )!;
    expect(r.from.name).toBe('x'.repeat(199));
    expect(r.signers[0].name).toBe('gnp.exe 👩‍💻');
    expect(r.message).toBe('a\nb');
    expect(() =>
      replyEmail(r, 'x\ud83d.pdf', `${'y'.repeat(3)}\ud83d`)
    ).not.toThrow();
  });

  it('stays readable as it is written now', () => {
    // (requests already sent must be read by later versions)
    expect(requestText(request())).toMatch(/^\{"v":1,"id":"abcd-1234"/);
  });
});

describe("the signing page's fields", () => {
  it('are in reading order, one for each name', () => {
    const fields = signFields(
      [
        widget('Later', { page: 1 }),
        widget('Low', { box: at(200) }),
        widget('Right', { box: at(12, 200) }),
        widget('Left', { box: at(10) }),
        widget('Low', { page: 1, box: at(300) }),
      ],
      null
    );
    expect(fields.map((f) => f.name)).toEqual([
      'Left',
      'Right',
      'Low',
      'Later',
    ]);
    expect(fields[2].widgets).toHaveLength(2);
  });

  it('are only those asked for, when it is a request', () => {
    const fields = signFields(
      [
        widget('Sig', { kind: 'signature', required: true }),
        widget('When', { box: at(50), required: true }),
        widget('Price', { box: at(90), required: true }),
        widget('Gone', { box: at(120), hidden: true }),
      ],
      request()
    );
    expect(fields.map((f) => [f.name, f.role, f.locked, f.needed])).toEqual([
      ['Sig', 'signature', false, true],
      ['When', 'date', false, true],
      ['Price', 'other', true, false],
    ]);
  });

  it('need a signature even when nothing is marked as required', () => {
    const fields = signFields(
      [widget('Note'), widget('Sign', { kind: 'signature', box: at(60) })],
      null
    );
    expect(fieldsLeft(fields, () => false).map((f) => f.name)).toEqual([
      'Sign',
    ]);
  });

  it('Next goes on from the current field, then back to what was missed', () => {
    const fields = signFields(
      ['A', 'B', 'C'].map((n, i) =>
        widget(n, { required: true, box: at(40 * i) })
      ),
      null
    );
    const [a, b, c] = fields;
    expect(nextLeft(fields, [a, b, c], null)).toBe(a);
    expect(nextLeft(fields, [a, c], b)).toBe(c);
    expect(nextLeft(fields, [a], c)).toBe(a);
    expect(nextLeft(fields, [], c)).toBeNull();
  });

  it('a name typed once goes in the other names, not over other answers', () => {
    const r = request({
      fields: Object.fromEntries(
        ['N1', 'N2', 'N3'].map((n) => [n, { role: 'name', signer: 0 }])
      ) as SignRequest['fields'],
    });
    const fields = signFields(
      ['N1', 'N2', 'N3'].map((n, i) => widget(n, { box: at(40 * i) })),
      r
    );
    const values: Record<string, string> = {
      N1: 'Sam Lee',
      N2: 'Sam',
      N3: 'X',
    };
    expect(
      repeatsOf(fields, fields[0], 'Sam', (f) => values[f.name]).map(
        (f) => f.name
      )
    ).toEqual(['N2']);
  });
});

describe('what goes back', () => {
  it('is named after the document', () => {
    expect(signedName('Contract.pdf')).toBe('Contract signed.pdf');
    expect(signedName('Contract signed.PDF')).toBe('Contract signed.pdf');
    expect(signedName('.pdf')).toBe('Document signed.pdf');
    expect(signedName('Contract signed (3).pdf')).toBe('Contract signed.pdf');
    expect(signedName('Contract (3).pdf')).toBe('Contract (3) signed.pdf');
    expect(signedName('Con\u202etract.pdf')).toBe('Contract signed.pdf');
  });

  it('is emailed to whoever asked, and nobody else', () => {
    const m = replyEmail(request(), 'A & B signed.pdf', 'Sam Lee');
    expect(m.url).toBe(
      'mailto:zoe@example.com?subject=A%20%26%20B%20signed&body=' +
        encodeURIComponent(
          'Hi Zoë,\r\n\r\nHere is A & B signed.pdf.\r\n\r\nSam Lee'
        )
    );
    expect(replyEmail(null, 'x.pdf', '').url).toMatch(/^mailto:\?subject=x&/);
  });

  it('initials come from the name', () => {
    expect(initialsOf('  maya  okafor-smith ')).toBe('MOS');
    expect(initialsOf('')).toBe('');
  });
});

describe('dates', () => {
  it('months written out are not read as a format in turn', () => {
    const day = new Date(2026, 11, 5, 15, 7);
    const say = (f: string) => formatDateExample(f, day);
    expect(say('mmmm d, yyyy')).toBe('December 5, 2026');
    expect(say('d-mmm-yy')).toBe('5-Dec-26');
    expect(say('mm/dd/yyyy')).toBe('12/05/2026');
    expect(say('m/d/yy h:MM tt')).toBe('12/5/26 3:07 PM');
    expect(formatDateExample('mmmm-yyyy', new Date(2026, 2, 1))).toBe(
      'March-2026'
    );
  });
});

describe('a signature drawn into a box', () => {
  const ink: Ink = {
    areContours: false,
    curves: [
      [0, 0, 100, 50],
      [50, 25],
    ],
    width: 100,
    height: 50,
    thickness: 2,
  };
  it('fills it, the right way up, and is written the same', () => {
    const { steps, thickness } = inkSteps(ink, 100, 60);
    const xs = steps.flatMap((s) => (s[0] === 'Z' ? [] : [s[1]]));
    const ys = steps.flatMap((s) => (s[0] === 'Z' ? [] : [s[2]]));
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...xs)).toBeLessThanOrEqual(100);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...ys)).toBeLessThanOrEqual(60);
    // (its first point is at the top left)
    expect(steps[0][1]).toBeLessThan(50);
    expect(steps[0][2]).toBeGreaterThan(30);
    const ops = inkPdfOps(ink, 100, 60, [0, 0, 1]).split('\n');
    expect(ops[0]).toBe('q');
    expect(ops[1]).toBe('0 0 1 RG');
    expect(ops[2]).toMatch(/ w 1 J 1 j$/);
    expect(parseFloat(ops[2])).toBeCloseTo(thickness, 2);
    expect(ops.slice(-2)).toEqual(['S', 'Q']);
    expect(ops).toHaveLength(steps.length + 5);
  });
});

describe('sending a request', () => {
  it('writes the email the sender sees', () => {
    const mail = requestEmail(
      'Agreement.pdf',
      { name: 'Sam Lee', email: 'sam@example.com' },
      { name: 'Alex Morgan', email: 'alex@example.com' }
    );
    expect(mail.to).toBe('sam@example.com');
    expect(mail.subject).toBe('Please sign: Agreement.pdf');
    expect(mail.body).toBe(
      `Hi Sam,

Please sign the attached PDF:

1. Save it to your device.
2. Go to ${SIGN_PAGE} and open it there.
3. Fill it in, sign, and email it back to me from that page.

There's nothing to install and no account to make. The PDF isn't uploaded.

Thanks,
Alex Morgan
`
    );
    expect(
      requestEmail(
        'a.pdf',
        { name: ' ', email: '' },
        { name: 'A', email: 'a@b.com' }
      ).body
    ).toMatch(/^Hi,\n/);
  });

  const made = (type: FieldType, over: Partial<PrepField>): PrepField => ({
    ...newField(String(over.name), type, 1, 0, 50, 50),
    ...over,
  });

  it('lists the fields a person fills in, each once, with what it’s for', () => {
    const fields = requestFields([
      made('signature', { name: 'Signature', role: 'signature' }),
      made('date', { name: 'Signed', role: 'date', dateFormat: 'mmm d, yyyy' }),
      made('radio', { name: 'Plan' }),
      made('radio', { name: 'Plan' }),
      made('text', { name: 'constructor' }),
      made('text', { name: 'Total', readOnly: true }),
      made('button', { name: 'Reset' }),
      made('image', { name: 'Photo' }),
      made('barcode', { name: 'Code' }),
    ]);
    expect({ ...fields }).toEqual({
      Signature: { role: 'signature', signer: 0 },
      Signed: { role: 'date', signer: 0, format: 'mmm d, yyyy' },
      Plan: { role: 'other', signer: 0 },
      constructor: { role: 'other', signer: 0 },
    });
  });

  it('goes into the PDF with its fields, and is read back with them', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([612, 792]);
    const bytes = (await doc.save()).slice().buffer;
    const fields = [
      made('signature', { name: 'Signature', role: 'signature' }),
      made('text', { name: 'Name', role: 'name', x: 50, y: 200 }),
    ];
    const asked = request({ fields: requestFields(fields) });
    const out = await buildForm(bytes, fields, [], {
      finish: (d) => writeRequest(d, asked),
    });
    let n = 0;
    const loaded = await loadForm(out, () => `f${++n}`);
    expect(loaded.request?.id).toBe(asked.id);
    expect(loaded.signed).toBe(false);
    expect(loaded.fields.map((f) => [f.name, f.role])).toEqual([
      ['Signature', 'signature'],
      ['Name', 'name'],
    ]);
  });

  it('has no hidden border for a browser to draw', async () => {
    const doc = await PDFDocument.create();
    doc.addPage([612, 792]);
    const fields = [
      made('text', { name: 'Plain', hideBorder: true }),
      made('text', { name: 'Boxed', y: 200 }),
    ];
    const out = await buildForm((await doc.save()).slice().buffer, fields, [], {
      finish: (d) => writeRequest(d, request()),
    });
    const form = (await PDFDocument.load(out)).getForm();
    const border = (name: string) =>
      form
        .getTextField(name)
        .acroField.getWidgets()[0]
        .getAppearanceCharacteristics()
        ?.getBorderColor();
    expect(border('Plain')).toBeUndefined();
    expect(border('Boxed')).toEqual([0, 0, 0]);
    // (and the tool still knows there's none)
    let n = 0;
    const loaded = await loadForm(out, () => `f${++n}`);
    expect(loaded.fields.map((f) => [f.name, f.hideBorder])).toEqual([
      ['Plain', true],
      ['Boxed', false],
    ]);
  });
});
