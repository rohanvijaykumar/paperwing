import { describe, expect, it, vi } from 'vitest';
import { blobFromDataUrl, fastCanvasBlobs } from '../reskin/fast-blobs';

describe('fastCanvasBlobs (toBlob from toDataURL inside the app)', () => {
  const png = 'data:image/png;base64,' + btoa('\x89PNG-bytes');

  it('makes the same image toDataURL encodes, called back later', async () => {
    const original = vi.fn();
    const proto = {
      toBlob: original,
      toDataURL: vi.fn(() => png),
    } as unknown as HTMLCanvasElement;
    fastCanvasBlobs(proto);
    const got = new Promise<Blob | null>((r) =>
      proto.toBlob(r, 'image/png', 0.9)
    );
    const blob = await got;
    expect(proto.toDataURL).toHaveBeenCalledWith('image/png', 0.9);
    expect(original).not.toHaveBeenCalled();
    expect(blob?.type).toBe('image/png');
    expect(new Uint8Array(await blob!.arrayBuffer())).toEqual(
      Uint8Array.from('\x89PNG-bytes', (c) => c.charCodeAt(0))
    );
  });

  it('leaves a canvas toDataURL refuses to the real toBlob', () => {
    const original = vi.fn();
    const proto = {
      toBlob: original,
      toDataURL: () => {
        throw new Error('SecurityError');
      },
    } as unknown as HTMLCanvasElement;
    fastCanvasBlobs(proto);
    const cb = () => {};
    proto.toBlob(cb, 'image/jpeg');
    expect(original).toHaveBeenCalledWith(cb, 'image/jpeg', undefined);
  });

  it('is put in place once', () => {
    const proto = {
      toBlob: vi.fn(),
      toDataURL: () => png,
    } as unknown as HTMLCanvasElement;
    fastCanvasBlobs(proto);
    const first = proto.toBlob;
    fastCanvasBlobs(proto);
    expect(proto.toBlob).toBe(first);
  });

  it('reads data: URLs, an empty canvas giving none', () => {
    expect(blobFromDataUrl('data:,')).toBeNull();
    expect(blobFromDataUrl('data:text/plain,a%20b')?.size).toBe(3);
    expect(blobFromDataUrl(png)?.type).toBe('image/png');
  });
});
