/**
 * A node of BentoPDF's Workflow Builder run on its own, in a tool page
 * loaded as an engine (engine.ts, 'acro:node'): batch actions' steps that
 * no tool page does (redacting text or an area, cropping by margins, pages
 * as images at a resolution) run the node's own code, here, away from the
 * workspace. Loaded only when asked (the nodes are a large module).
 */
import type { PDFData, SocketData } from '../js/workflow/types';

/** The nodes a batch step may run: ones that work on PDFs (the inputs and
 *  downloads are the batch's own) */
const NODES = new Set(['RedactNode', 'CropNode', 'PdfToImagesNode']);

export interface NodeFile {
  name: string;
  blob: Blob;
}

/**
 * Runs `type` on the files with these control values (each checked by the
 * node's own control spec, as a saved workflow's are); gives back the PDFs
 * it returns. What an output node downloads goes to the shell as any
 * download does (acro:download). What the node says of its progress goes
 * to `onProgress`.
 */
export async function runNode(
  type: string,
  controls: Record<string, unknown>,
  files: File[],
  onProgress?: (text: string, percent?: number) => void
): Promise<NodeFile[]> {
  if (!NODES.has(type)) throw new Error(`No step called ${type}`);
  const [{ nodeRegistry }, { loadPdfDocument }] = await Promise.all([
    import('../js/workflow/nodes/registry'),
    import('../js/utils/load-pdf-document.js'),
  ]);
  if (!Object.hasOwn(nodeRegistry, type))
    throw new Error(`No step called ${type}`);
  const node = nodeRegistry[type].factory();
  node.nodeType = type;
  node.onProgress = onProgress;
  for (const [key, value] of Object.entries(controls)) {
    const control = node.controls[key] as
      | { value?: unknown; setValue?: (v: unknown) => void }
      | undefined;
    if (!control?.setValue) continue;
    control.setValue(node.sanitizeControlValue(key, value));
  }
  const inputs: PDFData[] = [];
  for (const f of files) {
    const bytes = new Uint8Array(await f.arrayBuffer());
    inputs.push({
      type: 'pdf',
      document: await loadPdfDocument(bytes),
      bytes,
      filename: f.name,
    });
  }
  const out = (await node.data({ pdf: inputs })) as Record<string, SocketData>;
  const made: NodeFile[] = [];
  for (const data of Object.values(out)) {
    const items =
      data?.type === 'pdf'
        ? [data]
        : data?.type === 'multi-pdf'
          ? data.items
          : [];
    for (const p of items)
      made.push({
        name: p.filename,
        // (a copy: the node's bytes may be a view of a larger buffer)
        blob: new Blob([p.bytes.slice()], { type: 'application/pdf' }),
      });
  }
  return made;
}
