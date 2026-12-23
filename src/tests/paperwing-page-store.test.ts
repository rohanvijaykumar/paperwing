import { describe, expect, it, vi } from 'vitest';
import { createPageStore } from '../acro/page-store';

/** A stand-in for the browser's private storage */
function disk({ full = false } = {}) {
  const files = new Map<string, Blob>();
  let made = 0;
  const folder = {
    getFileHandle: async (name: string) => ({
      createWritable: async () => {
        const parts: Blob[] = [];
        return {
          write: async (b: Blob) => {
            if (full) throw new DOMException('full', 'QuotaExceededError');
            parts.push(b);
          },
          abort: async (): Promise<void> => {},
          close: async (): Promise<void> =>
            void files.set(name, new Blob(parts)),
        };
      },
      getFile: async () => files.get(name)!,
    }),
    removeEntry: async (name: string): Promise<void> => void files.delete(name),
  };
  const root = {
    removeEntry: vi.fn(async () => files.clear()),
    getDirectoryHandle: async () => (made++, folder),
  };
  return {
    files,
    root,
    made: () => made,
    open: async () => root as unknown as FileSystemDirectoryHandle,
  };
}
const page = (n: number) => new Blob([new Uint8Array(300_000).fill(n)]);

describe('scanned pages kept on disk', () => {
  it('gives each page back from disk, and clears up after itself', async () => {
    const d = disk();
    const store = createPageStore(d.open);
    const [a, b] = await Promise.all([
      store.keep(page(1)),
      store.keep(page(2)),
    ]);
    expect(d.made()).toBe(1);
    expect(d.files.size).toBe(2);
    expect([...d.files.values()]).toContain(a);
    expect(new Uint8Array(await b.arrayBuffer())[0]).toBe(2);
    await store.dispose();
    expect(d.files.size).toBe(0);
  });

  it('clears what a crash left before the first page', async () => {
    const d = disk();
    d.files.set('page-1', page(9));
    await createPageStore(d.open).keep(page(1));
    expect(d.files.size).toBe(1);
  });

  it('keeps small pictures as they are', async () => {
    const d = disk();
    const small = new Blob(['x']);
    expect(await createPageStore(d.open).keep(small)).toBe(small);
    expect(d.made()).toBe(0);
  });

  it('keeps a page in memory when the disk is full, or there is none', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const p = page(1);
    const d = disk({ full: true });
    expect(await createPageStore(d.open).keep(p)).toBe(p);
    expect(d.files.size).toBe(0);
    const none = createPageStore(async () => {
      throw new DOMException('no', 'SecurityError');
    });
    expect(await none.keep(p)).toBe(p);
    await none.dispose();
  });
});
