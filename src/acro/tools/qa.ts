/**
 * Checks for native tools, run in the app (app.html?qa=native) by the
 * benches and by hand from the console: window.paperwingQA.
 *
 *   coverage(id)  every visible control on the tool's page is mapped or
 *                 ignored by its spec, and every key the spec sets exists
 *   run(id, values?)  one run with the defaults (or these values) on a
 *                 sample document: what it made and said
 *
 * Loaded only when asked for: nothing of it is in the app otherwise.
 */
import { nativeSpec, nativeSpecs } from './registry';
import { ToolEngine } from './engine';
import {
  bentoSteps,
  coveredKeys,
  defaults,
  fieldsOf,
  loadsDoc,
  optionalKeys,
  type ToolSpec,
  type Values,
} from './spec';

export interface CoverageReport {
  id: string;
  /** Visible controls on the page the spec doesn't account for */
  uncovered: { key: string; label: string; type: string }[];
  /** Keys the spec sets (with its defaults) that aren't on the page */
  missing: string[];
  /** The page's controls without an id or name (can't be driven) */
  anonymous: { tag: string; type: string; label: string }[];
  error?: string;
}

async function sample(name = 'sample.pdf'): Promise<File> {
  const r = await fetch(`/_qa/${name}`);
  if (!r.ok) throw new Error(`No /_qa/${name}: copy a test PDF there`);
  return new File([await r.blob()], name, { type: 'application/pdf' });
}

function specOf(id: string): ToolSpec {
  const spec = nativeSpec(id);
  if (!spec) throw new Error(`No spec for ${id}`);
  return spec;
}

async function coverage(id: string, doc?: File): Promise<CoverageReport> {
  const spec = specOf(id);
  const report: CoverageReport = {
    id,
    uncovered: [],
    missing: [],
    anonymous: [],
  };
  let engine: ToolEngine | undefined;
  try {
    const file = doc ?? (loadsDoc(spec) ? await sample() : undefined);
    engine = await ToolEngine.open(`${id}.html`, file ? [file] : []);
    await new Promise((r) => setTimeout(r, 600));
    // The deciding values first, so the controls they bring are there
    const steps = bentoSteps(spec, defaults(spec));
    for (const s of steps.slice(0, -1)) await engine.set(s);
    const controls = await engine.controls();
    const covered = coveredKeys(spec);
    for (const c of controls) {
      if (!c.visible) continue;
      if (!c.key) {
        report.anonymous.push({ tag: c.tag, type: c.type, label: c.label });
        continue;
      }
      // ('#page-angle-*' in ignore: every control so named)
      const byPrefix = [...covered].some(
        (k) => k.endsWith('*') && c.key.startsWith(k.slice(0, -1))
      );
      if (!covered.has(c.key) && !byPrefix)
        report.uncovered.push({ key: c.key, label: c.label, type: c.type });
    }
    const wanted = [
      ...new Set([...steps.flatMap((s) => Object.keys(s)), spec.action.bento]),
    ];
    // (a field's optional controls may be absent: the web's missing
    // desktop boxes; '@@' keys may match nothing)
    const optional = new Set(optionalKeys(spec, defaults(spec)));
    report.missing = (await engine.missing(wanted)).filter(
      (k) => !optional.has(k)
    );
  } catch (err) {
    report.error = (err as Error).message;
  } finally {
    engine?.dispose();
  }
  return report;
}

async function run(id: string, values: Values = {}, doc?: File) {
  const spec = specOf(id);
  const all = { ...defaults(spec), ...values };
  const file = doc ?? (spec.input === 'none' ? undefined : await sample());
  // A file list holding the document gets it as its first row
  for (const f of fieldsOf(spec))
    if (f.kind === 'files' && f.includeDoc && file && !values[f.key])
      all[f.key] = [file];
  const engine = await ToolEngine.open(`${id}.html`, []);
  const started = performance.now();
  try {
    const result = await engine.perform(
      file && loadsDoc(spec) ? [file] : [],
      bentoSteps(spec, all),
      spec.action.bento,
      // (as the app runs it)
      {
        info: spec.info,
        before: spec.action.before,
        then: spec.action.then,
        status: spec.status,
        reveal: spec.reveal?.(all),
        optional: optionalKeys(spec, all),
        slow: spec.perPage ? [spec.perPage.nav] : undefined,
      }
    );
    return {
      id,
      ms: Math.round(performance.now() - started),
      files: result.files.map((f) => ({
        name: f.name,
        type: f.blob.type,
        size: f.blob.size,
      })),
      blobs: result.files.map((f) => f.blob),
      messages: result.messages,
      info: result.info ? result.info.length : 0,
    };
  } finally {
    engine.dispose();
  }
}

async function coverageAll(ids = nativeSpecs().map((s) => s.id)) {
  const out: CoverageReport[] = [];
  for (const id of ids) out.push(await coverage(id));
  return out;
}

const qa = { coverage, coverageAll, run, sample, specs: nativeSpecs };
(window as unknown as { paperwingQA: typeof qa }).paperwingQA = qa;
export default qa;
