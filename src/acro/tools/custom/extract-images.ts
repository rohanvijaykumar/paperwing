/**
 * Extract images (BentoPDF `extract-images`: pages/extract-images.html,
 * logic/extract-images-page.ts), drawn by Paperwing. It takes the place of
 * the spec (specs/extract-images.ts), whose panel it draws as is (More
 * PDFs, Extract images).
 *
 * BentoPDF's page does the work, hidden (host.engine): it extracts every
 * image on every page of the open document and the PDFs added, with
 * PyMuPDF, then its Download All makes the ZIP. The gallery BentoPDF shows
 * is drawn natively over the document area (extract-images-gallery.ts):
 * "Extracted images", Download all (ZIP) (extracted-images.zip), and a card
 * per image (image_<n>.<ext>) with its own Save. Files are saved with Save
 * as… (host.saveFile).
 *
 * Bugs fixed (PLACEMENT.md): the images' object URLs are let go when the
 * gallery closes; changing the file list no longer throws the results
 * away. Locked PDFs ask for their password in Paperwing first (BentoPDF's
 * own prompt would wait unseen in the hidden page).
 */
import './extract-images.css';
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import type { EngineFile, ToolEngine } from '../engine';
import { el } from '../dom';
import { icon } from '../../icons';
import { getTool } from '../../catalog';
import { toolPanel, type ToolPanel } from '../panel';
import type { Values } from '../spec';
import SPEC from '../specs/extract-images';
import {
  Gallery,
  isNoImages,
  progressText,
  unzipImages,
  type ExtractedImage,
} from './extract-images-gallery';
import { askToUnlock, probePdf } from './merge-pdf-unlock';

const ID = 'extract-images';
/** BentoPDF's name for Download all */
const ZIP_NAME = 'extracted-images.zip';

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

class ImagesSession {
  readonly leftEl = el('div', { class: 'eig-left' });
  private readonly panel: ToolPanel;
  private engine: Promise<ToolEngine> | null = null;
  private gallery: Gallery | null = null;
  private area: HTMLElement | null = null;
  private images: ExtractedImage[] = [];
  private zip: Blob | null = null;
  /** What the last run found, for the panel */
  private summary: HTMLElement | null = null;
  private running = false;
  private disposed = false;

  constructor(private readonly host: CustomToolHost) {
    this.panel = toolPanel(
      SPEC,
      {
        popover: (anchor, content) => void host.popover(anchor, content),
        docName: () => host.docName(),
        pageCount: () => host.pageCount(),
      },
      (v) => void this.run(v)
    );
    this.leftEl.append(this.panel.el);
    // Reset to defaults draws the panel again: the result stays shown
    this.leftEl.addEventListener('click', (e) => {
      if (!(e.target as Element).closest?.('.tp-reset')) return;
      queueMicrotask(() => this.panel.info(this.summary));
    });
  }

  private runButton(): HTMLElement {
    return this.panel.el.querySelector<HTMLElement>('.tp-run') ?? this.leftEl;
  }

  /** The PDFs added, unlocked where they have a password (a file whose
   *  password isn't given is left out, as BentoPDF does) */
  private async readyFiles(files: File[]): Promise<{
    files: File[];
    skipped: string[];
  }> {
    const out: File[] = [];
    const skipped: string[] = [];
    for (const file of files) {
      const bytes = await file.arrayBuffer();
      const probe = await probePdf(bytes);
      if (probe.kind !== 'locked') {
        out.push(file);
        continue;
      }
      const unlocked = await askToUnlock(
        this.host,
        this.runButton(),
        file.name,
        bytes
      );
      if (this.disposed) break;
      if (unlocked)
        out.push(
          new File([unlocked.bytes], file.name, { type: 'application/pdf' })
        );
      else skipped.push(file.name);
    }
    return { files: out, skipped };
  }

  private async run(v: Values) {
    if (this.running || this.disposed) return;
    const href = getTool(ID)?.href;
    if (!href) {
      this.host.error("Couldn't extract images: the tool isn't available");
      return;
    }
    this.running = true;
    this.panel.busy('Loading…');
    try {
      const added = ((v.files as unknown[]) ?? []).filter(
        (f): f is File => f instanceof File
      );
      const { files, skipped } = await this.readyFiles(added);
      if (this.disposed || !(await this.host.mayExport())) return;
      const bytes = await this.host.exportDoc();
      // (couldn't be read: the shell said so)
      if (!bytes || this.disposed) return;
      const doc = new File([bytes], this.host.docName() || 'document.pdf', {
        type: 'application/pdf',
      });
      this.engine ??= this.host.engine(href);
      this.engine.catch((): void => {
        this.engine = null;
      });
      const engine = await this.engine;
      let made: EngineFile[];
      try {
        const result = await engine.perform(
          [doc],
          files.length ? [{ '#file-input': files }] : [],
          '#process-btn',
          {
            then: '#download-all-btn',
            onProgress: (p) => {
              if (!this.disposed)
                this.panel.busy(progressText(p.text), p.percent);
            },
          }
        );
        made = result.files;
      } catch (err) {
        const message = (err as Error)?.message ?? String(err);
        if (!isNoImages(message)) throw err;
        if (this.disposed) return;
        this.showResult([], 1 + files.length, skipped);
        this.host.toast('No images found');
        return;
      }
      if (this.disposed) return;
      const zip = made.find((f) => /\.zip$/i.test(f.name));
      if (!zip) throw new Error('the tool made no images');
      const images = await unzipImages(zip.blob);
      if (this.disposed) return;
      this.zip = zip.blob;
      this.images = images;
      this.showResult(images, 1 + files.length, skipped);
      if (images.length) this.openGallery();
      else this.host.toast('No images found');
    } catch (err) {
      if (this.disposed) return;
      console.error('Extract images:', err);
      this.host.error(
        `Couldn't extract images: ${(err as Error)?.message ?? String(err)}`
      );
    } finally {
      this.running = false;
      if (!this.disposed) this.panel.idle();
    }
  }

  /** The panel says what was found ("Found 12 images in 2 PDFs.") */
  private showResult(
    images: ExtractedImage[],
    pdfs: number,
    skipped: string[]
  ) {
    const lines: (Node | string)[] = [
      el(
        'p',
        { class: 'eig-found' },
        images.length
          ? `Found ${plural(images.length, 'image')} in ${plural(pdfs, 'PDF')}.`
          : 'No images found.'
      ),
    ];
    if (skipped.length)
      lines.push(
        el(
          'p',
          { class: 'eig-skipped' },
          `Left out (no password given): ${skipped.join(', ')}`
        )
      );
    if (images.length) {
      const show = el(
        'button',
        { type: 'button', class: 'pill-btn eig-show' },
        icon('image', 14),
        'Show images'
      );
      show.addEventListener('click', () => this.openGallery());
      lines.push(show);
    }
    this.summary = el('div', { class: 'eig-summary' }, ...lines);
    this.panel.info(this.summary);
    this.syncShow();
  }

  /** "Show images" only while the gallery is closed */
  private syncShow() {
    const show = this.summary?.querySelector<HTMLElement>('.eig-show');
    if (show) show.hidden = !!this.gallery;
  }

  private openGallery() {
    this.closeGallery(false);
    if (!this.images.length) return;
    this.gallery = new Gallery(this.images, {
      saveOne: (image) => this.host.saveFile(image.blob, image.name),
      saveAll: () => {
        if (this.zip) this.host.saveFile(this.zip, ZIP_NAME);
      },
      close: () => this.closeGallery(true),
    });
    this.area = this.host.documentArea();
    this.area.append(this.gallery.root);
    this.gallery.focus();
    this.syncShow();
  }

  private closeGallery(refocus: boolean) {
    this.gallery?.dispose();
    this.gallery = null;
    // (the document shows again)
    this.area?.remove();
    this.area = null;
    this.syncShow();
    if (refocus)
      (
        this.summary?.querySelector<HTMLElement>('.eig-show') ??
        this.runButton()
      ).focus();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.closeGallery(false);
    this.images = [];
    this.zip = null;
  }
}

const tool: CustomTool = {
  id: ID,
  mount(host): MountedTool {
    const s = new ImagesSession(host);
    return { el: s.leftEl, dispose: () => s.dispose() };
  },
};

export default tool;
