/**
 * Edit text & images (edit-pdf-text) as a native Paperwing tool: the page
 * side. Paperwing shows only the editing surface of BentoPDF's editor (its
 * page canvas and the editing overlay on it, src/js/editcore/app.js) in
 * the document area; every control around it is Paperwing's own (the
 * floating toolbar, the Format and Find and replace panels, the selection
 * menu, the zoom and page box), set here by element id, as the editor's
 * phone dock does (src/js/logic/edit-pdf-text-dock.ts).
 *
 * Only on edit-pdf-text.html loaded by the shell with ?native=1 (see
 * src/acro/tools/custom/edit-pdf-text.ts). Messages (origin and source
 * checked on both sides):
 *   shell -> page { type: 'pw-edit:set', id, value }      a field's value
 *   shell -> page { type: 'pw-edit:click', selector }     a button
 *   shell -> page { type: 'pw-edit:tool', tool }          'edit' | 'addText'
 *   shell -> page { type: 'pw-edit:scope', value }        Edit's scope
 *   shell -> page { type: 'pw-edit:image', file, replace } Add / Replace image
 *   shell -> page { type: 'pw-edit:page', page }          1-based
 *   shell -> page { type: 'pw-edit:zoom', zoom }          1 = 100%
 *   shell -> page { type: 'pw-edit:flush', id, commit }   edits so far
 *   shell -> page { type: 'pw-edit:alt-get', id } / { 'pw-edit:alt-set', text }
 *   shell -> page { type: 'pw-edit:find', open }
 *   shell -> page { type: 'pw-edit:dirty' }               a flush didn't go in
 *   shell -> page { type: 'pw-edit:clip', op }            copy or cut (pressed
 *                                                          in the shell)
 *   shell -> page { type: 'pw-edit:paste', data, files }  pasted in the shell
 *   page -> shell { type: 'pw-edit:state', state }        what it shows
 *   page -> shell { type: 'pw-edit:flushed', id, ok }     (after acro:download)
 *   page -> shell { type: 'pw-edit:alt', id, text }
 *   page -> shell { type: 'pw-edit:toast', text }
 *   page -> shell { type: 'pw-edit:alert', title, text }
 *   page -> shell { type: 'pw-edit:busy', text }          '' when done
 *   page -> shell { type: 'pw-edit:key', action }         save, undo, redo, find
 *   page -> shell { type: 'pw-edit:zoom-by', factor }     Ctrl + wheel, pinch
 */

import { isPinch, zoomFactor } from '../acro/wheel-zoom';

interface EditorModule {
  setZoom(z: number): void;
  getZoom(): number;
  endEdit(commit: boolean): void;
  getDocDescription(): { meta: object | null };
}

/** Everything around the editing surface goes */
const CSS = `
html.rs-native-edit #toolbar,
html.rs-native-edit #spellbar,
html.rs-native-edit #findbar,
html.rs-native-edit #contextbar,
html.rs-native-edit #inspector,
html.rs-native-edit #viewbar,
html.rs-native-edit #vbRestore,
html.rs-native-edit #zoomHud,
html.rs-native-edit #toast,
html.rs-native-edit #empty,
html.rs-native-edit #docModalOverlay,
html.rs-native-edit .ecmenu,
html.rs-native-edit #loader-modal,
html.rs-native-edit #alert-modal,
html.rs-native-edit #uploader,
html.rs-native-edit #tool-landing,
html.rs-native-edit .dockrail,
html.rs-native-edit .dockpanel,
html.rs-native-edit .dsheet,
html.rs-native-edit .dpagepill,
html.rs-native-edit .dpagemenu,
html.rs-native-edit .ecgrab,
html.rs-native-edit #rulerH,
html.rs-native-edit #rulerV {
  display: none !important;
}
html.rs-native-edit #text-editor-app {
  background: var(--canvas, var(--ecstage));
}
html.rs-native-edit #main {
  flex: 1 1 auto;
  min-height: 0;
}
`;

export function initEditTextBridge(shell: string): void {
  const params = new URLSearchParams(location.search);
  if (
    document.documentElement.dataset.page !== 'edit-pdf-text' ||
    params.get('native') !== '1'
  )
    return;
  const root = document.documentElement;
  root.classList.add('rs-native-edit');
  const style = document.createElement('style');
  style.textContent = CSS;
  (document.head ?? root).append(style);

  const toShell = (message: unknown) =>
    window.parent.postMessage(message, shell);
  const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
    document.getElementById(id) as T | null;

  let mod: EditorModule | null = null;
  const editor = async () =>
    (mod ??=
      (await import('../js/editcore/app.js')) as unknown as EditorModule);

  // The editor's prompts: a password (the shell unlocks documents before
  // they come here) and an image's alt text (Paperwing's Alt text field)
  let altReply: ((current: string) => string | null) | null = null;
  window.prompt = (_message?: string, current?: string) => {
    const reply = altReply;
    altReply = null;
    return reply ? reply(current ?? '') : null;
  };

  // Dropping a PDF anywhere would replace the document behind Paperwing's
  // back: only the shell opens documents
  for (const type of ['dragover', 'drop'])
    window.addEventListener(
      type,
      (e) => {
        const dt = (e as DragEvent).dataTransfer;
        if (!dt?.types.includes('Files')) return;
        e.preventDefault();
        e.stopImmediatePropagation();
      },
      true
    );

  // Paperwing's keys: Save, Find and (outside the text being typed) Undo
  // and Redo are the workspace's. (This runs before the editor's own
  // listeners, added when it starts.)
  const typing = () => !!document.querySelector('#overlay .editor');
  window.addEventListener(
    'keydown',
    (e) => {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod || e.altKey) return;
      const k = e.key.toLowerCase();
      // Duplicate (the editor's own, typing in a block too; with nothing
      // selected, Ctrl+D is the workspace's Document properties)
      if (k === 'd' && !e.shiftKey && shown('dupe')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        $('dupe')?.click();
        return;
      }
      let action = '';
      if (k === 's') action = 'save';
      else if (k === 'f') action = 'find';
      else if (k === 'z' && !typing()) action = e.shiftKey ? 'redo' : 'undo';
      else if (k === 'y' && !typing()) action = 'redo';
      if (!action) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      toShell({ type: 'pw-edit:key', action });
    },
    true
  );

  // Ctrl + wheel and pinch zoom Paperwing's view (which zooms the editor),
  // as in the viewer (wheel-zoom.ts): a notch is one even step, eased; a
  // pinch follows the fingers. The page scales at once (a CSS preview);
  // when the wheel stops, Paperwing's zoom takes the total, the editor
  // draws the page at it, and the point under the pointer stays put.
  let ctrlHeld = false;
  for (const type of ['keydown', 'keyup'])
    window.addEventListener(
      type,
      (e) => {
        if ((e as KeyboardEvent).key === 'Control')
          ctrlHeld = type === 'keydown';
      },
      true
    );
  window.addEventListener('blur', () => (ctrlHeld = false));
  const MAC = /Mac|iPhone|iPad/.test(navigator.platform);
  const Z_MIN = 0.2;
  const Z_MAX = 6;
  let wz: {
    target: number;
    shown: number;
    fx: number;
    fy: number;
    left: number;
    top: number;
    timer: number;
    frame: number;
  } | null = null;
  /** A zoom asked of Paperwing, until the editor draws at it */
  let keep: {
    fx: number;
    fy: number;
    left: number;
    top: number;
    timer: number;
  } | null = null;
  const unpreview = () => {
    const wrap = $('pageWrap');
    if (wrap) {
      wrap.style.transform = '';
      wrap.style.willChange = '';
    }
  };
  const showPreview = () => {
    const wrap = $('pageWrap');
    if (wrap && wz) wrap.style.transform = `scale(${wz.shown})`;
  };
  const easeWheel = () => {
    if (!wz) return;
    wz.frame = 0;
    const left = Math.log(wz.target / wz.shown);
    wz.shown =
      Math.abs(left) < 0.004 ? wz.target : wz.shown * Math.exp(left * 0.35);
    showPreview();
    if (wz.shown !== wz.target) wz.frame = requestAnimationFrame(easeWheel);
  };
  const commitWheel = () => {
    const g = wz;
    wz = null;
    if (!g) return;
    cancelAnimationFrame(g.frame);
    if (Math.abs(g.target - 1) < 1e-3) return unpreview();
    // (the preview stays until the editor has drawn the new zoom; if the
    // zoom doesn't change, at its limit, it goes after a moment)
    if (keep) clearTimeout(keep.timer);
    keep = {
      fx: g.fx,
      fy: g.fy,
      left: g.left,
      top: g.top,
      timer: window.setTimeout(() => {
        keep = null;
        unpreview();
      }, 800),
    };
    toShell({ type: 'pw-edit:zoom-by', factor: g.target });
  };
  window.addEventListener(
    'wheel',
    (e) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      const wrap = $('pageWrap');
      const stage = $('stage');
      if (!wrap || !stage || keep) return;
      const pinch = isPinch(e, ctrlHeld, MAC);
      const factor = zoomFactor(e, pinch, MAC);
      if (!wz) {
        const r = wrap.getBoundingClientRect();
        wz = {
          target: 1,
          shown: 1,
          fx: e.clientX - r.left,
          fy: e.clientY - r.top,
          left: stage.scrollLeft,
          top: stage.scrollTop,
          timer: 0,
          frame: 0,
        };
        wrap.style.transformOrigin = `${wz.fx}px ${wz.fy}px`;
        wrap.style.willChange = 'transform';
      }
      const z = mod?.getZoom() ?? 1;
      wz.target = Math.max(Z_MIN / z, Math.min(Z_MAX / z, wz.target * factor));
      if (pinch) {
        cancelAnimationFrame(wz.frame);
        wz.frame = 0;
        wz.shown = wz.target;
        showPreview();
      } else if (!wz.frame) wz.frame = requestAnimationFrame(easeWheel);
      clearTimeout(wz.timer);
      wz.timer = window.setTimeout(commitWheel, 180);
    },
    { capture: true, passive: false }
  );
  window.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length === 2) e.stopImmediatePropagation();
    },
    { capture: true, passive: true }
  );

  // A press on the page (a drag) isn't over yet
  let held = false;
  window.addEventListener('pointerdown', () => (held = true), true);
  for (const type of ['pointerup', 'pointercancel'])
    window.addEventListener(
      type,
      () => {
        held = false;
        soon();
      },
      true
    );

  // A flush in progress: the download it makes goes to the shell (reskin.ts
  // hands it over), then the editor counts as saved
  let flushing: number | null = null;
  const anchorClick = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
    anchorClick.call(this);
    if (flushing === null || !this.hasAttribute('download')) return;
    const id = flushing;
    flushing = null;
    // (saveFile() clears its own flag right after this: the button's mark
    // follows it, so the next change shows again)
    setTimeout(() => {
      $('save')?.classList.remove('dirty');
      toShell({ type: 'pw-edit:flushed', id, ok: true });
      sendState(true);
    });
  };

  // What the editor says: as Paperwing's toasts, dialogs and progress
  const watchText = (
    id: string,
    send: (text: string) => void,
    shown: () => boolean
  ) => {
    const node = $(id);
    if (!node) return;
    let last = '';
    new MutationObserver(() => {
      const text = shown() ? (node.textContent ?? '').trim() : '';
      if (text === last) return;
      last = text;
      if (text) send(text);
    }).observe(node, {
      childList: true,
      characterData: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['hidden'],
    });
  };
  watchText(
    'toast',
    (text) => toShell({ type: 'pw-edit:toast', text }),
    () => !$('toast')?.hidden
  );
  const alertModal = $('alert-modal');
  if (alertModal) {
    let open = false;
    new MutationObserver(() => {
      const now = !alertModal.classList.contains('hidden');
      if (now === open) return;
      open = now;
      if (!now) return;
      toShell({
        type: 'pw-edit:alert',
        title: $('alert-title')?.textContent ?? '',
        text: $('alert-message')?.textContent ?? '',
      });
      // (nobody sees it to press OK)
      $('alert-ok')?.click();
    }).observe(alertModal, { attributes: true, attributeFilter: ['class'] });
  }
  const loader = $('loader-modal');
  if (loader) {
    let last = '';
    const check = () => {
      const text = loader.classList.contains('hidden')
        ? ''
        : ($('loader-text')?.textContent ?? '').trim() || 'Working…';
      if (text === last) return;
      last = text;
      toShell({ type: 'pw-edit:busy', text });
    };
    new MutationObserver(check).observe(loader, {
      attributes: true,
      subtree: true,
      childList: true,
      characterData: true,
    });
  }

  // What the editor shows, for Paperwing's controls
  const val = (id: string) => $<HTMLInputElement>(id)?.value ?? '';
  const shown = (id: string) => {
    const node = $(id);
    return !!node && !node.hidden;
  };
  const onIndex = (id: string, attr: string) =>
    [...($(id)?.children ?? [])]
      .find((b) => b.classList.contains('on'))
      ?.getAttribute(attr) ?? null;
  const selRect = () => {
    let r: { left: number; top: number; right: number; bottom: number } | null =
      null;
    for (const node of document.querySelectorAll(
      '#overlay .sel-para, #overlay .obj-box, #overlay .multi-box, #overlay .edit-chrome'
    )) {
      const b = node.getBoundingClientRect();
      if (!b.width && !b.height) continue;
      r = r
        ? {
            left: Math.min(r.left, b.left),
            top: Math.min(r.top, b.top),
            right: Math.max(r.right, b.right),
            bottom: Math.max(r.bottom, b.bottom),
          }
        : { left: b.left, top: b.top, right: b.right, bottom: b.bottom };
    }
    return r;
  };
  // Each document the editor opens has a new description: counted, so the
  // shell knows when one it sent is in
  let docMeta: object | null = null;
  let opens = 0;
  // The editor's Edit / Add text buttons: Add text is moved out of #tools,
  // beside Find (edit-pdf-text-page.ts); the dock's chips share data-tool
  const toolButton = (tool: 'edit' | 'addText') =>
    document.querySelector<HTMLElement>(`#tools [data-tool="${tool}"]`) ??
    $('find')?.parentElement?.querySelector<HTMLElement>(
      `:scope > [data-tool="${tool}"]`
    ) ??
    null;
  const state = () => {
    const meta = mod?.getDocDescription().meta ?? null;
    if (meta && meta !== docMeta) {
      docMeta = meta;
      opens++;
    }
    const [page, pages] = ($('pageLabel')?.textContent ?? '')
      .split('/')
      .map((s) => parseInt(s, 10));
    const family = $<HTMLSelectElement>('fFamily');
    return {
      ready: shown('pageWrap') && pages > 0 && opens > 0,
      opens,
      page: page || 0,
      pages: pages || 0,
      zoom: mod?.getZoom() ?? 0,
      dirty: !!$('save')?.classList.contains('dirty'),
      editing: typing(),
      held,
      tool: toolButton('addText')?.classList.contains('on')
        ? 'addText'
        : 'edit',
      scope: val('editScope') || 'all',
      info: ($('info')?.textContent ?? '').trim(),
      format: {
        enabled: !!$('inspector') && !$('inspector')!.hasAttribute('disabled'),
        family: family?.value ?? '',
        families: [...(family?.options ?? [])].map((o) => o.value),
        size: val('fSize'),
        color: val('fColor'),
        align: onIndex('fAlign', 'data-a'),
        toggles: [...($('fToggles')?.children ?? [])]
          .filter((b) => b.classList.contains('on'))
          .map((b) => b.getAttribute('data-t')),
        marker: val('fMarkerStyle'),
        strokeColor: val('fStrokeColor'),
        strokeW: val('fStrokeW'),
        line: val('fLine'),
        para: val('fPara'),
        char: val('fChar'),
        word: val('fWordSp'),
        hscale: val('fHScale'),
        first: val('fFirstInd'),
        hang: val('fHangInd'),
        dir: onIndex('fDir', 'data-d'),
      },
      path: shown('pStrokeRow')
        ? { color: val('pStrokeColor'), width: val('pStrokeW') }
        : null,
      actions: Object.fromEntries(
        [
          'rotL',
          'rotR',
          'flipH',
          'flipV',
          'replImg',
          'extEdit',
          'altText',
          'front',
          'back',
          'dupe',
          'del',
        ].map((id) => [id, shown(id)])
      ),
      align: shown('alignTools'),
      selRect: selRect(),
      find: { status: ($('findStatus')?.textContent ?? '').trim() },
    };
  };
  let lastSent = '';
  const sendState = (force = false) => {
    const s = state();
    const json = JSON.stringify(s);
    if (!force && json === lastSent) return;
    lastSent = json;
    if (!mod && shown('pageWrap')) void editor().then(() => sendState(true));
    toShell({ type: 'pw-edit:state', state: s });
  };
  let frame = 0;
  const soon = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      sendState();
    });
  };
  const watch = () => {
    const app = $('text-editor-app');
    if (!app) return;
    new MutationObserver(soon).observe(app, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    $('stage')?.addEventListener('scroll', soon, { passive: true });
  };
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', watch);
  else watch();
  document.addEventListener('selectionchange', soon);
  window.addEventListener('resize', soon);
  // (a backstop: values the editor writes without touching the DOM tree)
  setInterval(() => sendState(), 600);

  const fire = (node: HTMLElement, type: string) =>
    node.dispatchEvent(new Event(type, { bubbles: true }));

  window.addEventListener('message', async (e: MessageEvent) => {
    if (e.origin !== shell || e.source !== window.parent) return;
    const d = e.data;
    if (!d || typeof d.type !== 'string' || !d.type.startsWith('pw-edit:'))
      return;
    switch (d.type) {
      case 'pw-edit:set': {
        const input = $<HTMLInputElement | HTMLSelectElement>(String(d.id));
        if (!input) return;
        if (input instanceof HTMLSelectElement) {
          const v = String(d.value);
          if (![...input.options].some((o) => o.value === v)) {
            const o = document.createElement('option');
            o.value = o.textContent = v;
            input.append(o);
          }
        }
        if (input instanceof HTMLInputElement && input.type === 'checkbox')
          input.checked = !!d.value;
        else input.value = String(d.value);
        // (colours and Find listen to input; the rest to change)
        fire(input, 'input');
        fire(input, 'change');
        break;
      }
      case 'pw-edit:click': {
        const node = document.querySelector<HTMLElement>(String(d.selector));
        node?.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true, cancelable: true })
        );
        node?.click();
        break;
      }
      case 'pw-edit:tool':
        toolButton(d.tool === 'addText' ? 'addText' : 'edit')?.click();
        break;
      case 'pw-edit:scope': {
        const select = $<HTMLSelectElement>('editScope');
        if (!select) return;
        const v = String(d.value || 'all');
        if (![...select.options].some((o) => o.value === v)) {
          const o = document.createElement('option');
          o.value = o.textContent = v;
          select.append(o);
        }
        select.value = v;
        fire(select, 'change');
        break;
      }
      case 'pw-edit:image': {
        if (!(d.file instanceof File)) return;
        const input = $<HTMLInputElement>(
          d.replace ? 'replImgFile' : 'imgFile'
        );
        if (!input) return;
        const dt = new DataTransfer();
        dt.items.add(d.file);
        input.files = dt.files;
        fire(input, 'change');
        break;
      }
      case 'pw-edit:page': {
        // As the editor's own page box does (edit-pdf-text-page.ts)
        const input = $<HTMLInputElement>('pageInput');
        if (!input) return;
        input.value = String(d.page);
        input.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
        );
        break;
      }
      case 'pw-edit:zoom': {
        const z = Number(d.zoom);
        if (!(z > 0)) return;
        const m = await editor();
        const was = m.getZoom();
        if (Math.abs(was - z) > 0.001) m.setZoom(z);
        // (after a wheel zoom: the preview goes as the page is drawn at the
        // new zoom, the point under the pointer kept where it was)
        if (keep) {
          const k = keep;
          keep = null;
          clearTimeout(k.timer);
          unpreview();
          const stage = $('stage');
          const applied = z / was;
          if (stage && Number.isFinite(applied)) {
            stage.scrollLeft = k.left + k.fx * (applied - 1);
            stage.scrollTop = k.top + k.fy * (applied - 1);
          }
        }
        break;
      }
      case 'pw-edit:flush': {
        const id = Number(d.id);
        if (d.commit) (await editor()).endEdit(true);
        const save = $<HTMLButtonElement>('save');
        if (!save || save.disabled || !save.classList.contains('dirty')) {
          toShell({ type: 'pw-edit:flushed', id, ok: true, none: true });
          return;
        }
        flushing = id;
        save.click();
        // (saveFile() said "Save failed.": no download comes)
        setTimeout(() => {
          if (flushing !== id) return;
          flushing = null;
          toShell({ type: 'pw-edit:flushed', id, ok: false });
        }, 60000);
        break;
      }
      case 'pw-edit:alt-get': {
        let text = '';
        altReply = (current) => {
          text = current;
          return null;
        };
        $('altText')?.click();
        altReply = null;
        toShell({ type: 'pw-edit:alt', id: d.id, text });
        break;
      }
      case 'pw-edit:alt-set': {
        const text = String(d.text ?? '');
        altReply = () => text;
        $('altText')?.click();
        altReply = null;
        // (the editor marks itself changed without redrawing its button)
        $('save')?.classList.add('dirty');
        break;
      }
      case 'pw-edit:clip': {
        // Ctrl+C or Ctrl+X pressed while the workspace had the focus: the
        // editor's own copy or cut (editcore app.js)
        const op = String(d.op);
        if (op !== 'copy' && op !== 'cut') return;
        window.focus();
        document.execCommand(op);
        break;
      }
      case 'pw-edit:paste': {
        // Pasted while the workspace had the focus: the editor's paste,
        // with what the clipboard had for it
        const dt = new DataTransfer();
        for (const [type, value] of Object.entries(d.data ?? {}))
          if (typeof value === 'string') dt.setData(type, value);
        for (const f of Array.isArray(d.files) ? d.files : [])
          if (f instanceof File) dt.items.add(f);
        window.focus();
        document.dispatchEvent(
          new ClipboardEvent('paste', {
            clipboardData: dt,
            bubbles: true,
            cancelable: true,
          })
        );
        break;
      }
      case 'pw-edit:dirty':
        // (a flush the workspace couldn't take: it's still to be saved)
        $('save')?.classList.add('dirty');
        break;
      case 'pw-edit:find': {
        const bar = $('findbar');
        if (bar && bar.hidden === !!d.open)
          $(d.open ? 'find' : 'findDone')?.click();
        break;
      }
    }
    soon();
  });
}
