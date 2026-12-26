/**
 * What the signing page may load: its own files, and nothing from anywhere
 * else. The build writes this into the page; the server sends the same with
 * FRAME (which only works as a header), so its workers follow it too.
 */
export const CSP = [
  "default-src 'none'",
  // (PDF.js decodes some images with WebAssembly)
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "connect-src 'self'",
  "form-action 'none'",
  "base-uri 'none'",
].join('; ');

export const FRAME = "frame-ancestors 'none'";
