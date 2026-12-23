/**
 * Scanned pages kept on disk while they're reviewed, in the app's own
 * private storage: a page is some 10 MB as it's kept, and hundreds of them
 * in memory took gigabytes, with the app frozen for up to a minute each
 * time the browser moved them out of it (#61).
 */

/** Smaller ones stay in memory */
const SMALL = 256 * 1024;
const FOLDER = 'scan-pages';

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
  let n = 0;
  let disposed = false;
  /** This scan's folder; anything there from before (a crash) goes first */
  let folder: Promise<FileSystemDirectoryHandle | null> | undefined;
  const open = async () => {
    try {
      const top = await root();
      await top.removeEntry(FOLDER, { recursive: true }).catch(() => {});
      return await top.getDirectoryHandle(FOLDER, { create: true });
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
        .then((top) => top.removeEntry(FOLDER, { recursive: true }))
        .catch(() => {});
    },
  };
}
