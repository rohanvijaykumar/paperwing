/**
 * Fill & Sign's saved signatures (and initials): up to 5 of each, kept as
 * PDF.js keeps them (its compressed outlines), or as the picture, in
 * Paperwing's own store. The ones saved by earlier builds (PDF.js's
 * localStorage `pdfjs.signature`) are brought over once.
 */
import { toolsOrigin } from '../../../reskin/origins';
import { ToolEngine } from '../engine';
import { readSigImage, type SigImage } from './sign-pdf-image';
import { extractor, inkOfImage, type Ink, type SigKind } from './sign-pdf-ink';

export interface SavedSig {
  id: string;
  description: string;
  /** PDF.js's compressed outlines (SignatureExtractor.compressSignature);
   *  empty for a picture */
  data: string;
  /** A picture, as it's placed */
  image?: SigImage;
  /** The colour it was made in */
  color?: string;
}

export const MAX_SAVED = 5;

const STORE: Record<SigKind, string> = {
  signature: 'paperwing:fill-sign:signatures',
  initials: 'paperwing:fill-sign:initials',
};
const IMPORTED = 'paperwing:fill-sign:imported';

export function savedSigs(kind: SigKind): SavedSig[] {
  try {
    const list = JSON.parse(localStorage.getItem(STORE[kind]) ?? '[]');
    return Array.isArray(list)
      ? list
          .filter(
            (s) =>
              s &&
              typeof s.data === 'string' &&
              (s.data || readSigImage(s.image))
          )
          .slice(0, MAX_SAVED)
      : [];
  } catch {
    return [];
  }
}

function store(kind: SigKind, list: SavedSig[]) {
  localStorage.setItem(STORE[kind], JSON.stringify(list.slice(0, MAX_SAVED)));
}

export async function saveSig(
  kind: SigKind,
  ink: Ink,
  description: string,
  color: string
): Promise<SavedSig | null> {
  const list = savedSigs(kind);
  if (list.length >= MAX_SAVED) return null;
  let saved: SavedSig;
  if (ink.image) {
    // (a picture: as it's placed, so it looks the same every time)
    const { src, width, height, tint } = ink.image;
    saved = {
      id: crypto.randomUUID(),
      description,
      data: '',
      image: { src, width, height, tint },
      color,
    };
  } else {
    const SE = await extractor();
    const data: string = await SE.compressSignature({
      outlines: ink.curves.map((c) => c.map(Math.round)),
      areContours: ink.areContours,
      thickness: ink.thickness,
      width: Math.round(ink.width),
      height: Math.round(ink.height),
    });
    saved = { id: crypto.randomUUID(), description, data, color };
  }
  // (throws if the app's storage is full)
  store(kind, [...list, saved]);
  return saved;
}

export function removeSig(kind: SigKind, id: string): void {
  store(
    kind,
    savedSigs(kind).filter((s) => s.id !== id)
  );
}

const unpacked = new Map<string, Promise<Ink | null>>();

/** A saved signature's strokes or outlines (null if it can't be read) */
export function savedInk(s: SavedSig): Promise<Ink | null> {
  if (!s.data) {
    const image = readSigImage(s.image);
    return Promise.resolve(image ? inkOfImage(image) : null);
  }
  let p = unpacked.get(s.data);
  if (!p) {
    p = extractor()
      .then((SE) => SE.decompressSignature(s.data))
      .then((d: any) =>
        d?.outlines?.length
          ? {
              areContours: !!d.areContours,
              curves: d.outlines.map((c: ArrayLike<number>) => Array.from(c)),
              width: d.width,
              height: d.height,
              thickness: d.thickness ?? 0,
            }
          : null
      )
      .catch((): null => null);
    unpacked.set(s.data, p);
  }
  return p;
}

/** PDF.js's saved signatures as 1.x kept them: in the tool pages' storage,
 *  which in the desktop app is another origin than this one (read there
 *  by a hidden tool page) */
async function oldSignatureStore(): Promise<string | null> {
  const here = localStorage.getItem('pdfjs.signature');
  if (here || toolsOrigin() === location.origin) return here;
  const engine = await ToolEngine.open('remove-metadata.html', []);
  try {
    return await engine.oldSignatures();
  } finally {
    engine.dispose();
  }
}

let importing: Promise<void> | null = null;

/** Signatures saved by earlier builds (in BentoPDF's PDF.js viewer) come
 *  over once, so nobody loses theirs */
export function importOldSignatures(): Promise<void> {
  importing ??= (async () => {
    try {
      if (localStorage.getItem(IMPORTED)) return;
      const raw = await oldSignatureStore();
      localStorage.setItem(IMPORTED, '1');
      const old = JSON.parse(raw ?? 'null');
      if (!old || typeof old !== 'object') return;
      const list = savedSigs('signature');
      for (const [id, v] of Object.entries(old) as [string, any][]) {
        if (list.length >= MAX_SAVED) break;
        if (typeof v?.signatureData !== 'string') continue;
        if (list.some((s) => s.data === v.signatureData)) continue;
        list.push({
          id,
          description: typeof v.description === 'string' ? v.description : '',
          data: v.signatureData,
        });
      }
      store('signature', list);
    } catch (err) {
      // (tried again next time: the tool page didn't answer)
      console.warn('Fill & Sign: bringing over saved signatures', err);
    } finally {
      importing = null;
    }
  })();
  return importing;
}
