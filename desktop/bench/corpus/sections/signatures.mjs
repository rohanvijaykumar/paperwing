/**
 * signatures/: PDFs signed with self-signed test IDs (zgapdfsigner, the
 * library the app signs with), broken and edited-after-signing variants,
 * certification, and the test Digital IDs themselves.
 */
import { writeFileSync } from 'node:fs';
import {
  FIXED_DATE,
  PDFLib,
  SIZES,
  forge,
  newDoc,
  require,
  rng,
} from '../lib/common.mjs';
import { htmlToPdf, signatureImage } from '../lib/electron.mjs';
import {
  N,
  S,
  T,
  addAnnot,
  incrementalUpdate,
  rawPdf,
  rawStream,
  xobject,
} from '../lib/pdfutil.mjs';
import { contractHtml } from './documents.mjs';
import { addSignatureField } from './forms.mjs';

const { StandardFonts, rgb } = PDFLib;
export const PFX_PASSWORD = 'paperwing';

/** A seeded PRNG for forge so the test IDs come out the same every run */
function seededPrng(seed) {
  const r = rng(seed);
  return {
    getBytesSync(n) {
      let s = '';
      for (let i = 0; i < n; i++)
        s += String.fromCharCode(Math.floor(r() * 256));
      return s;
    },
  };
}

/** A self-signed signing certificate + key, as PKCS#12 bytes and PEM */
function makeId({ cn, email, seed, from, to, serial }) {
  const keys = forge.pki.rsa.generateKeyPair({
    bits: 2048,
    e: 0x10001,
    prng: seededPrng(seed),
  });
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = serial;
  cert.validity.notBefore = from;
  cert.validity.notAfter = to;
  const attrs = [
    { name: 'commonName', value: cn },
    { name: 'organizationName', value: 'Paperwing Test Corpus' },
    { shortName: 'OU', value: 'Testing only - not trusted' },
    { name: 'countryName', value: 'US' },
    { name: 'emailAddress', value: email },
  ];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.setExtensions([
    { name: 'basicConstraints', cA: false },
    { name: 'keyUsage', digitalSignature: true, nonRepudiation: true },
    { name: 'extKeyUsage', emailProtection: true },
    { name: 'subjectAltName', altNames: [{ type: 1, value: email }] },
    { name: 'subjectKeyIdentifier' },
  ]);
  cert.sign(keys.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(keys.privateKey, [cert], PFX_PASSWORD, {
    algorithm: '3des',
    friendlyName: cn,
    generateLocalKeyId: true,
  });
  const der = forge.asn1.toDer(p12).getBytes();
  return {
    cn,
    pfx: Buffer.from(der, 'binary'),
    pem: forge.pki.certificateToPem(cert),
  };
}

let zga;
async function sign(pdf, id, opts = {}) {
  zga ||= require('zgapdfsigner');
  const signer = new zga.PdfSigner({
    p12cert: new Uint8Array(id.pfx),
    pwd: PFX_PASSWORD,
    reason: opts.reason || 'I approve this document',
    location: opts.location || 'Springfield, IL',
    contact: opts.contact || 'signer@example.com',
    signdate: opts.date || FIXED_DATE,
    signame: opts.name,
    permission: opts.permission || 0,
    drawinf: opts.drawinf,
  });
  return new Uint8Array(await signer.sign(new Uint8Array(pdf)));
}

/** A one-page memo with an uncompressed content stream (so it can be tampered with) */
function memoPdf(amount = '$5,000.00') {
  const content = `BT /F2 20 Tf 72 700 Td (Purchase approval memo) Tj ET
BT /F1 12 Tf 72 670 Td (Memo no. PAM-2026-0042, dated January 5, 2026) Tj ET
BT /F1 12 Tf 72 640 Td (Vendor: Saffron & Sage Catering Co.) Tj ET
BT /F2 14 Tf 72 610 Td (Amount approved: ${amount}) Tj ET
BT /F1 12 Tf 72 580 Td (Approved by the undersigned. Any change to this memo voids the signature.) Tj ET
0.6 0.6 0.6 RG 72 520 m 300 520 l S BT /F1 9 Tf 72 508 Td (Signature) Tj ET`;
  return rawPdf(
    [
      '<< /Type /Catalog /Pages 2 0 R >>',
      '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
      '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>',
      rawStream(content),
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      '<< /Title (Purchase approval memo) /Author (Paperwing test corpus) /CreationDate (D:20260105093000Z) >>',
    ],
    { info: 7 }
  );
}

export async function build(c) {
  const from = new Date(Date.UTC(2026, 0, 1));
  const to = new Date(Date.UTC(2036, 0, 1));
  const idA = makeId({
    cn: 'Avery Lindqvist (TEST)',
    email: 'avery.lindqvist@example.com',
    seed: 101,
    from,
    to,
    serial: '01a1',
  });
  const idB = makeId({
    cn: 'Jordan Okafor (TEST)',
    email: 'jordan.okafor@example.com',
    seed: 202,
    from,
    to,
    serial: '02b2',
  });
  const idOld = makeId({
    cn: 'Expired Signer (TEST)',
    email: 'expired@example.com',
    seed: 303,
    from: new Date(Date.UTC(2020, 0, 1)),
    to: new Date(Date.UTC(2021, 0, 1)),
    serial: '03c3',
  });

  for (const [id, file] of [
    [idA, 'test-digital-id-avery.pfx'],
    [idB, 'test-digital-id-jordan.pfx'],
  ]) {
    writeFileSync(c.path(`signatures/${file}`), id.pfx);
    c.add(`signatures/${file}`, {
      desc: `Self-signed test Digital ID "${id.cn}" (RSA 2048, SHA-256, valid 2026-2036) with its private key, PKCS#12. Import it to sign PDFs in Paperwing. Not trusted by anyone; for testing only.`,
      tools: [
        'sign with a digital ID file',
        'certify',
        'digital ID management (import)',
        'trust this certificate (validate signatures)',
      ],
      password: PFX_PASSWORD,
      passwordNote: 'PKCS#12 / .pfx password',
      expect: { magic: '3082' },
    });
    const cer = file.replace('.pfx', '.cer');
    writeFileSync(c.path(`signatures/${cer}`), id.pem);
    c.add(`signatures/${cer}`, {
      desc: `The public certificate of "${id.cn}" (PEM). Add it as a trusted certificate to see the signatures in this folder validate as trusted.`,
      tools: ['trusted certificates', 'signature validation'],
    });
  }

  const sigPng = await signatureImage({
    w: 600,
    h: 180,
    name: 'Avery Lindqvist',
    note: 'Digitally signed (TEST ID)',
  });
  const contract = await htmlToPdf(contractHtml({ variant: 1 }), {
    margins: { top: 0.8, bottom: 0.8, left: 0.9, right: 0.9 },
    meta: { title: 'Master Services Agreement (signed copy)' },
  });
  const contractDoc = await PDFLib.PDFDocument.load(contract);
  const lastPage = contractDoc.getPageCount() - 1;
  const signedContract = await sign(contract, idA, {
    reason: 'Signed on behalf of Harborview Analytics Inc.',
    drawinf: {
      area: { x: 330, y: 230, w: 200, h: 60 },
      pageidx: lastPage - 1,
      imgInfo: { imgData: sigPng, imgType: 'png' },
    },
  });
  const sigTools = [
    'validate signatures / signature panel',
    'trust the test certificate',
    'sign again',
    'certify',
    'flatten (should warn)',
    'edit a signed file (should warn)',
  ];
  c.write('signatures/signed-valid-visible.pdf', signedContract, {
    desc: 'The services agreement signed by "Avery Lindqvist (TEST)" with a visible signature image on the signature page. Valid (integrity OK); the signer is untrusted until you trust test-digital-id-avery.cer.',
    tools: sigTools,
    expect: { signatures: 1, sigIntegrity: [true] },
  });

  const memo = memoPdf();
  const signedMemo = await sign(memo, idA, { reason: 'Approved' });
  c.write('signatures/signed-valid-invisible.pdf', signedMemo, {
    desc: 'A one-page approval memo with an invisible signature (no appearance on the page) by "Avery Lindqvist (TEST)".',
    tools: sigTools,
    expect: { pages: 1, signatures: 1, sigIntegrity: [true] },
  });

  // Tampered: change the amount inside the signed byte range (same length)
  {
    const s = Buffer.from(signedMemo).toString('latin1');
    const at = s.indexOf('Amount approved: $5,000.00');
    if (at < 0) throw new Error('memo text not found for tampering');
    const bad = Buffer.from(signedMemo);
    bad.write('9', at + 'Amount approved: $'.length, 'latin1');
    c.write('signatures/signed-then-tampered.pdf', bad, {
      desc: 'The signed memo with one byte changed after signing ("$5,000.00" became "$9,000.00" in the content stream). The signature must show as INVALID: the document was altered.',
      tools: [
        'validate signatures (must fail)',
        'signature panel',
        'compare with signed-valid-invisible.pdf',
      ],
      expect: {
        pages: 1,
        signatures: 1,
        sigIntegrity: [false],
        textIncludes: ['$9,000.00'],
      },
    });
  }

  // Edited after signing, as a proper incremental update
  {
    const edited = await incrementalUpdate(signedMemo, async (d) => {
      const page = d.getPage(0);
      const helv = d.context.register(
        d.context.obj({ Type: 'Font', Subtype: 'Type1', BaseFont: 'Helvetica' })
      );
      const ap = xobject(
        d,
        [0, 0, 240, 26],
        '1 1 0.8 rg 0 0 240 26 re f 0.8 0 0 RG 1 w 0.5 0.5 239 25 re S BT /H 11 Tf 0.8 0 0 rg 6 9 Td (Added after signing: please pay by Feb 1) Tj ET',
        { Font: { H: helv } }
      );
      addAnnot(d, page, {
        Type: 'Annot',
        Subtype: 'FreeText',
        Rect: [320, 600, 560, 626],
        Contents: T('Added after signing: please pay by Feb 1'),
        DA: S('/Helv 11 Tf 0.8 0 0 rg'),
        F: 4,
        T: T('Jordan Okafor'),
        M: S('D:20260106120000Z'),
        AP: { N: ap },
      });
    });
    c.write('signatures/signed-then-annotated.pdf', edited, {
      desc: 'The signed memo plus a later incremental update that adds a comment. The signature itself still verifies for the revision it covers, but viewers should report the document changed after signing (2 revisions).',
      tools: [
        'validate signatures (modified after signing)',
        'view signed version / revisions',
        'compare revisions',
      ],
      expect: {
        pages: 1,
        signatures: 1,
        revisions: 2,
        annotations: 1,
        sigIntegrity: [true],
      },
    });
    const changed = await incrementalUpdate(signedMemo, async (d) => {
      const page = d.getPage(0);
      const old = page.node.get(N('Contents'));
      const extra = d.context.register(
        d.context.flateStream(
          '1 1 1 rg 180 600 120 22 re f BT /F2 14 Tf 72 610 Td (Amount approved: $50,000.00) Tj ET'
        )
      );
      page.node.set(N('Contents'), d.context.obj([old, extra]));
    });
    c.write('signatures/signed-then-content-changed.pdf', changed, {
      desc: 'The signed memo, then an incremental update that paints over the amount and writes "$50,000.00". The original signature still covers revision 1, so a careful validator reports changes to page content after signing.',
      tools: [
        'validate signatures (modified after signing)',
        'view signed version',
        'compare revisions',
      ],
      expect: {
        pages: 1,
        signatures: 1,
        revisions: 2,
        textIncludes: ['$50,000.00'],
      },
    });
  }

  // Two signatures
  {
    const sigB = await signatureImage({
      w: 600,
      h: 180,
      name: 'Jordan Okafor',
      note: 'Digitally signed (TEST ID)',
    });
    const second = await sign(signedContract, idB, {
      reason: 'Signed on behalf of Bluepine Logistics LLC',
      location: 'Riverton, WY',
      date: new Date(FIXED_DATE.getTime() + 86400000),
      drawinf: {
        area: { x: 50, y: 230, w: 200, h: 60 },
        pageidx: lastPage - 1,
        imgInfo: { imgData: sigB, imgType: 'png' },
      },
    });
    c.write('signatures/two-signatures.pdf', second, {
      desc: 'The agreement signed by both parties: "Avery Lindqvist (TEST)" first, then "Jordan Okafor (TEST)" a day later in an incremental update. Both signatures should be valid.',
      tools: [
        'validate several signatures',
        'signature panel order',
        'revisions',
      ],
      expect: { signatures: 2, revisions: 2, sigIntegrity: [true, true] },
    });
  }

  // Certified
  {
    const memoDoc = memoPdf('$2,500.00');
    const cert1 = await sign(memoDoc, idA, {
      permission: 1,
      reason: 'Certified: no changes allowed',
    });
    c.write('signatures/certified-no-changes-allowed.pdf', cert1, {
      desc: 'A certified (DocMDP P=1) memo: the author signature locks the document, no changes are allowed at all.',
      tools: [
        'certify',
        'validate certification',
        'edit/annotate/sign should be blocked or invalidate',
      ],
      expect: { pages: 1, signatures: 1, sigIntegrity: [true] },
    });
    const broken = await incrementalUpdate(cert1, async (d) => {
      const page = d.getPage(0);
      addAnnot(d, page, {
        Type: 'Annot',
        Subtype: 'Text',
        Rect: [500, 700, 520, 720],
        Contents: T('A comment the certification does not allow'),
        T: T('Jordan Okafor'),
        F: 4,
        Name: 'Comment',
      });
    });
    c.write('signatures/certified-then-violated.pdf', broken, {
      desc: 'The P=1 certified memo with a comment added afterwards: a change the certification forbids, so validators should flag the certification as broken.',
      tools: ['validate certification (must flag)', 'revisions'],
      expect: { pages: 1, signatures: 1, revisions: 2 },
    });
    const { readFileSync } = await import('node:fs');
    const form = readFileSync(
      c.path('forms/calculations-formats-validation.pdf')
    );
    const cert2 = await sign(form, idA, {
      permission: 2,
      reason: 'Certified: form filling and signing allowed',
      name: 'Certification',
    });
    c.write('signatures/certified-form-fill-allowed.pdf', cert2, {
      desc: 'The order form (forms/calculations-formats-validation.pdf) certified with DocMDP P=2: filling in fields and adding approval signatures are allowed; other changes are not. (zgapdfsigner refuses to certify a file that already has signature fields, so this form has none.)',
      tools: [
        'fill a certified form',
        'sign an empty field in a certified file',
        'validate certification',
      ],
      expect: { pages: 1, signatures: 1, fields: 29 },
    });
  }

  // Expired certificate
  c.write(
    'signatures/signed-expired-certificate.pdf',
    await sign(memoPdf('$750.00'), idOld, {
      reason: 'Signed with an expired test ID',
      date: new Date(Date.UTC(2026, 0, 5)),
    }),
    {
      desc: 'Signed on 2026-01-05 with a certificate that expired on 2021-01-01, so validators should report the certificate as expired at signing time.',
      tools: ['validate signatures (expired)', 'signature details'],
      expect: { pages: 1, signatures: 1 },
    }
  );

  // Empty signature fields
  {
    const d = await newDoc({ title: 'Please sign' });
    const font = await d.embedFont(StandardFonts.Helvetica);
    const bold = await d.embedFont(StandardFonts.HelveticaBold);
    const page = d.addPage(SIZES.Letter);
    page.drawText('Consent form — please sign', {
      x: 60,
      y: 720,
      size: 18,
      font: bold,
    });
    page.drawText(
      'This page has two empty signature fields. Click one to sign with a digital ID.',
      { x: 60, y: 690, size: 11, font }
    );
    page.drawText('Participant', {
      x: 60,
      y: 600,
      size: 10,
      font,
      color: rgb(0.3, 0.3, 0.3),
    });
    addSignatureField(
      d,
      page,
      'participant_signature',
      [60, 530, 300, 590],
      'Participant signature'
    );
    page.drawText('Witness', {
      x: 330,
      y: 600,
      size: 10,
      font,
      color: rgb(0.3, 0.3, 0.3),
    });
    addSignatureField(
      d,
      page,
      'witness_signature',
      [330, 530, 560, 590],
      'Witness signature'
    );
    c.write(
      'signatures/empty-signature-fields.pdf',
      await d.save({ useObjectStreams: false }),
      {
        desc: 'Two empty (unsigned) signature fields, Participant and Witness.',
        tools: [
          'sign an existing signature field',
          'fill & sign',
          'clear signature',
          'form field listing',
        ],
        expect: { pages: 1, signatures: 0, emptySigFields: 2 },
      }
    );
  }
}
