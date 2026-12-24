/**
 * Documents to and from the desktop shell (desktop/pieces.cjs): a small one
 * goes as one message; a large one a piece at a time, so it's never held in
 * memory several times over.
 */
import type { DesktopBridge, DiskContents, Handed } from './desktop';

/** Larger than this goes in pieces (as in desktop/main.cjs) */
export const LARGE_BYTES = 64 * 1024 * 1024;
const PIECE_BYTES = 32 * 1024 * 1024;
/** A larger file fits neither in a buffer nor in the PDF engine's memory */
export const MAX_OPEN_BYTES = 2 ** 31 - 2 ** 21;

/** A PDF of more than 2 GB */
export class TooLarge extends Error {
  constructor() {
    super('This file is larger than 2 GB');
    this.name = 'TooLarge';
  }
}

type Contents = Blob | ArrayBuffer | Uint8Array;

/** SHA-256 of contents that were hashed on their way through the shell */
const hashes = new WeakMap<object, string>();

const sizeOf = (c: Contents) => (c instanceof Blob ? c.size : c.byteLength);

/** Bytes `at` to `end`, as a copy of their own (a view would take all of
 *  the buffer it's on along with it) */
async function part(
  c: Contents,
  at: number,
  end: number
): Promise<Uint8Array<ArrayBuffer>> {
  if (c instanceof Blob)
    return new Uint8Array(await c.slice(at, end).arrayBuffer());
  return new Uint8Array(c.slice(at, end));
}

const hex = (digest: ArrayBuffer) =>
  Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');

/** SHA-256 of a file's contents; undefined if it can't be read */
export async function fingerprint(
  data: Blob | ArrayBuffer | Uint8Array<ArrayBuffer>
): Promise<string | undefined> {
  const known = hashes.get(data);
  if (known) return known;
  try {
    return hex(
      await crypto.subtle.digest(
        'SHA-256',
        data instanceof Blob ? await data.arrayBuffer() : data
      )
    );
  } catch {
    return undefined;
  }
}

/** A file the shell read: its contents (they may come in pieces) */
export async function fromDisk(
  desktop: Pick<DesktopBridge, 'pieces'>,
  data: DiskContents,
  name = ''
): Promise<File> {
  const type = 'application/pdf';
  if (data instanceof Uint8Array)
    return new File([new Uint8Array(data)], name, { type });
  const pieces = desktop.pieces;
  if (!pieces) throw new Error('This file is too large to open');
  let hash: string | null;
  const parts: Blob[] = [];
  try {
    if (data.size > MAX_OPEN_BYTES) throw new TooLarge();
    for (let at = 0; at < data.size; at += PIECE_BYTES) {
      const piece = await pieces.read(
        data.id,
        at,
        Math.min(PIECE_BYTES, data.size - at)
      );
      if (!piece) throw new Error('The file changed while it was being read');
      parts.push(new Blob([new Uint8Array(piece)]));
    }
  } finally {
    hash = await pieces.closeFile(data.id).catch((): null => null);
  }
  const file = new File(parts, name, { type });
  if (hash) hashes.set(file, hash);
  return file;
}

/**
 * Hands a document's contents to the shell: `use` gets what its calls take
 * (writeFile, saveAs, …) and the contents' SHA-256.
 */
export async function handOver<T>(
  desktop: Pick<DesktopBridge, 'pieces'>,
  contents: Contents,
  use: (data: Handed, hash: Promise<string | undefined>) => Promise<T>
): Promise<T> {
  const size = sizeOf(contents);
  const pieces = desktop.pieces;
  if (size <= LARGE_BYTES || !pieces) {
    const bytes = ArrayBuffer.isView(contents)
      ? contents
      : new Uint8Array(
          contents instanceof Blob ? await contents.arrayBuffer() : contents
        );
    return use(bytes, fingerprint(bytes as Uint8Array<ArrayBuffer>));
  }
  const id = await pieces.begin();
  if (!id) throw new Error('[save:failed]');
  return sent(pieces, id, contents, (hash) =>
    use({ staged: id }, Promise.resolve(hash))
  );
}

/** Puts the contents, a piece at a time, in the file `id`; once `use` is
 *  done with it, it goes */
async function sent<T>(
  pieces: NonNullable<DesktopBridge['pieces']>,
  id: string,
  contents: Contents,
  use: (hash: string) => Promise<T>
): Promise<T> {
  const size = sizeOf(contents);
  try {
    for (let at = 0; at < size; at += PIECE_BYTES)
      if (
        !(await pieces.add(
          id,
          await part(contents, at, Math.min(size, at + PIECE_BYTES))
        ))
      )
        throw new Error('[save:failed] the document was cut short');
    const whole = await pieces.end(id);
    if (!whole || whole.size !== size)
      throw new Error('[save:failed] the document was cut short');
    return await use(whole.hash);
  } finally {
    void pieces.drop(id).catch((): void => undefined);
  }
}

export interface SavedFile {
  path: string;
  name: string;
  /** SHA-256 of what was saved */
  hash: Promise<string | undefined>;
  /** Save As asked where */
  picked: boolean;
}

/** Saves a document to `path`, or, without one (or if Paperwing may not
 *  write there), where Save As says; null: cancelled there */
export async function saveTo(
  desktop: DesktopBridge,
  contents: Contents,
  to: {
    path?: string;
    name: string;
    near?: string;
    /** A large document is being written: it takes a while */
    writing?: (name: string) => void;
  }
): Promise<SavedFile | null> {
  const { pieces, pickSave } = desktop;
  if (sizeOf(contents) <= LARGE_BYTES || !pieces || !pickSave)
    return handOver(desktop, contents, async (data, hash) => {
      if (to.path && (await desktop.writeFile(to.path, data)))
        return { path: to.path, name: to.name, hash, picked: false };
      const saved = await desktop.saveAs(to.name, data, to.near);
      return saved && { ...saved, hash, picked: true };
    });
  // Written once, beside the file it becomes: where that is comes first
  let file = to.path ? { path: to.path, name: to.name } : null;
  let id = file && (await pieces.begin(file.path));
  const picked = !id;
  if (!id) {
    file = await pickSave(to.name, to.near);
    if (!file) return null;
    id = await pieces.begin(file.path);
  }
  if (!file || !id) throw new Error('[save:failed]');
  const { path, name } = file;
  const staged = id;
  to.writing?.(name);
  return sent(pieces, staged, contents, async (hash) => {
    if (!(await desktop.writeFile(path, { staged })))
      throw new Error('[save:failed]');
    return { path, name, hash: Promise.resolve(hash), picked };
  });
}

/** Whether `marker` is anywhere in the contents (read a part at a time) */
export async function contains(
  contents: Contents,
  marker: string,
  step = PIECE_BYTES
): Promise<boolean> {
  const want = [...marker].map((c) => c.charCodeAt(0));
  const size = sizeOf(contents);
  for (let at = 0; at < size; at += step) {
    // (one that lies across two parts is found in the first)
    const end = Math.min(size, at + step + want.length - 1);
    const bytes = ArrayBuffer.isView(contents)
      ? contents.subarray(at, end)
      : contents instanceof Blob
        ? await part(contents, at, end)
        : new Uint8Array(contents, at, end - at);
    next: for (
      let i = bytes.indexOf(want[0]);
      i >= 0;
      i = bytes.indexOf(want[0], i + 1)
    ) {
      for (let k = 1; k < want.length; k++)
        if (bytes[i + k] !== want[k]) continue next;
      return true;
    }
  }
  return false;
}

/** An array's bytes as a buffer: its own when it fills it (a copy of a very
 *  large file is hundreds of MB more) */
export function ownBuffer(bytes: Uint8Array): ArrayBuffer {
  return (
    bytes.byteLength === bytes.buffer.byteLength
      ? bytes.buffer
      : bytes.slice().buffer
  ) as ArrayBuffer;
}
