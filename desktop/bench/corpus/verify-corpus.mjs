/**
 * Checks a generated corpus against its manifest.json: every PDF that
 * should open opens (pdf.js, and pdf-lib where it can), page counts and
 * page labels match, encrypted files need their password, signatures,
 * form fields, outlines, attachments, annotations and links are there,
 * scanned pages have no text and known words occur the known number of
 * times. Damaged files are reported, not failed.
 *
 *   node bench/corpus/verify-corpus.mjs <corpusDir> [section ...]
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, '../../../package.json'));
const { PDFDocument, PDFName, PDFDict } = require('pdf-lib');
const pdfjsRoot = dirname(require.resolve('pdfjs-dist/package.json'));
const pdfjs = await import(
  pathToFileURL(join(pdfjsRoot, 'legacy/build/pdf.mjs')).href
);

const [dirArg, ...only] = process.argv.slice(2);
const dir = resolve(dirArg || process.env.PW_CORPUS || '');
const manifestPath = join(dir, 'manifest.json');
if (!dirArg && !process.env.PW_CORPUS) {
  console.error('usage: node bench/corpus/verify-corpus.mjs <corpusDir>');
  process.exit(2);
}
if (!existsSync(manifestPath)) {
  console.error(`no manifest.json in ${dir}`);
  process.exit(2);
}
const { entries } = JSON.parse(readFileSync(manifestPath, 'utf8'));
const fmt = (n) =>
  n >= 1048576
    ? `${(n / 1048576).toFixed(1)} MB`
    : n >= 1024
      ? `${(n / 1024).toFixed(1)} KB`
      : `${n} B`;

const open = (data, password) =>
  pdfjs.getDocument({
    data: new Uint8Array(data),
    password,
    verbosity: 0,
    isEvalSupported: false,
    stopAtErrors: false,
    standardFontDataUrl:
      join(pdfjsRoot, 'standard_fonts').replace(/\\/g, '/') + '/',
    cMapUrl: join(pdfjsRoot, 'cmaps').replace(/\\/g, '/') + '/',
    cMapPacked: true,
  }).promise;

async function pageText(doc, i) {
  const page = await doc.getPage(i + 1);
  const tc = await page.getTextContent();
  return tc.items
    .map((it) => (it.str ?? '') + (it.hasEOL ? '\n' : ''))
    .join('');
}

const count = (hay, needle) => {
  let n = 0;
  for (
    let i = hay.indexOf(needle);
    i >= 0;
    i = hay.indexOf(needle, i + needle.length)
  )
    n++;
  return n;
};

async function check(e) {
  const errors = [];
  const notes = [];
  const x = e.expect || {};
  const p = join(dir, e.file);
  if (!existsSync(p)) return { errors: ['missing file'], notes };
  const bytes = readFileSync(p);
  if (statSync(p).size !== e.size)
    notes.push(`size changed (${e.size} -> ${bytes.length})`);
  if (x.magic) {
    const head = bytes.subarray(0, x.magic.length / 2).toString('hex');
    if (head !== x.magic.toLowerCase())
      errors.push(`magic ${head} != ${x.magic}`);
  }
  if (!e.file.toLowerCase().endsWith('.pdf') || x.notPdf) {
    if (!bytes.length && !x.empty) errors.push('empty file');
    return { errors, notes };
  }

  // Damaged files: report what pdf.js makes of them
  if (x.opens === false || x.opens === 'maybe') {
    try {
      const doc = await open(bytes);
      const t = await pageText(doc, 0).catch(() => '');
      notes.push(
        `pdf.js opens it: ${doc.numPages} page(s)${t ? ', text on p1' : ''}`
      );
      if (x.opens === false && x.strict) errors.push('expected pdf.js to fail');
      await doc.destroy();
    } catch (err) {
      notes.push(`pdf.js refuses: ${err.name}`);
    }
    return { errors, notes };
  }

  // Encryption
  let doc;
  if (e.password) {
    try {
      const d = await open(bytes);
      errors.push('opened without its password');
      await d.destroy();
    } catch (err) {
      if (err.name !== 'PasswordException')
        errors.push(
          `no-password open failed oddly: ${err.name} ${err.message}`
        );
    }
    try {
      const d = await open(bytes, 'wrong-password');
      errors.push('opened with a wrong password');
      await d.destroy();
    } catch {
      /* expected */
    }
  }
  try {
    doc = await open(bytes, e.password);
  } catch (err) {
    errors.push(`pdf.js cannot open: ${err.name} ${err.message}`);
    return { errors, notes };
  }
  try {
    if (x.encrypted) {
      try {
        await PDFDocument.load(bytes, { updateMetadata: false });
        errors.push('pdf-lib loaded it as unencrypted');
      } catch (err) {
        if (!/encrypt/i.test(err.message))
          errors.push(`pdf-lib: ${err.message}`);
      }
    }
    if (x.permissions) {
      const perms = await doc.getPermissions();
      if (!perms) errors.push('no permission restrictions found');
      else notes.push(`permissions flags: [${perms.join(',')}]`);
    }
    const wantPages = x.pages ?? e.pages;
    if (wantPages != null && doc.numPages !== wantPages)
      errors.push(`pages ${doc.numPages} != ${wantPages}`);
    if (x.pageLabels) {
      const labels = await doc.getPageLabels();
      if (JSON.stringify(labels) !== JSON.stringify(x.pageLabels))
        errors.push(`page labels ${JSON.stringify(labels)}`);
    }
    const n = doc.numPages;
    const resolvePages = (v) => (v === 'all' ? [...Array(n).keys()] : v || []);
    for (const i of resolvePages(x.noTextPages)) {
      const t = (await pageText(doc, i)).trim();
      if (t)
        errors.push(
          `page ${i + 1} should have no text, has "${t.slice(0, 40)}"`
        );
    }
    for (const i of resolvePages(x.textPages)) {
      const t = (await pageText(doc, i)).trim();
      if (!t) errors.push(`page ${i + 1} should have text`);
    }
    if (x.textCounts) {
      let all = '';
      for (let i = 0; i < n; i++) all += (await pageText(doc, i)) + '\n';
      const squashed = all.replace(/\s+/g, ' ');
      for (const [word, want] of Object.entries(x.textCounts)) {
        const got = Math.max(count(all, word), count(squashed, word));
        if (got !== want)
          errors.push(`"${word}" found ${got}x, expected ${want}`);
      }
    }
    if (x.textIncludes) {
      let all = '';
      for (let i = 0; i < n; i++) all += (await pageText(doc, i)) + '\n';
      const squashed = all.replace(/\s+/g, ' ');
      for (const word of x.textIncludes)
        if (!all.includes(word) && !squashed.includes(word))
          errors.push(`text "${word}" not found`);
    }
    if (x.outline) {
      const ol = await doc.getOutline();
      const total = (items) =>
        items.reduce((k, it) => k + 1 + total(it.items || []), 0);
      if (!ol?.length) errors.push('no outline');
      else if (typeof x.outline === 'number' && total(ol) < x.outline)
        errors.push(`outline has ${total(ol)} items, expected >= ${x.outline}`);
      else notes.push(`outline: ${total(ol)} items`);
    }
    if (x.attachments != null) {
      const att = (await doc.getAttachments()) || {};
      const k = Object.keys(att).length;
      if (k < x.attachments) errors.push(`attachments ${k} < ${x.attachments}`);
    }
    if (x.annotations != null || x.links != null || x.annotTypes) {
      let annots = 0;
      let links = 0;
      const types = new Set();
      for (let i = 0; i < Math.min(n, 400); i++) {
        const list = await (await doc.getPage(i + 1)).getAnnotations();
        for (const a of list) {
          types.add(a.subtype);
          if (a.subtype === 'Link') links++;
          else if (a.subtype !== 'Widget' && a.subtype !== 'Popup') annots++;
        }
      }
      if (x.annotations != null && annots < x.annotations)
        errors.push(`annotations ${annots} < ${x.annotations}`);
      if (x.links != null && links < x.links)
        errors.push(`links ${links} < ${x.links}`);
      for (const t of x.annotTypes || [])
        if (!types.has(t)) errors.push(`no ${t} annotation`);
    }
    if (x.fields != null) {
      const fo = (await doc.getFieldObjects()) || {};
      const k = Object.keys(fo).length;
      if (k < x.fields) errors.push(`fields ${k} < ${x.fields}`);
      else notes.push(`${k} fields`);
    }
    if (x.js) {
      const s = bytes.toString('latin1');
      if (!/\/JavaScript|\/JS\b/.test(s)) errors.push('no JavaScript found');
    }
    if (x.signatures != null) {
      const pd = await PDFDocument.load(bytes, {
        updateMetadata: false,
        ignoreEncryption: true,
      });
      let signed = 0;
      let empty = 0;
      for (const f of pd.getForm().getFields()) {
        const d = f.acroField.dict;
        if (d.lookup(PDFName.of('FT'))?.toString() !== '/Sig') continue;
        if (d.lookup(PDFName.of('V')) instanceof PDFDict) signed++;
        else empty++;
      }
      if (signed !== x.signatures)
        errors.push(`signatures ${signed} != ${x.signatures}`);
      if (x.emptySigFields != null && empty !== x.emptySigFields)
        errors.push(`empty signature fields ${empty} != ${x.emptySigFields}`);
    }
    if (x.sigIntegrity) {
      const got = signatureIntegrity(bytes);
      if (JSON.stringify(got) !== JSON.stringify(x.sigIntegrity))
        errors.push(
          `signature digests ${JSON.stringify(got)} != ${JSON.stringify(x.sigIntegrity)}`
        );
    }
    if (x.revisions) {
      const k = count(bytes.toString('latin1'), '%%EOF');
      if (k < x.revisions) errors.push(`revisions ${k} < ${x.revisions}`);
    }
    if (x.pdfLib !== false && !e.password) {
      try {
        await PDFDocument.load(bytes, {
          updateMetadata: false,
          ignoreEncryption: true,
          throwOnInvalidObject: false,
        });
      } catch (err) {
        notes.push(`pdf-lib cannot load: ${err.message.slice(0, 80)}`);
      }
    }
  } finally {
    await doc.destroy();
  }
  return { errors, notes };
}

/**
 * For each signature (in file order): does the SHA-256 of its byte range
 * match the messageDigest signed in its CMS? (Integrity only; no trust.)
 */
function signatureIntegrity(bytes) {
  const s = bytes.toString('latin1');
  const out = [];
  const re = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;
  let m;
  while ((m = re.exec(s))) {
    const [a, b, c2, d] = m.slice(1).map(Number);
    const signed = Buffer.concat([
      bytes.subarray(a, a + b),
      bytes.subarray(c2, c2 + d),
    ]);
    const hex = s.slice(a + b + 1, c2 - 1);
    const cms = hex.toLowerCase();
    const at = cms.indexOf('06092a864886f70d010904');
    const digest =
      at < 0
        ? null
        : cms.slice(at + 22).match(/^31(?:22|81..)0420([0-9a-f]{64})/)?.[1];
    out.push(
      !!digest && createHash('sha256').update(signed).digest('hex') === digest
    );
  }
  return out;
}

let failures = 0;
const bySection = new Map();
for (const e of entries) {
  if (only.length && !only.includes(e.section)) continue;
  let res;
  try {
    res = await check(e);
  } catch (err) {
    res = { errors: [`check crashed: ${err.message}`], notes: [] };
  }
  const { errors, notes } = res;
  const s = bySection.get(e.section) || { files: 0, size: 0, failed: 0 };
  s.files++;
  s.size += e.size;
  if (errors.length) {
    s.failed++;
    failures++;
    console.log(`FAIL ${e.file}\n  - ${errors.join('\n  - ')}`);
  } else if (process.env.VERBOSE)
    console.log(
      `ok   ${e.file}${notes.length ? ' (' + notes.join('; ') + ')' : ''}`
    );
  if (e.section === 'broken')
    console.log(`info ${e.file}: ${notes.join('; ')}`);
  bySection.set(e.section, s);
}
console.log('\nsection                 files      size  failed');
let tf = 0;
let ts = 0;
for (const [s, v] of bySection) {
  tf += v.files;
  ts += v.size;
  console.log(
    `${s.padEnd(22)} ${String(v.files).padStart(6)} ${fmt(v.size).padStart(9)} ${String(v.failed).padStart(7)}`
  );
}
console.log(
  `${'total'.padEnd(22)} ${String(tf).padStart(6)} ${fmt(ts).padStart(9)} ${String(failures).padStart(7)}`
);
process.exit(failures ? 1 : 0);
