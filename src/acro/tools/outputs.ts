/**
 * What a tool's hidden page made, sorted: PDFs (and the PDFs inside a ZIP
 * of them, as BentoPDF zips several results) and the other files. Used by
 * the native tools (app.ts) and batch actions' steps.
 */
import type { EngineFile } from './engine';

const isPdf = (f: { name: string; type?: string }) =>
  f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/** A file a tool made, by what it is: PDFs and the files inside a ZIP of
 *  them (BentoPDF zips several results) */
export async function toolOutputs(
  files: EngineFile[]
): Promise<{ pdfs: EngineFile[]; others: EngineFile[] }> {
  const pdfs: EngineFile[] = [];
  const others: EngineFile[] = [];
  for (const f of files) {
    if (isPdf({ name: f.name, type: f.blob.type })) {
      pdfs.push(f);
      continue;
    }
    if (/\.zip$/i.test(f.name) || f.blob.type === 'application/zip') {
      try {
        const { default: JSZip } = await import('jszip');
        const zip = await JSZip.loadAsync(await f.blob.arrayBuffer());
        const inside = Object.values(zip.files).filter((x) => !x.dir);
        // Only a ZIP of PDFs is unpacked (anything else stays a ZIP, as
        // BentoPDF gives it)
        if (inside.length && inside.every((x) => /\.pdf$/i.test(x.name))) {
          for (const x of inside)
            pdfs.push({
              name: x.name.split('/').pop() || x.name,
              blob: new Blob([await x.async('arraybuffer')], {
                type: 'application/pdf',
              }),
            });
          continue;
        }
      } catch (err) {
        console.error(err);
      }
    }
    others.push(f);
  }
  return { pdfs, others };
}

/** A ZIP with just one file in it (Linearize on the open document alone)
 *  is that file: no archive to unpack for one PDF */
export async function unwrapLone(files: EngineFile[]): Promise<EngineFile[]> {
  if (files.length !== 1) return files;
  const [f] = files;
  if (!/\.zip$/i.test(f.name) && f.blob.type !== 'application/zip')
    return files;
  try {
    const { default: JSZip } = await import('jszip');
    const zip = await JSZip.loadAsync(await f.blob.arrayBuffer());
    const inside = Object.values(zip.files).filter((x) => !x.dir);
    if (inside.length !== 1) return files;
    const name = inside[0].name.split('/').pop() || inside[0].name;
    const type = /\.pdf$/i.test(name) ? 'application/pdf' : '';
    return [
      {
        name,
        blob: new Blob([await inside[0].async('arraybuffer')], { type }),
      },
    ];
  } catch (err) {
    console.error(err);
    return files;
  }
}
