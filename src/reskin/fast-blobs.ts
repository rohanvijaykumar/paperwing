/**
 * canvas.toBlob() at full speed in a tool page inside the app.
 *
 * Chromium encodes a toBlob() image when the page has time to spare, and a
 * tool page inside the app (a frame of the app's window) is given almost
 * none: each page image took about 7 s instead of 0.2 s, so OCR, PDF to
 * JPG, watermarks and every other tool that draws pages ran about twice as
 * slowly as the same page on its own. toDataURL() encodes the same image
 * at once, so toBlob() is made from it here.
 */
export function fastCanvasBlobs(
  proto: HTMLCanvasElement = HTMLCanvasElement.prototype
): void {
  const original = proto.toBlob;
  if ((original as { pwFast?: boolean }).pwFast) return;
  const fast = function (
    this: HTMLCanvasElement,
    callback: BlobCallback,
    type?: string,
    quality?: unknown
  ): void {
    let url: string;
    try {
      url = this.toDataURL(type, quality as number | undefined);
    } catch {
      // (a canvas showing another site's image: the real one says so)
      original.call(this, callback, type, quality);
      return;
    }
    const blob = blobFromDataUrl(url);
    // (called back later, as the real one is)
    queueMicrotask(() => callback(blob));
  };
  (fast as { pwFast?: boolean }).pwFast = true;
  proto.toBlob = fast;
}

/** The image a data: URL holds (null for an empty canvas's "data:,") */
export function blobFromDataUrl(url: string): Blob | null {
  const comma = url.indexOf(',');
  const head = url.slice(5, comma);
  if (comma < 0 || !head) return null;
  const type = head.split(';')[0];
  const data = url.slice(comma + 1);
  if (!head.endsWith(';base64'))
    return new Blob([decodeURIComponent(data)], { type });
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}

/**
 * Animation frames at full speed in the hidden engine page of a native
 * tool. Chromium gives a frame no one sees about one animation frame every
 * 0.8 s (the app's window: one every 14 ms), and PDF.js draws each page in
 * parts, one per animation frame: every page a tool drew took about a
 * second (PDF to JPG: 14 s for 12 pages, 0.8 s on its own page). Timers
 * aren't slowed, so a frame here is a timer. Only for the engine page:
 * nothing there is ever seen, so nothing needs drawing in step with the
 * screen.
 */
export function timerFrames(win: Window = window): void {
  const w = win as Window & { pwTimerFrames?: boolean };
  if (w.pwTimerFrames) return;
  w.pwTimerFrames = true;
  w.requestAnimationFrame = (callback: FrameRequestCallback) =>
    w.setTimeout(() => callback(w.performance.now()), 0);
  w.cancelAnimationFrame = (id: number) => w.clearTimeout(id);
  // Idle time too: the hidden page gets about one idle callback a second,
  // and page thumbnails are drawn in idle time, 8 at a time (Rotate waited
  // 2.5 s for its 12 before its button). Here every callback has 50 ms.
  w.requestIdleCallback = (callback: IdleRequestCallback) =>
    w.setTimeout(() => {
      const start = w.performance.now();
      callback({
        didTimeout: false,
        timeRemaining: () => Math.max(0, 50 - (w.performance.now() - start)),
      });
    }, 0);
  w.cancelIdleCallback = (id: number) => w.clearTimeout(id);
}
