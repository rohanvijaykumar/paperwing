/**
 * security/: encrypted PDFs made with qpdf (the app's own WebAssembly
 * build): open passwords in every common cipher, owner-only restrictions.
 */
import { PDFLib, SIZES, newDoc } from '../lib/common.mjs';
import { htmlToPdf } from '../lib/electron.mjs';
import { qpdf } from '../lib/wasm.mjs';
import { invoiceHtml } from './documents.mjs';

const { StandardFonts } = PDFLib;

async function sample(title) {
  const d = await newDoc({ title });
  const font = await d.embedFont(StandardFonts.Helvetica);
  const bold = await d.embedFont(StandardFonts.HelveticaBold);
  for (let i = 1; i <= 3; i++) {
    const page = d.addPage(SIZES.Letter);
    page.drawText(title, { x: 60, y: 720, size: 18, font: bold });
    page.drawText(`Page ${i} of 3. If you can read this, the file is open.`, {
      x: 60,
      y: 690,
      size: 12,
      font,
    });
    page.drawText(
      'Customer: Jordan Okafor, SSN 987-65-4321, card 4111 1111 1111 1111.',
      { x: 60, y: 670, size: 12, font }
    );
  }
  return d.save({ useObjectStreams: false });
}

export async function build(c) {
  const { html } = await invoiceHtml({
    seed: 3,
    items: 12,
    number: 'INV-2026-00999',
  });
  const invoice = await htmlToPdf(html, {
    meta: {
      title: 'Invoice INV-2026-00999 (encrypted copy)',
      author: 'Tidewater Marine Supply',
    },
  });
  const enc = async (input, user, owner, bits, flags = []) =>
    (
      await qpdf(
        [
          '--allow-weak-crypto',
          '--encrypt',
          user,
          owner,
          String(bits),
          ...flags,
          '--',
          '{in}',
          '{out}',
        ],
        input
      )
    ).bytes;

  const openTools = [
    'open with password',
    'remove password / decrypt',
    'change password',
    'unlock',
    'batch with passwords',
    'merge encrypted files',
  ];
  const ciphers = [
    ['open-password-aes256.pdf', 256, [], 'AES-256 (PDF 2.0 / R6)'],
    ['open-password-aes128.pdf', 128, ['--use-aes=y'], 'AES-128 (R4)'],
    ['open-password-rc4-128.pdf', 128, ['--use-aes=n'], 'RC4 128-bit (R3)'],
    ['open-password-rc4-40.pdf', 40, [], 'RC4 40-bit (R2, very old and weak)'],
  ];
  for (const [file, bits, flags, label] of ciphers) {
    c.write(
      `security/${file}`,
      await enc(invoice, 'open123', 'owner123', bits, flags),
      {
        desc: `Invoice that needs a password to open: ${label}. Owner password "owner123" also opens it with full rights.`,
        tools: openTools,
        password: 'open123',
        ownerPassword: 'owner123',
        passwordNote: label,
        expect: { encrypted: true },
      }
    );
  }
  const restrict = [
    ['owner-only-no-print.pdf', ['--print=none'], 'printing is not allowed'],
    [
      'owner-only-low-res-print.pdf',
      ['--print=low'],
      'only low-resolution printing',
    ],
    [
      'owner-only-no-copy.pdf',
      ['--extract=n'],
      'copying/extracting text and images is not allowed',
    ],
    [
      'owner-only-no-modify.pdf',
      ['--modify=none', '--annotate=n', '--assemble=n'],
      'changing, commenting and assembling pages are not allowed',
    ],
    [
      'owner-only-all-restrictions.pdf',
      [
        '--print=none',
        '--modify=none',
        '--extract=n',
        '--annotate=n',
        '--form=n',
        '--assemble=n',
      ],
      'everything is restricted',
    ],
  ];
  for (const [file, flags, what] of restrict) {
    c.write(
      `security/${file}`,
      await enc(
        await sample(`Restricted: ${what}`),
        '',
        'owner123',
        256,
        flags
      ),
      {
        desc: `Opens without a password (no user password) but ${what} unless the owner password is given. AES-256.`,
        tools: [
          'remove restrictions (owner password)',
          'print / copy / edit should be blocked or warned',
          'change permissions',
          'compress / merge restricted files',
        ],
        ownerPassword: 'owner123',
        passwordNote: `no open password; ${what}`,
        expect: { pages: 3, encrypted: true, permissions: true },
      }
    );
  }
  c.write(
    'security/both-passwords-restricted.pdf',
    await enc(invoice, 'user123', 'owner123', 256, [
      '--print=none',
      '--extract=n',
      '--modify=none',
    ]),
    {
      desc: 'Needs "user123" to open; with that password printing, copying and editing are still restricted. "owner123" gives full rights.',
      tools: [...openTools, 'remove restrictions'],
      password: 'user123',
      ownerPassword: 'owner123',
      passwordNote:
        'user password opens with restrictions; owner password removes them',
      expect: { encrypted: true },
    }
  );
  c.write(
    'security/same-user-and-owner-password.pdf',
    await enc(invoice, 'same123', 'same123', 256, ['--print=none']),
    {
      desc: 'User and owner passwords are the same ("same123"); viewers then treat the opener as the owner.',
      tools: openTools,
      password: 'same123',
      ownerPassword: 'same123',
      passwordNote: 'identical user and owner passwords',
      expect: { encrypted: true },
    }
  );
  c.write(
    'security/unicode-password-aes256.pdf',
    await enc(
      await sample('Unicode password'),
      'pässwörd-日本',
      'owner-日本',
      256
    ),
    {
      desc: 'AES-256 with a non-ASCII open password "pässwörd-日本" (UTF-8, SASLprep). Tests password entry and encoding.',
      tools: openTools,
      password: 'pässwörd-日本',
      ownerPassword: 'owner-日本',
      passwordNote: 'non-ASCII password',
      expect: { encrypted: true, pages: 3 },
    }
  );
  c.write(
    'security/long-password-aes256.pdf',
    await enc(
      await sample('Long password'),
      'correct horse battery staple 2026!',
      'owner123',
      256
    ),
    {
      desc: 'AES-256 with a 34-character passphrase containing spaces: "correct horse battery staple 2026!".',
      tools: openTools,
      password: 'correct horse battery staple 2026!',
      ownerPassword: 'owner123',
      passwordNote: 'passphrase with spaces',
      expect: { encrypted: true, pages: 3 },
    }
  );
  c.write(
    'security/aes256-cleartext-metadata.pdf',
    await enc(invoice, 'open123', 'owner123', 256, ['--cleartext-metadata']),
    {
      desc: 'AES-256, password "open123", but the XMP metadata stream is left unencrypted (/EncryptMetadata false), so search engines can read it.',
      tools: [...openTools, 'metadata'],
      password: 'open123',
      ownerPassword: 'owner123',
      passwordNote: 'metadata not encrypted',
      expect: { encrypted: true },
    }
  );
  {
    const { readFileSync } = await import('node:fs');
    const form = readFileSync(c.path('forms/all-field-types.pdf'));
    c.write(
      'security/form-fill-only.pdf',
      await enc(form, '', 'owner123', 256, [
        '--modify=form',
        '--annotate=n',
        '--assemble=n',
      ]),
      {
        desc: 'The all-field-types form, encrypted so filling in fields is allowed but other changes are not (owner password "owner123").',
        tools: [
          'fill form under restrictions',
          'sign under restrictions',
          'remove restrictions',
        ],
        ownerPassword: 'owner123',
        passwordNote: 'form filling allowed only',
        expect: { pages: 2, encrypted: true, permissions: true, fields: 20 },
      }
    );
  }
}
