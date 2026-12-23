import { describe, expect, it, vi } from 'vitest';
import { createPageStore } from '../acro/page-store';

/** A stand-in for the browser's private storage: one folder (scan-pages)
 *  with a folder for each scan */
function disk({ full = false } = {}) {
  const scans = new Map<string, Map<string, Blob>>();
  let made = 0;
  const scan = (files: Map<string, Blob>) => ({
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
  });
  const all = {
    async *keys() {
      yield* [...scans.keys()];
    },
    removeEntry: async (name: string): Promise<void> => void scans.delete(name),
    getDirectoryHandle: async (name: string) => {
      if (!scans.has(name)) {
        made++;
        scans.set(name, new Map());
      }
      return scan(scans.get(name)!);
    },
  };
  return {
    scans,
    files: () => [...scans.values()].flatMap((f) => [...f.values()]),
    made: () => made,
    open: async () =>
      ({
        getDirectoryHandle: async () => all,
      }) as unknown as FileSystemDirectoryHandle,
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
    expect(d.files().length).toBe(2);
    expect(d.files()).toContain(a);
    expect(new Uint8Array(await b.arrayBuffer())[0]).toBe(2);
    await store.dispose();
    expect(d.files().length).toBe(0);
  });

  it('clears what a crash left before the first page', async () => {
    const d = disk();
    d.scans.set('of a crash', new Map([['page-1', page(9)]]));
    await createPageStore(d.open).keep(page(1));
    expect(d.files().length).toBe(1);
  });

  it("doesn't touch the pages of another scan that has begun", async () => {
    const d = disk();
    const first = createPageStore(d.open);
    await first.keep(page(1));
    const second = createPageStore(d.open);
    const p = await second.keep(page(2));
    // (the first dialog's last page was still being cleaned up)
    expect(d.files()).toHaveLength(2);
    await first.dispose();
    expect(d.files()).toEqual([p]);
    await second.dispose();
    expect(d.files()).toEqual([]);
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
    expect(d.files().length).toBe(0);
    const none = createPageStore(async () => {
      throw new DOMException('no', 'SecurityError');
    });
    expect(await none.keep(p)).toBe(p);
    await none.dispose();
  });
});
