/**
 * What a batch action's files are called, and where they go: Acrobat's
 * "Add to original file names" (before and after), a new extension for a
 * file saved as another type, and no two files of one run given the same
 * name in the same folder.
 */

/** The name without its extension, and the extension (with its dot) */
export function splitName(name: string): { base: string; ext: string } {
  const dot = name.lastIndexOf('.');
  const ext = dot > 0 ? name.slice(dot) : '';
  // (an extension is a short run of letters and digits: "v1.2 draft" has none)
  return /^\.[A-Za-z0-9]{1,8}$/.test(ext)
    ? { base: name.slice(0, dot), ext }
    : { base: name, ext: '' };
}

/** A name the file systems take: no slashes, colons, control characters,
 *  or dots and spaces at the ends (Windows drops them) */
export function cleanName(name: string): string {
  const clean = name
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 180);
  // (Windows' reserved names)
  return /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(clean)
    ? `_${clean}`
    : clean;
}

/**
 * The name a made file is saved under: the original's base name (or the
 * name the step gave it, when one file became several), the prefix and
 * suffix added, and the made file's own extension.
 */
export function outputName(
  original: string,
  made: string,
  naming: { prefix: string; suffix: string },
  /** One file became several (Split): each keeps the name the step gave */
  several = false
): string {
  const ext = splitName(made).ext || splitName(original).ext || '.pdf';
  const own = splitName(original).base;
  const base = several ? partName(own, splitName(made).base) : own;
  return (
    cleanName(`${naming.prefix}${base}${naming.suffix}${ext.toLowerCase()}`) ||
    `file${ext.toLowerCase()}`
  );
}

/** A part of a file that became several: the step's name for it, with
 *  the original's in front when it hasn't got it ("page-1" from Report is
 *  "Report_page-1"), so the parts of two files never take one name */
export function partName(original: string, part: string): string {
  return !part || part.toLowerCase().startsWith(original.toLowerCase())
    ? part || original
    : `${original}_${part}`;
}

/** "Report.pdf" → "Report (2).pdf", the k-th name tried */
export function numbered(name: string, k: number): string {
  if (k <= 1) return name;
  const { base, ext } = splitName(name);
  return `${base} (${k})${ext}`;
}

/** A path to compare: one kind of slash, no slash at the end, any case
 *  (Windows' and macOS's disks ignore case; on Linux two names differing
 *  only in case are taken as one, which only ever adds a number) */
export function pathKey(path: string): string {
  return path.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

/**
 * The names given in one run, by folder, so two files of the run never get
 * the same name (two "Report.pdf" from different folders saved in one):
 * with "Replace files" on, the second would replace the first. Nor the
 * name of a file the run processes (Report.docx made into Report.pdf
 * beside a Report.pdf still waiting its turn): only a file's own original
 * may be saved over, and only when `keep` says it may.
 */
export class RunNames {
  private used = new Map<string, Set<string>>();
  private inputs: Set<string>;

  constructor(inputs: string[] = []) {
    this.inputs = new Set(inputs.map(pathKey));
  }

  /** A name for a file in this folder not given before in this run */
  claim(folder: string, name: string, keep?: string): string {
    const key = pathKey(folder);
    let names = this.used.get(key);
    if (!names) this.used.set(key, (names = new Set()));
    const own = keep ? pathKey(keep) : null;
    for (let k = 1; ; k++) {
      const candidate = numbered(name, k);
      const lower = candidate.toLowerCase();
      const at = `${key}/${lower}`;
      if (names.has(lower) || (this.inputs.has(at) && at !== own)) continue;
      names.add(lower);
      return candidate;
    }
  }
}

/** The folder a desktop path is in ('' for a bare name) */
export function folderOf(path: string): string {
  const i = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
  return i > 0 ? path.slice(0, i) : i === 0 ? path.slice(0, 1) : '';
}

/** The last part of a path */
export function baseName(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

/**
 * Whether a run may replace files, and what to ask first (never silently):
 * "replace" when it saves over the originals themselves (same folder, the
 * names unchanged), "maybe" when a file of the same name may be there.
 */
export function overwriteRisk(output: {
  saveTo: string;
  prefix: string;
  suffix: string;
  overwrite: boolean;
}): 'none' | 'maybe' | 'originals' {
  if (!output.overwrite || output.saveTo === 'tabs') return 'none';
  if (output.saveTo === 'same' && !output.prefix && !output.suffix)
    return 'originals';
  return 'maybe';
}

/** Bytes as a file's contents, without a copy when they're a whole buffer
 *  of their own (as the desktop bridge gives them) */
export function wholeBuffer(u: Uint8Array): ArrayBuffer {
  return u.byteOffset === 0 &&
    u.byteLength === u.buffer.byteLength &&
    u.buffer instanceof ArrayBuffer
    ? u.buffer
    : u.slice().buffer;
}
