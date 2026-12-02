// The viewer's build-time patches (reskin/viewer-patches.ts) against the
// viewer that's installed: each one fits exactly once, nowhere does one fit
// only partly, and the patched files still parse. A viewer update that moves
// the code a patch replaces fails here (and the build stops: see
// reskin/vite-plugin-reskin.ts). What each patch fixes is checked in the
// desktop app (bench/check-viewer.mjs; docs/BUILDING.md, "Updating BentoPDF").
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { parseAst } from 'vite';
import { describe, expect, it } from 'vitest';
import { applyPatches } from '../../reskin/signer-patches';
import {
  VIEWER_PATCHES,
  viewerPatchesSkipped,
} from '../../reskin/viewer-patches';

const require = createRequire(import.meta.url);
const dist = dirname(require.resolve('bentopdf-viewer/package.json'));
const files = readdirSync(join(dist, 'dist'))
  .filter((f) => f.endsWith('.js'))
  .map((f) => ({
    name: f,
    code: readFileSync(join(dist, 'dist', f), 'utf8'),
  }));
const results = files.map((f) => ({
  ...f,
  ...applyPatches(f.code, VIEWER_PATCHES),
}));

/** String literals long enough to be code (the worker engine's source) */
function longStrings(node: unknown, found: string[] = []): string[] {
  if (Array.isArray(node)) node.forEach((n) => longStrings(n, found));
  else if (node && typeof node === 'object') {
    const n = node as { type?: string; value?: unknown };
    if (
      n.type === 'Literal' &&
      typeof n.value === 'string' &&
      n.value.length > 20000
    )
      found.push(n.value);
    for (const v of Object.values(node)) longStrings(v, found);
  }
  return found;
}

/** A string a patch's new code went into (its "\\n"s now newlines) */
const patchedInto = (source: string) =>
  VIEWER_PATCHES.some((p) =>
    p.edits.some(([, to]) => source.includes(to.split('\\n').join('\n')))
  );

describe('viewer patches', () => {
  it('finds the viewer', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const patch of VIEWER_PATCHES) {
    it(`"${patch.name}" fits the installed viewer, in one file`, () => {
      const where = results
        .filter((r) => r.applied.includes(patch.name))
        .map((r) => r.name);
      const partly = results
        .filter((r) => r.missed.includes(patch.name))
        .map((r) => r.name);
      expect({ where: where.length, partly }).toEqual({
        where: 1,
        partly: [],
      });
    });
  }

  it('the patched files still parse, and the worker source they hold', () => {
    let inner = 0;
    for (const r of results.filter((r) => r.applied.length)) {
      const ast = parseAst(r.code);
      // The worker engine's code is one long string (run as a Blob): those
      // a patch went into
      for (const source of longStrings(ast).filter(patchedInto)) {
        expect(() => parseAst(source), `${r.name}, worker`).not.toThrow();
        inner++;
      }
    }
    expect(inner).toBeGreaterThan(0);
  });

  it('the viewer still has what Paperwing finds in its page', () => {
    const all = files.map((f) => f.code).join('\n');
    // viewer.ts: the scroll area (wheel zoom, read aloud, presenting) and
    // the frame it prints from
    for (const s of ['bg-bg-app', 'title:"Print Document"'])
      expect(all.includes(s), s).toBe(true);
  });

  it('PAPERWING_VIEWER_PATCHES=0 leaves out all, _SKIP the ones named', () => {
    expect(viewerPatchesSkipped({ PAPERWING_VIEWER_PATCHES: '0' })).toEqual(
      VIEWER_PATCHES.map((p) => p.name)
    );
    expect(
      viewerPatchesSkipped({ PAPERWING_VIEWER_SKIP: 'font faces, tab spaces' })
    ).toEqual(['font faces', 'tab spaces']);
    expect(viewerPatchesSkipped({})).toEqual([]);
  });
});
