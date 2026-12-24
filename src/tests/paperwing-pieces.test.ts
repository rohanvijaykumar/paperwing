import { describe, expect, it, vi } from 'vitest';
import {
  contains,
  fingerprint,
  fromDisk,
  handOver,
  LARGE_BYTES,
  MAX_OPEN_BYTES,
  saveTo,
  TooLarge,
} from '../acro/pieces';
import type { DesktopBridge } from '../acro/desktop';

const HASH = 'f'.repeat(64);

/** The shell's side, keeping what it's sent */
function shell(cut = false) {
  const got: Uint8Array[] = [];
  const pieces = {
    begin: vi.fn(async () => 'one'),
    add: vi.fn(async (_id: string, piece: Uint8Array) => {
      got.push(piece);
      return true;
    }),
    end: vi.fn(async () => ({
      hash: HASH,
      size: got.reduce((n, p) => n + p.byteLength, 0),
    })),
    drop: vi.fn(async () => {}),
    read: vi.fn(async (_id: string, at: number, length: number) =>
      cut && at > 0 ? null : new Uint8Array(length).fill(at ? 2 : 1)
    ),
    closeFile: vi.fn(async (): Promise<string | null> => HASH),
  };
  return { desktop: { pieces } as Pick<DesktopBridge, 'pieces'>, pieces, got };
}

it('refuses a file over 2 GB before reading any of it', async () => {
  const { desktop, pieces } = shell();
  await expect(
    fromDisk(desktop, { id: 'x', size: MAX_OPEN_BYTES + 1 }, 'huge.pdf')
  ).rejects.toBeInstanceOf(TooLarge);
  expect(pieces.read).not.toHaveBeenCalled();
  expect(pieces.closeFile).toHaveBeenCalledWith('x');
});

describe('documents to the desktop shell', () => {
  it('sends a small one whole', async () => {
    const { desktop, pieces } = shell();
    const bytes = new TextEncoder().encode('%PDF-1.7');
    const seen = await handOver(desktop, bytes, async (data, hash) => ({
      data,
      hash: await hash,
    }));
    expect(seen.data).toBe(bytes);
    expect(seen.hash).toBe(await fingerprint(bytes));
    expect(pieces.begin).not.toHaveBeenCalled();
  });

  it('sends a large one in pieces of their own, then drops it', async () => {
    const { desktop, pieces, got } = shell();
    const size = LARGE_BYTES + 5;
    const seen = await handOver(
      desktop,
      new ArrayBuffer(size),
      async (data, hash) => ({ data, hash: await hash })
    );
    expect(seen).toEqual({ data: { staged: 'one' }, hash: HASH });
    expect(got.reduce((n, p) => n + p.byteLength, 0)).toBe(size);
    // (a view would send the whole buffer it's on)
    for (const p of got) expect(p.buffer.byteLength).toBe(p.byteLength);
    expect(pieces.drop).toHaveBeenCalledWith('one');
  });

  it('drops it when the save fails', async () => {
    const { desktop, pieces } = shell();
    await expect(
      handOver(desktop, new ArrayBuffer(LARGE_BYTES + 1), async () => {
        throw new Error('[save:in-use]');
      })
    ).rejects.toThrow('[save:in-use]');
    expect(pieces.drop).toHaveBeenCalledWith('one');
  });
});

describe('saving', () => {
  const setup = (known: boolean) => {
    const { desktop, pieces } = shell();
    pieces.begin.mockImplementation((async (target?: string) =>
      target === 'C:/a.pdf' && !known ? null : 'one') as never);
    const all = {
      ...desktop,
      writeFile: vi.fn(async (path: string) => known || path === 'C:/b.pdf'),
      saveAs: vi.fn(async () => ({ path: 'C:/b.pdf', name: 'b.pdf' })),
      pickSave: vi.fn(
        async (): Promise<{ path: string; name: string } | null> => ({
          path: 'C:/b.pdf',
          name: 'b.pdf',
        })
      ),
    };
    return { all, desktop: all as unknown as DesktopBridge, pieces };
  };
  const big = () => new ArrayBuffer(LARGE_BYTES + 1);

  it('a large one goes straight to its file', async () => {
    const { all, desktop, pieces } = setup(true);
    const saved = await saveTo(desktop, big(), {
      path: 'C:/a.pdf',
      name: 'a.pdf',
    });
    expect(saved).toMatchObject({ path: 'C:/a.pdf', picked: false });
    expect(await saved!.hash).toBe(HASH);
    expect(pieces.begin).toHaveBeenCalledWith('C:/a.pdf');
    expect(all.writeFile).toHaveBeenCalledWith('C:/a.pdf', { staged: 'one' });
    expect(all.pickSave).not.toHaveBeenCalled();
  });

  it('asks where first when there is no file, or it may not be written', async () => {
    for (const path of [undefined, 'C:/a.pdf']) {
      const { all, desktop } = setup(false);
      const saved = await saveTo(desktop, big(), { path, name: 'a.pdf' });
      expect(saved).toMatchObject({
        path: 'C:/b.pdf',
        name: 'b.pdf',
        picked: true,
      });
      expect(all.writeFile).toHaveBeenCalledWith('C:/b.pdf', {
        staged: 'one',
      });
    }
  });

  it('sends nothing when Save As is cancelled', async () => {
    const { all, desktop, pieces } = setup(true);
    all.pickSave.mockResolvedValue(null);
    expect(await saveTo(desktop, big(), { name: 'a.pdf' })).toBeNull();
    expect(pieces.begin).not.toHaveBeenCalled();
  });

  it('a small one: written to its file, or Save As when it may not be', async () => {
    const one = new Uint8Array([1]);
    const to = { path: 'C:/a.pdf', name: 'a.pdf' };
    expect(await saveTo(setup(true).desktop, one, to)).toMatchObject({
      picked: false,
    });
    expect(await saveTo(setup(false).desktop, one, to)).toMatchObject({
      path: 'C:/b.pdf',
      picked: true,
    });
  });
});

describe('files from the desktop shell', () => {
  it('takes a small one as it is', async () => {
    const { desktop, pieces } = shell();
    const file = await fromDisk(desktop, new Uint8Array([1, 2]), 'a.pdf');
    expect([file.name, file.size]).toEqual(['a.pdf', 2]);
    expect(pieces.read).not.toHaveBeenCalled();
  });

  it('puts a large one together, with the hash it was read with', async () => {
    const { desktop, pieces } = shell();
    const size = LARGE_BYTES + 7;
    const file = await fromDisk(desktop, { id: 'x', size }, 'big.pdf');
    expect(file.size).toBe(size);
    expect(await fingerprint(file)).toBe(HASH);
    expect(pieces.closeFile).toHaveBeenCalledWith('x');
  });

  it('refuses one that got shorter meanwhile, and closes it', async () => {
    const { desktop, pieces } = shell(true);
    await expect(
      fromDisk(desktop, { id: 'x', size: LARGE_BYTES + 7 })
    ).rejects.toThrow('changed while it was being read');
    expect(pieces.closeFile).toHaveBeenCalledWith('x');
  });
});

describe('looking for signatures a part at a time', () => {
  const text = (s: string) => new TextEncoder().encode(s);
  it('finds one across two parts', async () => {
    const bytes = text(`${'/'.repeat(7)}/ByteRange [0 1]`);
    for (const step of [1, 4, 8, 9, 12, 100]) {
      expect(await contains(bytes, '/ByteRange', step)).toBe(true);
      expect(await contains(bytes.buffer, '/ByteRange', step)).toBe(true);
    }
  });
  it('says no to a near miss', async () => {
    expect(await contains(text('/ByteRang /Byte Range'), '/ByteRange', 5)).toBe(
      false
    );
    expect(await contains(new ArrayBuffer(0), '/ByteRange')).toBe(false);
  });
});
