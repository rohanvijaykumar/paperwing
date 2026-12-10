/**
 * Edit attachments (BentoPDF's src/pages/edit-attachments.html,
 * logic/edit-attachments-page.ts) as a right Attachments panel: every file
 * attached to the open document, the document's own and those on pages.
 * Each can be saved or removed; removing applies at once (one Ctrl+Z step),
 * so there's no Save changes button. "Add files…" attaches files to the
 * document as Add attachments does, with its own code (its page, hidden).
 * Where things go: review/tool-audit/PLACEMENT.md, "Edit attachments
 * (`edit-attachments`)". Reading and removing: edit-attachments-files.ts.
 */
import './edit-attachments.css';
import { PDFDocument } from 'pdf-lib';
import type { CustomTool, CustomToolHost, MountedTool } from '../custom';
import type { ToolEngine } from '../engine';
import {
  closeSidePanel,
  openSidePanel,
  openSidePanelId,
  refreshSidePanel,
  registerSidePanel,
} from '../side-panels';
import { el } from '../dom';
import { icon, type IconName } from '../../icons';
import { getTool } from '../../catalog';
import {
  attachmentData,
  listAttachments,
  removeAttachments,
  type Attachment,
} from './edit-attachments-files';

const PANEL = 'attachments';
const sessions = new Map<string, AttachmentsSession>();

registerSidePanel({
  id: PANEL,
  label: 'Attachments',
  icon: 'paperclip',
  available: (tabId) => sessions.has(tabId),
  render: (tabId) => {
    const s = sessions.get(tabId);
    // (the left panel's "Show the Attachments panel" goes)
    if (s) queueMicrotask(() => s.drawLeft());
    return s?.root ?? el('div');
  },
  onClose: (tabId) => {
    const s = sessions.get(tabId);
    if (s) queueMicrotask(() => s.drawLeft());
  },
});

async function save(doc: PDFDocument): Promise<ArrayBuffer> {
  const out = await doc.save();
  return out.buffer.slice(
    out.byteOffset,
    out.byteOffset + out.byteLength
  ) as ArrayBuffer;
}

/** A file name to save as: no folders, control characters or leading dots
 *  (as BentoPDF's Extract attachments names them) */
function safeName(name: string): string {
  return (
    (name || 'attachment')
      .split(/[/\\]/)
      .pop()
      ?.replace(/^\.+/, '')
      .replace(/\p{Cc}/gu, '')
      .trim() || 'attachment'
  );
}

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && !!t.closest('input, textarea, select');

class AttachmentsSession {
  readonly root: HTMLElement;
  private list: Attachment[] = [];
  /** The document as last read (files are saved from it) */
  private doc: PDFDocument | null = null;
  private state: 'loading' | 'ready' | 'error' | 'locked' = 'loading';
  private busy = false;
  private loadToken = 0;
  private disposed = false;
  private offs: (() => void)[] = [];
  private engine: Promise<ToolEngine> | null = null;
  private listEl: HTMLUListElement;
  private statusEl: HTMLElement;
  private addBtn: HTMLButtonElement;
  private addLabel: HTMLElement;
  private saveAllBtn: HTMLButtonElement;
  private removeAllBtn: HTMLButtonElement;
  /** The left panel (drawLeft): what's attached, and the actions on all */
  readonly left: HTMLElement = el('div', { class: 'tp-body at-left' });

  constructor(private host: CustomToolHost) {
    this.addLabel = el('span', {}, 'Add files…');
    this.addBtn = el(
      'button',
      { type: 'button', class: 'pill-btn at-btn' },
      icon('plus', 15),
      this.addLabel
    );
    this.addBtn.addEventListener('click', () => this.pickFiles());
    this.saveAllBtn = el(
      'button',
      { type: 'button', class: 'pill-btn at-btn' },
      icon('download', 15),
      'Save all…'
    );
    this.saveAllBtn.addEventListener('click', () => void this.saveAll());
    this.removeAllBtn = el(
      'button',
      { type: 'button', class: 'quiet-btn at-quiet' },
      'Remove all'
    );
    this.removeAllBtn.addEventListener(
      'click',
      () => void this.remove(this.list.map((a) => a.id))
    );
    this.statusEl = el('p', { class: 'at-status', role: 'status' });
    this.listEl = el('ul', { class: 'at-list', 'aria-label': 'Attachments' });
    this.listEl.addEventListener('keydown', (e) => {
      if (e.key !== 'Delete' || isTyping(e.target)) return;
      const id = (e.target as Element).closest<HTMLElement>('[data-id]')
        ?.dataset.id;
      if (!id) return;
      e.preventDefault();
      void this.remove([id]);
    });
    this.root = el(
      'div',
      { class: 'at' },
      el(
        'div',
        { class: 'at-tools' },
        this.addBtn,
        this.saveAllBtn,
        this.removeAllBtn
      ),
      this.statusEl,
      this.listEl
    );
    this.offs.push(
      host.onDocChanged(() => {
        // (our own change is already what the panel shows)
        if (!this.busy) void this.load();
      })
    );
    this.draw();
  }

  async load(): Promise<void> {
    const token = ++this.loadToken;
    if (this.state !== 'ready') {
      this.state = 'loading';
      this.draw();
    }
    const bytes = await this.host.exportDoc();
    if (token !== this.loadToken || this.disposed) return;
    if (!bytes) {
      this.state = 'error';
      this.draw();
      return;
    }
    try {
      const doc = await PDFDocument.load(bytes, { updateMetadata: false });
      if (token !== this.loadToken || this.disposed) return;
      this.doc = doc;
      this.list = listAttachments(doc);
      this.state = 'ready';
    } catch (err) {
      if (token !== this.loadToken || this.disposed) return;
      console.error(err);
      this.state = /encrypt/i.test(String(err)) ? 'locked' : 'error';
      if (this.state === 'error')
        this.host.error("Couldn't read the attachments.");
    }
    this.draw();
  }

  /** One change to the document: one Undo step; the list follows it */
  private async change(
    fn: (bytes: ArrayBuffer) => Promise<PDFDocument>,
    done: string,
    failed: string
  ): Promise<boolean> {
    if (this.busy || this.state !== 'ready') return false;
    this.busy = true;
    this.draw();
    let next: PDFDocument | null = null;
    let ok = false;
    try {
      ok = await this.host.apply(
        async (bytes) => {
          const doc = await fn(bytes);
          next = doc;
          return save(doc);
        },
        done,
        failed
      );
    } catch (err) {
      console.error(err);
    } finally {
      this.busy = false;
      this.addLabel.textContent = 'Add files…';
    }
    if (this.disposed) return ok;
    if (ok && next) {
      this.doc = next;
      this.list = listAttachments(next);
      this.draw();
    } else await this.load();
    return ok;
  }

  /** Removes them at once (Undo brings them back) */
  private async remove(ids: string[]): Promise<void> {
    if (!ids.length) return;
    const index = this.list.findIndex((a) => a.id === ids[0]);
    const ok = await this.change(
      async (bytes) => {
        const doc = await PDFDocument.load(bytes, { updateMetadata: false });
        removeAttachments(doc, ids);
        return doc;
      },
      ids.length === 1 ? 'Attachment removed.' : 'Attachments removed.',
      "Couldn't remove the attachment"
    );
    if (!ok) return;
    const near = this.list[Math.min(index, this.list.length - 1)];
    const row = near
      ? this.listEl.querySelector<HTMLElement>(
          `[data-id="${CSS.escape(near.id)}"] .at-act`
        )
      : null;
    (row ?? this.addBtn).focus();
  }

  private pickFiles(): void {
    if (this.busy || this.state !== 'ready') return;
    const input = el('input', { type: 'file', multiple: true, hidden: true });
    input.addEventListener('change', () => {
      const files = [...(input.files ?? [])];
      input.remove();
      if (files.length) void this.addFiles(files);
    });
    input.addEventListener('cancel', () => input.remove());
    document.body.append(input);
    input.click();
  }

  /**
   * Attaches files to the document, as Add attachments does ("Attach to:
   * Document"): its page runs hidden and does the work with CoherentPDF.
   */
  private async addFiles(files: File[]): Promise<void> {
    const href = getTool('add-attachments')?.href;
    if (!href) {
      this.host.error("Couldn't add the attachments.");
      return;
    }
    const n = files.length;
    this.addLabel.textContent = 'Attaching…';
    await this.change(
      async (bytes) => {
        this.engine ??= this.host.engine(href);
        this.engine.catch(() => {
          this.engine = null;
        });
        const engine = await this.engine;
        const doc = new File([bytes], this.host.docName() || 'document.pdf', {
          type: 'application/pdf',
        });
        const result = await engine.perform(
          [doc],
          [
            {
              '#attachment-files-input': files,
              'attachment-level=document': true,
            },
          ],
          '#process-btn',
          {
            onProgress: (p) => {
              if (p.text) this.addLabel.textContent = p.text;
            },
          }
        );
        const out = result.files.find(
          (f) => f.blob.type === 'application/pdf' || /\.pdf$/i.test(f.name)
        );
        if (!out)
          throw new Error(
            result.messages.find((m) => m.kind === 'error')?.text ||
              'the tool made nothing'
          );
        return PDFDocument.load(await out.blob.arrayBuffer(), {
          updateMetadata: false,
        });
      },
      `Attached ${n} file${n === 1 ? '' : 's'}.`,
      "Couldn't add the attachments"
    );
  }

  private saveOne(a: Attachment): void {
    const data = this.doc && attachmentData(this.doc, a.id);
    if (!data) {
      this.host.error(`Couldn't save ${a.name}.`);
      return;
    }
    this.host.saveFile(new Blob([new Uint8Array(data)]), safeName(a.name));
  }

  /** Every attachment in one ZIP, named as Extract attachments names them */
  private async saveAll(): Promise<void> {
    if (!this.doc || !this.list.length) return;
    const { default: JSZip } = await import('jszip');
    const zip = new JSZip();
    const used = new Set<string>();
    let count = 0;
    for (const a of this.list) {
      const data = attachmentData(this.doc, a.id);
      if (!data) continue;
      const base = safeName(a.name);
      let name = base;
      for (let k = 1; used.has(name); k++) {
        const dot = base.lastIndexOf('.');
        name =
          dot > 0
            ? `${base.slice(0, dot)}_${k}${base.slice(dot)}`
            : `${base}_${k}`;
      }
      used.add(name);
      zip.file(name, data);
      count++;
    }
    if (!count) {
      this.host.error("Couldn't save the attachments.");
      return;
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    const docBase = this.host.docName().replace(/\.pdf$/i, '') || 'document';
    this.host.saveFile(blob, `${docBase}-attachments.zip`);
  }

  /* Drawing ------------------------------------------------------------- */

  private draw(): void {
    if (this.disposed) return;
    const ready = this.state === 'ready';
    const idle = ready && !this.busy;
    this.addBtn.disabled = !idle;
    this.saveAllBtn.disabled = !idle || !this.list.length;
    this.removeAllBtn.disabled = !idle || !this.list.length;
    this.root.classList.toggle('is-busy', this.busy);
    this.root.setAttribute('aria-busy', String(this.busy));
    const status =
      this.state === 'loading'
        ? 'Reading attachments…'
        : this.state === 'error'
          ? "Couldn't read the attachments."
          : this.state === 'locked'
            ? "Attachments of a password-protected PDF can't be changed here. Remove its password first (Protect ▸ Remove password)."
            : !this.list.length
              ? 'No attachments.'
              : '';
    this.statusEl.textContent = status;
    this.statusEl.hidden = !status;
    const hadFocus = this.listEl.contains(document.activeElement);
    this.listEl.replaceChildren(
      ...(ready ? this.list.map((a) => this.row(a)) : [])
    );
    if (hadFocus && !this.listEl.contains(document.activeElement))
      this.listEl.querySelector<HTMLElement>('button')?.focus();
    this.drawLeft();
  }

  /** The left panel: a summary, and Add / Save all / Remove all, with the
   *  list itself in the Attachments panel on the right */
  drawLeft(): void {
    if (this.disposed) return;
    const ready = this.state === 'ready';
    const idle = ready && !this.busy;
    const n = this.list.length;
    const onDoc = this.list.filter((a) => !a.page).length;
    const pages = [
      ...new Set(this.list.filter((a) => a.page).map((a) => a.page)),
    ];
    const status =
      this.state === 'loading'
        ? 'Reading attachments\u2026'
        : this.state === 'error'
          ? "Couldn't read the attachments."
          : this.state === 'locked'
            ? 'This PDF is password-protected. Remove its password first (Protect \u25b8 Remove password).'
            : !n
              ? 'This document has no attached files.'
              : `This document has ${n} attached ${n === 1 ? 'file' : 'files'}` +
                (pages.length
                  ? `: ${onDoc} on the document, ${n - onDoc} on ${pages.length === 1 ? `page ${pages[0]}` : `${pages.length} pages`}.`
                  : '.');
    const btn = (
      label: string,
      name: IconName,
      onClick: () => void,
      disabled: boolean
    ) => {
      const b = el(
        'button',
        { type: 'button', class: 'pill-btn tp-add' },
        icon(name, 14),
        label
      );
      b.disabled = disabled;
      b.addEventListener('click', onClick);
      return b;
    };
    const focused = this.left.contains(document.activeElement)
      ? document.activeElement?.textContent
      : null;
    this.left.replaceChildren(
      el('p', { class: 'tp-field tp-note' }, status),
      ...(openSidePanelId(this.host.tabId) === PANEL
        ? []
        : [
            btn(
              'Show the Attachments panel',
              'paperclip',
              () => openSidePanel(this.host.tabId, PANEL),
              false
            ),
          ]),
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'Add'),
        btn('Attach files\u2026', 'plus', () => this.pickFiles(), !idle),
        el(
          'small',
          { class: 'tp-hint' },
          'Any kind of file can be attached. It goes into the document as soon as you choose it.'
        )
      ),
      el(
        'div',
        { class: 'tp-field' },
        el('span', { class: 'tp-label' }, 'All attachments'),
        el(
          'div',
          { class: 'at-left-row' },
          btn(
            'Save all as ZIP\u2026',
            'download',
            () => void this.saveAll(),
            !idle || !n
          ),
          btn(
            'Remove all',
            'trash',
            () => void this.remove(this.list.map((a) => a.id)),
            !idle || !n
          )
        )
      ),
      el(
        'p',
        { class: 'tp-hint at-left-tip' },
        'In the Attachments panel, save or remove each file; click a page attachment to go to its page. Ctrl+Z undoes a removal.'
      )
    );
    if (focused)
      [...this.left.querySelectorAll<HTMLButtonElement>('button')]
        .find((b) => b.textContent === focused && !b.disabled)
        ?.focus();
  }

  private row(a: Attachment): HTMLElement {
    const act = (ic: IconName, label: string, fn: () => void) => {
      const b = el(
        'button',
        {
          type: 'button',
          class: 'at-act',
          title: label,
          'aria-label': label,
          disabled: this.busy,
        },
        icon(ic, 16)
      );
      b.addEventListener('click', fn);
      return b;
    };
    const where = a.page ? `Page ${a.page}` : 'Document';
    const info = a.page
      ? el(
          'button',
          {
            type: 'button',
            class: 'at-info',
            title: `Go to page ${a.page}`,
          },
          el('span', { class: 'at-name' }, a.name),
          el('span', { class: 'at-where' }, where)
        )
      : el(
          'div',
          { class: 'at-info' },
          el('span', { class: 'at-name', title: a.name }, a.name),
          el('span', { class: 'at-where' }, where)
        );
    if (a.page)
      info.addEventListener('click', () => this.host.goToPage(a.page));
    const li = el(
      'li',
      { class: 'at-row' },
      info,
      act('download', `Save ${a.name}…`, () => this.saveOne(a)),
      act('trash', `Remove ${a.name}`, () => void this.remove([a.id]))
    );
    li.dataset.id = a.id;
    return li;
  }

  dispose(): void {
    this.disposed = true;
    for (const off of this.offs) off();
  }
}

const tool: CustomTool = {
  id: 'edit-attachments',
  mount(host: CustomToolHost): MountedTool {
    const session = new AttachmentsSession(host);
    sessions.set(host.tabId, session);
    openSidePanel(host.tabId, PANEL);
    void session.load();
    const left = el('div', { class: 'tp' }, session.left);
    return {
      el: left,
      dispose() {
        const wasOpen = openSidePanelId(host.tabId) === PANEL;
        session.dispose();
        sessions.delete(host.tabId);
        if (wasOpen) closeSidePanel(host.tabId, PANEL);
        else refreshSidePanel(host.tabId);
      },
    };
  },
};

export default tool;
