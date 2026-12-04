// The PDF viewer (bentopdf-viewer) carries its own copy of the engine's
// JavaScript glue, which calls the engine's functions by their minified
// export names ("gp" for EPDF_GetPageSizeByIndexNormalized, …). Those names
// follow the order in which the engine's code first uses each function, so a
// patch to the engine can shift them all, and the viewer then calls the wrong
// functions (documents don't open). This renames a freshly built engine's
// exports back to the names in the reference glue and puts that glue in the
// package, so the engine and every copy of its glue agree again.
//   node scripts/engine-keep-exports.mjs <package-dir> <reference-editcore.js> [viewer-glue.js …]
// Fails when the two builds don't export the same functions, or when a viewer
// glue given doesn't match the reference.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const [dir, refPath, ...viewerGlues] = process.argv.slice(2);
if (!dir || !refPath) {
  console.error(
    'usage: engine-keep-exports.mjs <package-dir> <reference-editcore.js> [viewer-glue.js …]'
  );
  process.exit(2);
}

/** identifier (Module["_X"] or a glue variable) → minified export name */
export function exportNames(js) {
  const m = new Map();
  const re =
    /(?:Module\["([\w$]+)"\]|\b([\w$]+))\s*=\s*wasmExports\["([\w$]+)"\]/g;
  for (const x of js.matchAll(re)) m.set(x[1] || x[2], x[3]);
  return m;
}

const fail = (msg) => {
  console.error('engine-keep-exports: ' + msg);
  process.exit(1);
};

const refJs = readFileSync(refPath, 'utf8');
const ref = exportNames(refJs);
const built = exportNames(readFileSync(join(dir, 'editcore.js'), 'utf8'));
if (!ref.size) fail('no exports found in ' + refPath);

for (const g of viewerGlues) {
  const v = exportNames(readFileSync(g, 'utf8'));
  const off = [...v].filter(([k, n]) => ref.get(k) !== n);
  if (!v.size || off.length)
    fail(
      `${g} doesn't match the reference glue (${off.length} names differ, e.g. ${off.slice(0, 3).join(' ')})`
    );
}

const onlyRef = [...ref.keys()].filter((k) => !built.has(k));
const onlyBuilt = [...built.keys()].filter((k) => !ref.has(k));
if (onlyRef.length || onlyBuilt.length)
  fail(
    `the builds export different functions (only in the reference: ${onlyRef.slice(0, 5)}; only in the new build: ${onlyBuilt.slice(0, 5)})`
  );

const rename = new Map();
for (const [k, n] of built) rename.set(n, ref.get(k));

// --- rewrite the wasm's export section
const wasm = readFileSync(join(dir, 'editcore.wasm'));
const leb = (buf, pos) => {
  let v = 0,
    shift = 0,
    b;
  do {
    b = buf[pos++];
    v |= (b & 0x7f) << shift;
    shift += 7;
  } while (b & 0x80);
  return [v >>> 0, pos];
};
const encLeb = (v) => {
  const out = [];
  do {
    let b = v & 0x7f;
    v >>>= 7;
    if (v) b |= 0x80;
    out.push(b);
  } while (v);
  return Buffer.from(out);
};
if (wasm.readUInt32LE(0) !== 0x6d736100) fail('not a wasm file');
const parts = [wasm.subarray(0, 8)];
let pos = 8,
  seen = 0;
while (pos < wasm.length) {
  const id = wasm[pos];
  const [size, body] = leb(wasm, pos + 1);
  const end = body + size;
  if (id !== 7) {
    parts.push(wasm.subarray(pos, end));
  } else {
    let p = body;
    let count;
    [count, p] = leb(wasm, p);
    const out = [encLeb(count)];
    for (let i = 0; i < count; i++) {
      let len;
      [len, p] = leb(wasm, p);
      const name = wasm.toString('utf8', p, p + len);
      p += len;
      const kind = wasm[p++];
      let idx;
      [idx, p] = leb(wasm, p);
      const to = rename.get(name);
      if (to === undefined) fail(`export "${name}" isn't used by the glue`);
      const nb = Buffer.from(to, 'utf8');
      out.push(encLeb(nb.length), nb, Buffer.from([kind]), encLeb(idx));
      seen++;
    }
    const sec = Buffer.concat(out);
    parts.push(Buffer.from([7]), encLeb(sec.length), sec);
  }
  pos = end;
}
if (seen !== rename.size)
  fail(`renamed ${seen} exports, the glue has ${rename.size}`);
writeFileSync(join(dir, 'editcore.wasm'), Buffer.concat(parts));
writeFileSync(join(dir, 'editcore.js'), refJs);
const moved = [...rename].filter(([a, b]) => a !== b).length;
console.log(
  `engine-keep-exports: ${seen} exports, ${moved} renamed to the viewer's names`
);
