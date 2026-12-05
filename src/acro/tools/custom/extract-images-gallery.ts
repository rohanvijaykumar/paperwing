/**
 * Extract images' gallery (BentoPDF's #images-container: "Extracted Images",
 * Download All (ZIP) and a card per image with its own download), drawn by
 * Paperwing over the document area. The images come from the ZIP BentoPDF's
 * page makes (extracted-images.zip), unzipped with JSZip, in its order:
 * numbered across all the files in file, page and image order.
 */
import { el } from '../dom';
import { icon } from '../../icons';

export interface ExtractedImage {
  /** image_<n>.<ext>, as BentoPDF names it */
  name: string;
  /** Its number across all the files (1-based) */
  n: number;
  ext: string;
  blob: Blob;
}

const MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  jpe: 'image/jpeg',
  gif: 'image/gif',
  bmp: 'image/bmp',
  tif: 'image/tiff',
  tiff: 'image/tiff',
  webp: 'image/webp',
  jp2: 'image/jp2',
  jpx: 'image/jpx',
  jxr: 'image/jxr',
  pbm: 'image/x-portable-bitmap',
  pgm: 'image/x-portable-graymap',
  ppm: 'image/x-portable-pixmap',
  pnm: 'image/x-portable-anymap',
  pam: 'image/x-portable-arbitrarymap',
  jb2: 'image/x-jbig2',
  jbig2: 'image/x-jbig2',
};

/** An image's MIME type from its extension (unknown: generic bytes) */
export function mimeOf(ext: string): string {
  return MIME[ext.toLowerCase()] ?? 'application/octet-stream';
}

/** The ZIP's file names in BentoPDF's order (image_1, image_2…, by number;
 *  anything else after, by name) */
export function orderNames(names: string[]): { name: string; n: number }[] {
  return names
    .filter((name) => !name.endsWith('/'))
    .map((name) => {
      const m = /(?:^|\/)image_(\d+)\.[^./]+$/i.exec(name);
      return { name, n: m ? Number(m[1]) : Number.POSITIVE_INFINITY };
    })
    .sort((a, b) => a.n - b.n || a.name.localeCompare(b.name))
    .map((x, i) => ({ name: x.name, n: Number.isFinite(x.n) ? x.n : i + 1 }));
}

/** The images in a ZIP BentoPDF made */
export async function unzipImages(zip: Blob): Promise<ExtractedImage[]> {
  const JSZip = (await import('jszip')).default;
  const archive = await JSZip.loadAsync(await zip.arrayBuffer());
  const out: ExtractedImage[] = [];
  for (const { name, n } of orderNames(Object.keys(archive.files))) {
    const entry = archive.files[name];
    if (!entry || entry.dir) continue;
    const base = name.split('/').pop() || name;
    const ext = /\.([^.]+)$/.exec(base)?.[1] ?? 'png';
    const data = await entry.async('uint8array');
    out.push({
      name: base,
      n,
      ext,
      blob: new Blob([data as BlobPart], { type: mimeOf(ext) }),
    });
  }
  return out;
}

/** The page's loader words, in Paperwing's (PLACEMENT.md) */
export function progressText(text: string): string {
  const t = text.trim();
  const from = /^Extracting images from (.+?)\.{0,3}…?$/i.exec(t);
  if (from) return `Extracting images from ${from[1]}…`;
  if (/zip/i.test(t)) return 'Saving…';
  if (/^loading/i.test(t)) return 'Loading…';
  return t ? t.replace(/\.{3}$/, '…') : 'Extracting images…';
}

/** BentoPDF's "No Images Found" alert, as the engine reports it */
export const isNoImages = (message: string) =>
  /no (embedded )?images (were )?found/i.test(message);

export interface GalleryOptions {
  /** Saves one image (Save as…) */
  saveOne(image: ExtractedImage): void;
  /** Download all (ZIP) */
  saveAll(): void;
  /** The gallery's Close: the document shows again */
  close(): void;
}

/** The gallery: a heading, Download all (ZIP), a card per image */
export class Gallery {
  readonly root: HTMLElement;
  private urls: string[] = [];

  constructor(images: ExtractedImage[], opts: GalleryOptions) {
    const all = el(
      'button',
      { type: 'button', class: 'pill-btn eig-all' },
      icon('download', 14),
      'Download all (ZIP)'
    );
    all.addEventListener('click', () => opts.saveAll());
    const close = el(
      'button',
      {
        type: 'button',
        class: 'tb-btn eig-close',
        title: 'Close the gallery',
        'aria-label': 'Close the gallery',
      },
      icon('close', 16)
    );
    close.addEventListener('click', () => opts.close());
    const cards = images.map((image) => this.card(image, opts));
    const n = images.length;
    const headingId = `eig-h-${Math.random().toString(36).slice(2)}`;
    this.root = el(
      'section',
      { class: 'eig', 'aria-labelledby': headingId },
      el(
        'header',
        { class: 'eig-head' },
        el('h2', { class: 'eig-title', id: headingId }, 'Extracted images'),
        el(
          'span',
          { class: 'eig-count' },
          `${n} ${n === 1 ? 'image' : 'images'}`
        ),
        el('span', { class: 'eig-gap' }),
        all,
        close
      ),
      el(
        'div',
        { class: 'eig-scroll' },
        el('ul', { class: 'eig-grid', 'aria-labelledby': headingId }, ...cards)
      )
    );
  }

  private card(image: ExtractedImage, opts: GalleryOptions): HTMLElement {
    const url = URL.createObjectURL(image.blob);
    this.urls.push(url);
    const img = el('img', {
      class: 'eig-img',
      src: url,
      alt: image.name,
      loading: 'lazy',
      decoding: 'async',
    });
    const frame = el('div', { class: 'eig-frame' }, img);
    // (a format the browser can't show: JPEG 2000, JBIG2…)
    img.addEventListener('error', () => {
      frame.classList.add('is-unshown');
      frame.replaceChildren(
        icon('image', 28),
        el('span', { class: 'eig-unshown' }, 'No preview')
      );
    });
    const save = el(
      'button',
      {
        type: 'button',
        class: 'tp-file-btn eig-save',
        title: `Save ${image.name}`,
        'aria-label': `Save ${image.name}`,
      },
      icon('download', 15)
    );
    save.addEventListener('click', () => opts.saveOne(image));
    return el(
      'li',
      { class: 'eig-card' },
      frame,
      el(
        'div',
        { class: 'eig-info' },
        el('span', { class: 'eig-name', title: image.name }, image.name),
        save
      )
    );
  }

  /** Focus on its first control (it just opened) */
  focus(): void {
    this.root.querySelector<HTMLElement>('.eig-all')?.focus();
  }

  dispose(): void {
    for (const u of this.urls) URL.revokeObjectURL(u);
    this.urls = [];
    this.root.remove();
  }
}
