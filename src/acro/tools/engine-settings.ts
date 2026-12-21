/**
 * Preferences ▸ Advanced ▸ Engine settings: where PyMuPDF, Ghostscript and
 * CoherentPDF are loaded from. It replaces BentoPDF's wasm-settings page
 * (src/pages/wasm-settings.html, logic/wasm-settings-page.ts), with all of
 * its settings, in Preferences' own rows. Where things go:
 * review/tool-audit/PLACEMENT.md, "Engine settings (`wasm-settings`)".
 *
 * The addresses are kept by BentoPDF's WasmProvider
 * (js/utils/wasm-provider.ts), in localStorage `bentopdf:wasm-providers`,
 * so BentoPDF's tools read them as before. It is loaded only when the
 * section is shown (it brings BentoPDF's translations with it).
 *
 * app.ts puts the section under Preferences' "Advanced" heading, in place
 * of the "Engine settings… Open" row (see the request in
 * review/tool-audit/settings/custom-notes-forms-engine.md).
 */
import './engine-settings.css';
import type { DialogChoice } from './custom';
import { el } from './dom';
import { icon } from '../icons';

type WasmPackage = 'pymupdf' | 'ghostscript' | 'cpdf';
type Provider = (typeof import('../../js/utils/wasm-provider'))['WasmProvider'];

/** What the section needs from the shell */
export interface EngineSettingsUi {
  toast(message: string, action?: { label: string; onClick: () => void }): void;
  /** A Paperwing dialog with these buttons; Escape gives `cancel` */
  ask<T>(
    title: string,
    message: string,
    choices: Required<DialogChoice<T>>[],
    cancel: T
  ): Promise<T>;
}

interface EngineDef {
  id: WasmPackage;
  name: string;
  desc: string;
  /** What BentoPDF's page recommends (its hard-coded CDN addresses) */
  recommended: string;
  /** Where the app loads it from when no address is set (as
   *  wasm-provider.ts's ENV_DEFAULTS: the bundled copy, else the CDN) */
  builtIn: string;
}

/** wasm-provider.ts's envOrDefault: a bundled engine is given as a path */
function builtIn(env: string | undefined, cdn: string): string {
  if (!env) return cdn;
  return env.startsWith('/') ? new URL(env, location.origin).href : env;
}

const PYMUPDF_CDN =
  'https://cdn.jsdelivr.net/npm/@bentopdf/pymupdf-wasm@0.11.16/';
const GS_CDN = 'https://cdn.jsdelivr.net/npm/@bentopdf/gs-wasm@0.1.1/assets/';
const CPDF_CDN = 'https://cdn.jsdelivr.net/npm/coherentpdf@2.5.5/dist/';

const ENGINES: EngineDef[] = [
  {
    id: 'pymupdf',
    name: 'PyMuPDF',
    desc: 'Document engine: PDF to text, Markdown, SVG, Word and Excel; extract images and tables.',
    recommended: PYMUPDF_CDN,
    builtIn: builtIn(import.meta.env.VITE_WASM_PYMUPDF_URL, PYMUPDF_CDN),
  },
  {
    id: 'ghostscript',
    name: 'Ghostscript',
    desc: 'PDF/A engine: PDF/A-1b, 2b and 3b; fonts to outlines.',
    recommended: GS_CDN,
    builtIn: builtIn(import.meta.env.VITE_WASM_GS_URL, GS_CDN),
  },
  {
    id: 'cpdf',
    name: 'CoherentPDF',
    desc: 'Bookmarks and metadata engine: split by bookmarks, edit bookmarks, metadata.',
    recommended: CPDF_CDN,
    builtIn: builtIn(import.meta.env.VITE_WASM_CPDF_URL, CPDF_CDN),
  },
];

const reason = (err: unknown) =>
  String((err as Error)?.message ?? err ?? 'unknown error').replace(/\.$/, '');

/** The rows of one engine */
interface EngineRow {
  def: EngineDef;
  status: HTMLElement;
  input: HTMLInputElement;
  test: HTMLButtonElement;
  result: HTMLElement;
  testing: boolean;
}

/**
 * The Engine settings section, in Preferences' style: each engine's
 * status, address (empty: the built-in source), Test and recommended
 * address; Reset to defaults; the licence note; Save.
 *
 * The elements carry BentoPDF's control ids as `data-bento-id` (for the
 * spec test): not as ids, because Paperwing's own Save button is
 * `#save-btn`.
 */
export function engineSettingsSection(ui: EngineSettingsUi): HTMLElement {
  let provider: Provider | null = null;
  const rows: EngineRow[] = [];

  const statusText = (r: EngineRow) =>
    r.testing
      ? 'Testing…'
      : !provider
        ? ''
        : provider.isUserConfigured(r.def.id)
          ? 'Custom'
          : provider.hasEnvDefault(r.def.id)
            ? 'Built in'
            : 'Not set up';
  const showStatus = (r: EngineRow) => {
    const text = statusText(r);
    r.status.textContent = text;
    r.status.dataset.state =
      text === 'Custom'
        ? 'custom'
        : text === 'Built in'
          ? 'builtin'
          : text === 'Testing…'
            ? 'testing'
            : 'none';
  };
  const showResult = (r: EngineRow, text: string, ok?: boolean) => {
    r.result.textContent = text;
    r.result.hidden = !text;
    r.result.classList.toggle('is-ok', ok === true);
    r.result.classList.toggle('is-bad', ok === false);
  };
  const syncTest = (r: EngineRow) => {
    r.test.disabled = r.testing || !r.input.value.trim();
  };
  /** The saved addresses in the fields (empty: the built-in source) */
  const fill = () => {
    for (const r of rows) {
      r.input.value =
        provider?.isUserConfigured(r.def.id) &&
        provider.getAllProviders()[r.def.id]
          ? provider.getAllProviders()[r.def.id]!
          : '';
      showStatus(r);
      syncTest(r);
    }
  };

  const test = async (r: EngineRow) => {
    const url = r.input.value.trim();
    if (!url || !provider || r.testing) return;
    r.testing = true;
    showStatus(r);
    syncTest(r);
    showResult(r, '');
    const result = await provider.validateUrl(r.def.id, url);
    r.testing = false;
    showStatus(r);
    syncTest(r);
    showResult(
      r,
      result.valid
        ? 'Connected'
        : `Couldn't connect: ${reason(result.error || 'Could not connect to the URL.')}.`,
      result.valid
    );
  };

  const engineRows = ENGINES.map((def) => {
    const status = el('span', {
      class: 'es-status',
      'data-bento-id': `${def.id}-status`,
    });
    const input = el('input', {
      type: 'url',
      class: 'dlg-input es-input',
      'aria-label': `${def.name} address`,
      placeholder: `Built in: ${def.builtIn}`,
      spellcheck: 'false',
      autocomplete: 'off',
      'data-bento-id': `${def.id}-url`,
    });
    const testBtn = el(
      'button',
      {
        type: 'button',
        class: 'pill-btn es-test',
        'aria-label': `Test the ${def.name} address`,
        'data-bento-id': `${def.id}-test`,
      },
      'Test'
    );
    const result = el('small', {
      class: 'es-result',
      role: 'status',
      'aria-live': 'polite',
    });
    result.hidden = true;
    const r: EngineRow = {
      def,
      status,
      input,
      test: testBtn,
      result,
      testing: false,
    };
    rows.push(r);
    input.addEventListener('input', () => {
      syncTest(r);
      showResult(r, '');
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !testBtn.disabled) {
        e.preventDefault();
        void test(r);
      }
    });
    testBtn.addEventListener('click', () => void test(r));
    syncTest(r);
    const copy = el(
      'button',
      {
        type: 'button',
        class: 'es-copy',
        title: 'Copy',
        'aria-label': `Copy the recommended ${def.name} address`,
        onClick: async () => {
          try {
            await navigator.clipboard.writeText(def.recommended);
            ui.toast('Copied');
          } catch (err) {
            ui.toast(`Couldn't copy: ${reason(err)}`);
          }
        },
      },
      icon('copy', 14)
    );
    return el(
      'div',
      { class: 'es-engine' },
      el(
        'div',
        { class: 'pref-row es-head' },
        el('span', {}, el('b', {}, def.name), el('small', {}, def.desc)),
        status
      ),
      el('div', { class: 'es-field' }, input, testBtn),
      result,
      el(
        'div',
        { class: 'es-rec' },
        el(
          'small',
          { title: def.recommended },
          'Recommended: ',
          el('code', { class: 'es-url' }, def.recommended)
        ),
        copy
      )
    );
  });

  const saveLabel = el('span', {}, 'Save');
  const save = el(
    'button',
    {
      type: 'button',
      class: 'accent-btn es-save',
      'data-bento-id': 'save-btn',
    },
    saveLabel
  );
  const reset = el(
    'button',
    {
      type: 'button',
      class: 'quiet-btn es-reset',
      'data-bento-id': 'clear-btn',
    },
    'Reset to defaults'
  );

  save.addEventListener('click', async () => {
    if (!provider || save.disabled) return;
    save.disabled = true;
    saveLabel.textContent = 'Saving…';
    try {
      // As BentoPDF: an address is kept, an empty field goes back to the
      // built-in source (an address equal to it is not kept either)
      for (const r of rows) {
        const url = r.input.value.trim();
        if (url) provider.setUrl(r.def.id, url);
        else provider.removeUrl(r.def.id);
      }
      ui.toast('Saved the engine settings');
    } catch (err) {
      console.error(err);
      ui.toast(`Couldn't save the engine settings: ${reason(err)}.`);
    } finally {
      fill();
      for (const r of rows) showResult(r, '');
      save.disabled = false;
      saveLabel.textContent = 'Save';
    }
  });

  reset.addEventListener('click', async () => {
    if (!provider) return;
    const go = await ui.ask(
      'Reset to defaults?',
      'Clear your custom addresses and the downloaded engines?',
      [
        { label: 'Cancel', value: false, kind: 'secondary' },
        { label: 'Reset', value: true, kind: 'primary' },
      ],
      false
    );
    if (!go) return;
    provider.clearAll();
    try {
      const [{ clearPyMuPDFCache }, { clearGhostscriptCache }] =
        await Promise.all([
          import('../../js/utils/pymupdf-loader'),
          import('../../js/utils/ghostscript-dynamic-loader'),
        ]);
      clearPyMuPDFCache();
      clearGhostscriptCache();
    } catch (err) {
      console.warn("Couldn't clear the engines' caches", err);
    }
    // (BentoPDF filled the fields with the defaults, so a Save after it
    // kept them as custom addresses: they stay empty, the built-in source
    // shown as the placeholder)
    fill();
    for (const r of rows) showResult(r, '');
    ui.toast('Back to the built-in engines');
  });

  // Until WasmProvider is loaded, nothing can be tested or saved
  save.disabled = true;
  reset.disabled = true;
  void import('../../js/utils/wasm-provider')
    .then(({ WasmProvider }) => {
      provider = WasmProvider;
      save.disabled = false;
      reset.disabled = false;
      fill();
    })
    .catch((err) => {
      console.error(err);
      ui.toast(`Couldn't read the engine settings: ${reason(err)}.`);
    });

  return el(
    'div',
    { class: 'es', role: 'group', 'aria-label': 'Engine settings' },
    el(
      'div',
      { class: 'pref-row es-intro' },
      el(
        'span',
        {},
        el('b', {}, 'Engine settings'),
        el(
          'small',
          {},
          'Where PyMuPDF, Ghostscript and CoherentPDF are loaded from (for offline or custom setups). Paperwing uses its built-in sources unless you set your own.'
        )
      )
    ),
    ...engineRows,
    el(
      'small',
      { class: 'es-licence' },
      'PyMuPDF, Ghostscript and CoherentPDF are licensed under AGPL-3.0 or similar copyleft licences.'
    ),
    el('div', { class: 'es-foot' }, reset, save)
  );
}
