// @vitest-environment node
// Edit a PDF in many languages: Chrome-made PDFs (scripts/make-language-pdfs.mjs,
// a title and two paragraphs each) must read back as the text they were made
// from, and an edit to the first paragraph must change only that paragraph.
// Arabic, Hebrew, the Indic scripts, Thai, Lao, Khmer and Myanmar broke both
// ways (lost or extra spaces, repeated marks, neighbours rewritten).
//
// Runs when LANGUAGE_PDFS names the folder those PDFs were made in (the Tests
// workflow makes them with the Noto fonts); the edits are laid out with the
// system's own fonts, as in the app.
import { describe, expect, it } from 'vitest';
import {
  closeSync,
  existsSync,
  openSync,
  readFileSync,
  readSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import {
  createEngine,
  loadEditCore,
  modelOf,
  paragraphText,
} from './helpers/editcore-harness';
import type { ModelParagraph } from './helpers/editcore-harness';

const DIR = process.env.LANGUAGE_PDFS || '';
const LANGS: Record<string, [string, string, string, string]> =
  DIR && existsSync(join(DIR, 'langs.json'))
    ? JSON.parse(readFileSync(join(DIR, 'langs.json'), 'utf8'))
    : {};
// Known to fail where they're named (LANGUAGE_KNOWN="armenian:edit,…"): the
// check then passes while it fails, and fails once it's fixed
const KNOWN = new Set(
  (process.env.LANGUAGE_KNOWN || '').split(',').filter(Boolean)
);

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
const texts = (paras: ModelParagraph[]) =>
  paras
    .filter((p) => p.editable !== false)
    .slice()
    .sort((a, b) => b.box.top - a.box.top)
    .map((p) => norm(paragraphText(p)));

// --- the system's fonts, by family (name table, ID 1), read only when needed
// (LANGUAGE_FONTS: other folders, e.g. the Tests workflow's Linux fonts)
const FONT_DIRS = process.env.LANGUAGE_FONTS
  ? process.env.LANGUAGE_FONTS.split(/[;,]/)
  : {
      win32: [join(process.env.WINDIR || 'C:/Windows', 'Fonts')],
      darwin: ['/System/Library/Fonts', '/Library/Fonts'],
      linux: ['/usr/share/fonts', '/usr/local/share/fonts'],
    }[process.platform as 'win32' | 'darwin' | 'linux'] || [];

// every face's family (a .ttc holds several: Noto Sans CJK JP, KR, SC, …)
function familiesOf(file: string): string[] {
  const fd = openSync(file, 'r');
  const out: string[] = [];
  try {
    const read = (pos: number, len: number) => {
      const b = Buffer.alloc(len);
      readSync(fd, b, 0, len, pos);
      return b;
    };
    let faces = [0];
    if (read(0, 4).toString('latin1') === 'ttcf') {
      const n = read(8, 4).readUInt32BE(0);
      const offs = read(12, 4 * n);
      faces = Array.from({ length: n }, (_, i) => offs.readUInt32BE(i * 4));
    }
    for (const off of faces) {
      const n = read(off + 4, 2).readUInt16BE(0);
      const dir = read(off + 12, n * 16);
      for (let i = 0; i < n; i++) {
        if (dir.toString('latin1', i * 16, i * 16 + 4) !== 'name') continue;
        const at = dir.readUInt32BE(i * 16 + 8),
          len = dir.readUInt32BE(i * 16 + 12);
        const t = read(at, Math.min(len, 65536));
        const count = t.readUInt16BE(2),
          strings = t.readUInt16BE(4);
        for (let k = 0; k < count; k++) {
          const r = 6 + k * 12;
          const platform = t.readUInt16BE(r),
            nameId = t.readUInt16BE(r + 6);
          if (nameId !== 1 || (platform !== 3 && platform !== 0)) continue;
          const l = t.readUInt16BE(r + 8),
            o = strings + t.readUInt16BE(r + 10);
          out.push(
            t
              .subarray(o, o + l)
              .swap16()
              .toString('utf16le')
          );
          break;
        }
      }
    }
  } catch {
    // not a font we can read
  } finally {
    closeSync(fd);
  }
  return out;
}

function systemFonts(): Map<string, string> {
  const out = new Map<string, string>();
  const walk = (d: string, depth: number) => {
    let names: string[];
    try {
      names = readdirSync(d);
    } catch {
      return;
    }
    for (const nm of names) {
      const p = join(d, nm);
      if (/\.(ttf|otf|ttc)$/i.test(nm)) {
        if (
          /bold|italic|light|black|thin|medium|semi|condensed|narrow|display|mono/i.test(
            nm
          )
        )
          continue;
        for (const fam of familiesOf(p)) if (!out.has(fam)) out.set(fam, p);
      } else if (depth < 4 && !nm.includes('.')) {
        try {
          if (statSync(p).isDirectory()) walk(p, depth + 1);
        } catch {
          // unreadable: skip it
        }
      }
    }
  };
  for (const d of FONT_DIRS) walk(d, 0);
  return out;
}

describe.skipIf(!Object.keys(LANGS).length)(
  'Edit a PDF in many languages',
  async () => {
    const core = await loadEditCore();
    const { PdfEngine } =
      (await import('../js/editcore/core.js')) as unknown as {
        PdfEngine: { localFonts: Map<string, Uint8Array> };
      };
    const fonts = systemFonts();
    const loadFor = (text: string) => {
      const cps = [...new Set([...text].map((c) => c.codePointAt(0)!))];
      for (const fam of core.scriptFallbackFamilies(cps)) {
        const file = fonts.get(fam);
        if (!file || PdfEngine.localFonts.has(fam)) continue;
        PdfEngine.localFonts.set(fam, new Uint8Array(readFileSync(file)));
        return;
      }
    };

    for (const [name, [, title, p1, p2]] of Object.entries(LANGS)) {
      (KNOWN.has(name + ':read') ? it.fails : it)(
        `${name}: reads back as written`,
        async () => {
          const engine = await createEngine();
          const model = modelOf(
            engine,
            new Uint8Array(readFileSync(join(DIR, name + '.pdf')))
          );
          expect(texts(model)).toEqual([title, p1, p2].map(norm));
        }
      );

      (KNOWN.has(name + ':edit') ? it.fails : it)(
        `${name}: an edit changes only its paragraph`,
        async () => {
          loadFor(title + p1 + p2);
          const engine = await createEngine();
          const model = modelOf(
            engine,
            new Uint8Array(readFileSync(join(DIR, name + '.pdf')))
          );
          const target = model
            .filter((p) => p.editable !== false)
            .sort((a, b) => b.box.top - a.box.top)[1];
          // its first word (scripts without spaces: by the system's word breaks)
          const seg = new Intl.Segmenter(undefined, { granularity: 'word' });
          const word = [...seg.segment(norm(p1))].find(
            (x) => x.isWordLike
          )!.segment;
          const run = {
            ...target.runs[0],
            text: paragraphText(target) + ' ' + word,
            sourceIndex: 0,
          };
          expect(
            engine.commitParagraph(target.id, [run], target.format)
          ).toBeTruthy();
          const saved = await engine.saveSpliced();
          expect(saved).toBeTruthy();
          if (process.env.LANGUAGE_PDFS_OUT)
            writeFileSync(
              join(process.env.LANGUAGE_PDFS_OUT, name + '.pdf'),
              saved!
            );
          const after = modelOf(await createEngine(), saved!);
          expect(texts(after)).toEqual([title, p1 + ' ' + word, p2].map(norm));
        }
      );
    }
  }
);
