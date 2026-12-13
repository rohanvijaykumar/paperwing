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
      url = this.toDataURL(type, quality);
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
