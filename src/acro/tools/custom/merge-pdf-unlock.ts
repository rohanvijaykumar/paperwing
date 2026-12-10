/**
 * PDFs added to a tool (Combine files, Extract images) that may be locked
 * with a password. BentoPDF asks for passwords in its own dialog
 * (utils/password-prompt.ts, batchDecryptIfNeeded) and decrypts with its
 * decryptPdfBytes (CoherentPDF, else PyMuPDF). Here the question is a
 * Paperwing popover by the file, and the same decryptPdfBytes unlocks it.
 */
import './merge-pdf.css';
import type { CustomToolHost } from '../custom';
import { el } from '../dom';
import { loadPdfjs } from '../../thumbnails';

export type Probe =
  | { kind: 'ok'; pages: number }
  | { kind: 'locked' }
  | { kind: 'broken'; reason: string };

const isPasswordError = (err: unknown) =>
  (err as { name?: string } | null)?.name === 'PasswordException';

async function openPdf(bytes: ArrayBuffer, password?: string) {
  const { lib, worker } = await loadPdfjs();
  return lib.getDocument({
    data: new Uint8Array(bytes.slice(0)),
    password,
    worker,
    wasmUrl: import.meta.env.BASE_URL + 'pdfjs-viewer/wasm/',
    isEvalSupported: false,
  }).promise;
}

/** Whether a PDF opens, needs a password, or can't be read */
export async function probePdf(bytes: ArrayBuffer): Promise<Probe> {
  try {
    const doc = await openPdf(bytes);
    const pages = doc.numPages;
    void doc.destroy();
    return { kind: 'ok', pages };
  } catch (err) {
    if (isPasswordError(err)) return { kind: 'locked' };
    return {
      kind: 'broken',
      reason: (err as Error)?.message || 'not a PDF this can read',
    };
  }
}

/** The PDF without its password (null: the password is wrong). Throws if
 *  it can't be decrypted. */
export async function unlockPdf(
  bytes: ArrayBuffer,
  password: string
): Promise<{ bytes: ArrayBuffer; pages: number } | null> {
  // (pdf.js says quickly whether the password is right)
  let pages: number;
  try {
    const doc = await openPdf(bytes, password);
    pages = doc.numPages;
    void doc.destroy();
  } catch (err) {
    if (isPasswordError(err)) return null;
    throw err;
  }
  const plain = await qpdfDecrypt(new Uint8Array(bytes), password).catch(
    (): null => null
  );
  if (plain) return { bytes: plain.buffer as ArrayBuffer, pages };
  const { decryptPdfBytes } = await import('../../../js/utils/pdf-decrypt');
  const out = await decryptPdfBytes(new Uint8Array(bytes), password);
  const copy = new Uint8Array(out.bytes.byteLength);
  copy.set(out.bytes);
  return { bytes: copy.buffer, pages };
}

let qpdfModule: Promise<QpdfLike> | null = null;
interface QpdfLike {
  FS: {
    writeFile(path: string, data: Uint8Array): void;
    readFile(path: string): Uint8Array;
    unlink(path: string): void;
  };
  callMain(args: string[]): number;
}

/**
 * The PDF decrypted by qpdf (null when it can't). Tried before
 * decryptPdfBytes (CoherentPDF): CoherentPDF's copy of an AES-256 file
 * keeps the encrypted streams' lengths, which qpdf-based tools (Protect,
 * Fast web view, Remove restrictions) then refuse ("expected endstream"):
 * a locked file unlocked and then protected again came out empty.
 */
async function qpdfDecrypt(
  bytes: Uint8Array,
  password: string
): Promise<Uint8Array | null> {
  qpdfModule ??= import('@neslinesli93/qpdf-wasm').then(
    (m) =>
      m.default({
        locateFile: () => import.meta.env.BASE_URL + 'qpdf.wasm',
      }) as unknown as Promise<QpdfLike>
  );
  const qpdf = await qpdfModule.catch((err) => {
    qpdfModule = null;
    throw err;
  });
  const id = Math.random().toString(36).slice(2);
  const inPath = `/unlock-${id}-in.pdf`;
  const outPath = `/unlock-${id}-out.pdf`;
  try {
    qpdf.FS.writeFile(inPath, bytes);
    const rc = qpdf.callMain([
      `--password=${password}`,
      '--decrypt',
      inPath,
      outPath,
    ]);
    // (3: warnings only, the file is written)
    if (rc !== 0 && rc !== 3) return null;
    const out = qpdf.FS.readFile(outPath);
    return out.length ? new Uint8Array(out) : null;
  } finally {
    for (const p of [inPath, outPath])
      try {
        qpdf.FS.unlink(p);
      } catch {
        /* (not written) */
      }
  }
}

let uid = 0;

/**
 * Asks for a file's password in a popover by `anchor`, and unlocks it.
 * Resolves with the unlocked bytes, or null when the person gives up
 * (Cancel, Escape, a click elsewhere).
 */
export function askToUnlock(
  host: CustomToolHost,
  anchor: HTMLElement,
  name: string,
  bytes: ArrayBuffer
): Promise<{ bytes: ArrayBuffer; pages: number } | null> {
  return new Promise((resolve) => {
    const id = `mgu-pw-${++uid}`;
    const input = el('input', {
      id,
      type: 'password',
      class: 'dlg-input mgu-input',
      autocomplete: 'off',
      spellcheck: 'false',
    });
    const error = el('p', { class: 'mgu-error', role: 'alert' });
    error.hidden = true;
    const unlock = el(
      'button',
      { type: 'submit', class: 'accent-btn mgu-btn' },
      'Unlock'
    );
    const cancel = el(
      'button',
      { type: 'button', class: 'pill-btn mgu-btn' },
      'Cancel'
    );
    const form = el(
      'form',
      { class: 'mgu', 'aria-label': `Unlock ${name}` },
      el('label', { class: 'mgu-label', for: id }, `${name} needs a password`),
      input,
      error,
      el('div', { class: 'mgu-actions' }, cancel, unlock)
    );
    let settled = false;
    let close = () => {};
    const done = (v: { bytes: ArrayBuffer; pages: number } | null) => {
      if (settled) return;
      settled = true;
      watch.disconnect();
      close();
      resolve(v);
    };
    // (the popover closed itself: Escape, a click elsewhere)
    const watch = new MutationObserver(() => {
      if (!form.isConnected) done(null);
    });
    cancel.addEventListener('click', () => done(null));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (unlock.disabled) return;
      unlock.disabled = true;
      unlock.textContent = 'Unlocking…';
      error.hidden = true;
      unlockPdf(bytes, input.value)
        .then((out) => {
          if (settled) return;
          if (out) return done(out);
          error.textContent = "That password isn't right";
          error.hidden = false;
          input.select();
        })
        .catch((err) => {
          if (settled) return;
          console.error('Unlock failed:', err);
          error.textContent = `Couldn't unlock it: ${(err as Error)?.message ?? err}`;
          error.hidden = false;
        })
        .finally(() => {
          unlock.disabled = false;
          unlock.textContent = 'Unlock';
        });
    });
    close = host.popover(anchor, form);
    const layer = form.parentElement?.parentElement;
    if (layer) watch.observe(layer, { childList: true, subtree: true });
    input.focus();
  });
}
