/**
 * Shared bits for the corpus generator: the libraries (from the repo's
 * node_modules), a seeded random source, fixed dates, the manifest every
 * section adds its files to, and small file helpers.
 */
import { mkdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const here = dirname(fileURLToPath(import.meta.url));
/** The repo root (the folder with the web app's package.json) */
export const repoRoot = resolve(here, '../../../..');
export const require = createRequire(join(repoRoot, 'package.json'));

export const PDFLib = require('pdf-lib');
export const fontkit = require('@pdf-lib/fontkit');
export const forge = require('node-forge');
export const { PNG } = require('pngjs');

/** Every generated file's "now": documents look dated, and reruns match */
export const FIXED_DATE = new Date(Date.UTC(2026, 0, 5, 9, 30, 0));

/** Mulberry32: small, fast and deterministic */
export function rng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.int = (lo, hi) => lo + Math.floor(next() * (hi - lo + 1));
  next.pick = (arr) => arr[Math.floor(next() * arr.length)];
  next.shuffle = (arr) => {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  return next;
}

/**
 * The manifest: one entry per generated file, written out as manifest.json
 * (read by verify-corpus.mjs) and INDEX.md.
 *
 * entry = { file, section, desc, tools: [], password?, ownerPassword?,
 *           expect: { pages, opens, encrypted, signatures, fields,
 *                     noTextPages, textPages, outline, attachments,
 *                     annotations, links, textCounts, js, ... } }
 */
export class Corpus {
  constructor(outDir) {
    this.outDir = resolve(outDir);
    this.entries = [];
  }

  path(rel) {
    const p = join(this.outDir, rel);
    mkdirSync(dirname(p), { recursive: true });
    return p;
  }

  /** Writes bytes to rel and records the entry */
  write(rel, bytes, meta = {}) {
    const p = this.path(rel);
    writeFileSync(p, bytes);
    this.add(rel, meta);
    return p;
  }

  add(rel, meta = {}) {
    const p = join(this.outDir, rel);
    const entry = {
      file: relative(this.outDir, p).replace(/\\/g, '/'),
      section: rel.split(/[\\/]/)[0],
      desc: '',
      tools: [],
      expect: {},
      ...meta,
      size: statSync(p).size,
    };
    this.entries = this.entries.filter((e) => e.file !== entry.file);
    this.entries.push(entry);
    return entry;
  }
}

export const log = (...a) => console.log('[corpus]', ...a);

/** Bytes of a latin-1 string */
export const latin1 = (s) => Buffer.from(s, 'latin1');

/** pdf-lib doc with fixed metadata so reruns produce the same bytes */
export async function newDoc(meta = {}) {
  const { PDFDocument } = PDFLib;
  const doc = await PDFDocument.create({ updateMetadata: false });
  stampMeta(doc, meta);
  return doc;
}

export function stampMeta(doc, meta = {}) {
  doc.setProducer(meta.producer || 'Paperwing test corpus (pdf-lib)');
  doc.setCreator(meta.creator || 'Paperwing test corpus generator');
  doc.setCreationDate(meta.date || FIXED_DATE);
  doc.setModificationDate(meta.date || FIXED_DATE);
  if (meta.title) doc.setTitle(meta.title, { showInWindowTitleBar: true });
  if (meta.author) doc.setAuthor(meta.author);
  if (meta.subject) doc.setSubject(meta.subject);
  if (meta.keywords)
    doc.setKeywords(
      Array.isArray(meta.keywords)
        ? meta.keywords
        : meta.keywords.split(/[,;]\s*/)
    );
}

/** Page sizes in points */
export const SIZES = {
  Letter: [612, 792],
  Legal: [612, 1008],
  Tabloid: [792, 1224],
  A3: [841.89, 1190.55],
  A4: [595.28, 841.89],
  A5: [419.53, 595.28],
  B5: [498.9, 708.66],
  Executive: [522, 756],
};

export const fmtSize = (n) =>
  n >= 1048576
    ? `${(n / 1048576).toFixed(1)} MB`
    : n >= 1024
      ? `${(n / 1024).toFixed(1)} KB`
      : `${n} B`;
