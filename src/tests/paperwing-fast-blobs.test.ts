import { describe, expect, it, vi } from 'vitest';
import {
  blobFromDataUrl,
  fastCanvasBlobs,
  timerFrames,
} from '../reskin/fast-blobs';
import { applyControls } from '../reskin/engine';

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

describe('timerFrames (animation frames in the engine page)', () => {
  it('runs each frame on a timer, with a time, and can cancel it', async () => {
    const win = {
      setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
      clearTimeout: (id: number) => clearTimeout(id),
      performance: { now: () => 42 },
    } as unknown as Window;
    timerFrames(win);
    const first = win.requestAnimationFrame;
    timerFrames(win);
    expect(win.requestAnimationFrame).toBe(first);
    const got = await new Promise<number>((r) => win.requestAnimationFrame(r));
    expect(got).toBe(42);
    const never = vi.fn();
    win.cancelAnimationFrame(win.requestAnimationFrame(never));
    await new Promise((r) => setTimeout(r, 10));
    expect(never).not.toHaveBeenCalled();
  });

  it('runs idle callbacks on a timer too, with time to spare', async () => {
    const win = {
      setTimeout: (fn: () => void, ms: number) => setTimeout(fn, ms),
      clearTimeout: (id: number) => clearTimeout(id),
      performance: { now: () => 42 },
    } as unknown as Window;
    timerFrames(win);
    const deadline = await new Promise<IdleDeadline>((r) =>
      win.requestIdleCallback(r)
    );
    expect(deadline.didTimeout).toBe(false);
    expect(deadline.timeRemaining()).toBe(50);
    const never = vi.fn();
    win.cancelIdleCallback(win.requestIdleCallback(never));
    await new Promise((r) => setTimeout(r, 10));
    expect(never).not.toHaveBeenCalled();
  });
});

describe('applyControls (values the page already has)', () => {
  it('changes nothing, and fires nothing, for a value already set', () => {
    document.body.innerHTML = `
      <select id="fmt"><option value="a">A</option><option value="b">B</option></select>
      <input id="box" type="checkbox" checked>
      <input id="txt" value="5">`;
    const changes = vi.fn();
    document.body.addEventListener('change', changes);
    expect(applyControls({ '#fmt': 'a', '#box': true, '#txt': 5 })).toEqual({
      missing: [],
      changed: false,
    });
    expect(changes).not.toHaveBeenCalled();
    expect(applyControls({ '#fmt': 'b', '#nope': 1 })).toEqual({
      missing: ['#nope'],
      changed: true,
    });
    expect(changes).toHaveBeenCalledTimes(1);
    expect(applyControls({ '#box': false }).changed).toBe(true);
    expect((document.getElementById('box') as HTMLInputElement).checked).toBe(
      false
    );
  });
});
