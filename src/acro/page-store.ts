/**
 * Scanned pages kept on disk while they're reviewed, in the app's own
 * private storage: a page is some 10 MB as it's kept, and hundreds of them
 * in memory took gigabytes, with the app frozen for up to a minute each
 * time the browser moved them out of it (#61).
 */

/** Smaller ones stay in memory */
const SMALL = 256 * 1024;
const FOLDER = 'scan-pages';
/** The folders in use: a scan's pages may still be needed while the next one
 *  has begun (its dialog closes before its last page is cleaned up) */
const inUse = new Set<string>();

export interface PageStore {
  /** The same picture, on disk (or as it is, if it can't be written) */
  keep(picture: Blob): Promise<Blob>;
  /** The pages aren't needed any more */
  dispose(): Promise<void>;
}

export function createPageStore(
  root: () => Promise<FileSystemDirectoryHandle> = () =>
    navigator.storage.getDirectory()
): PageStore {
  const own = crypto.randomUUID();
  let n = 0;
  let disposed = false;
  /** This scan's own folder; what a crash left of others goes first */
  let folder: Promise<FileSystemDirectoryHandle | null> | undefined;
  const open = async () => {
    try {
      const top = await root();
      const all = await top.getDirectoryHandle(FOLDER, { create: true });
      inUse.add(own);
      // (TypeScript doesn't know a folder can be listed)
      const names = all as unknown as { keys(): AsyncIterable<string> };
      for await (const name of names.keys())
        if (!inUse.has(name))
          await all.removeEntry(name, { recursive: true }).catch(() => {});
      return await all.getDirectoryHandle(own, { create: true });
    } catch {
      return null;
    }
  };
  return {
    async keep(picture) {
      if (picture.size < SMALL || disposed) return picture;
      const dir = await (folder ??= open());
      if (!dir) return picture;
      const name = `page-${++n}`;
      try {
        const handle = await dir.getFileHandle(name, { create: true });
        const out = await handle.createWritable();
        try {
          await out.write(picture);
        } catch (err) {
          await out.abort().catch(() => {});
          throw err;
        }
        await out.close();
        const file = await handle.getFile();
        if (file.size !== picture.size) throw new Error('cut short');
        return file;
      } catch (err) {
        // (the disk is full, say: in memory, as far as that goes)
        console.warn('A scanned page is kept in memory', err);
        await dir.removeEntry(name).catch(() => {});
        return picture;
      }
    },
    async dispose() {
      disposed = true;
      if (!(await folder)) return;
      await root()
        .then((top) => top.getDirectoryHandle(FOLDER))
        .then((all) => all.removeEntry(own, { recursive: true }))
        .catch(() => {});
      inUse.delete(own);
    },
  };
}
