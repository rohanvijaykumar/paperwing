/**
 * The basics, as people use them: two PDFs open at once, of the kinds people
 * have (#122: with two large ones open, neither could be saved). In each of
 * the two, back and forth between them: a highlight and a text box, a page
 * turned (the page thumbnails' menu), a form field typed in, Edit bookmarks
 * opened. Both are saved over their files with Ctrl+S, the first is closed,
 * the second changed and saved again, then both are opened again. The app
 * and another reader (pdf-lib) must find every change and every page, no
 * markup or field may be lost, and nothing may have gone wrong on the way.
 *  - two large PDFs (300 MB each)
 *  - markups from other apps (foreign-markups.mjs), and a form
 *  - a digitally signed one (it asks first), and one of scanned pages
 *   node bench/check-everyday.mjs [large|markups|signed]
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { tmpdir } from 'node:os';
import { launch, sleep, tidy } from './harness.mjs';
import { makeForeignMarkups } from './foreign-markups.mjs';
import { makeLargePdf } from './large-pdf.mjs';

const require = createRequire(new URL('../../package.json', import.meta.url));
const {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  PDFString,
  StandardFonts,
} = require('pdf-lib');

const root = mkdtempSync(
  join(process.env.BENCH_TMP || tmpdir(), 'pw-everyday-')
);
const N = PDFName.of;
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
  return !!ok;
};
const until = async (fn, timeout = 30000) => {
  const end = Date.now() + timeout;
  let v;
  while (Date.now() < end) {
    v = await fn().catch(() => null);
    if (v) return v;
    await sleep(200);
  }
  return v;
};

/* The PDFs ------------------------------------------------------------- */
async function textPdf(pages, more) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  for (let i = 0; i < pages; i++) {
    const p = doc.addPage([612, 792]);
    p.drawText(`Page ${i + 1}`, { x: 60, y: 720, size: 24, font });
    for (let k = 0; k < 20; k++)
      p.drawText('A line of text that somebody may want to highlight.', {
        x: 60,
        y: 640 - k * 18,
        size: 12,
        font,
      });
  }
  await more?.(doc);
  return doc;
}
const MAKE = {
  large: (path) => makeLargePdf(path, 300, basename(path)),
  async markups(path) {
    writeFileSync(path, (await makeForeignMarkups()).bytes);
  },
  // (object streams, as today's apps write PDFs)
  async form(path) {
    const doc = await textPdf(3, (doc) => {
      const f = doc.getForm().createTextField('Full name');
      f.addToPage(doc.getPages()[0], { x: 60, y: 200, width: 300, height: 24 });
      const box = doc.getForm().createCheckBox('Agree');
      box.addToPage(doc.getPages()[1], {
        x: 60,
        y: 200,
        width: 20,
        height: 20,
      });
      box.check();
    });
    writeFileSync(path, await doc.save({ useObjectStreams: true }));
  },
  // (a signature's dictionary: whether it's valid doesn't matter here)
  async signed(path) {
    const doc = await textPdf(3, (doc) => {
      const c = doc.context;
      const page = doc.getPages()[2];
      const value = c.register(
        c.obj({
          Type: 'Sig',
          Filter: 'Test.Sig',
          SubFilter: 'ETSI.CAdES.detached',
          ByteRange: [0, 100, 300, 100],
          Contents: PDFHexString.of(randomBytes(64).toString('hex')),
          Name: PDFString.of('Somebody'),
        })
      );
      const field = c.register(
        c.obj({
          Type: 'Annot',
          Subtype: 'Widget',
          FT: 'Sig',
          T: PDFString.of('Signature1'),
          V: value,
          F: 132,
          Rect: [60, 60, 260, 120],
          P: page.ref,
        })
      );
      page.node.set(N('Annots'), c.obj([field]));
      doc.catalog.set(N('AcroForm'), c.obj({ Fields: [field], SigFlags: 3 }));
    });
    writeFileSync(path, await doc.save({ useObjectStreams: false }));
  },
  // (pictures, a megabyte a page, no text)
  scan: (path) => makeLargePdf(path, 12, basename(path)),
};

/* What another reader finds in a file ---------------------------------- */
async function read(path) {
  const doc = await PDFDocument.load(readFileSync(path), {
    updateMetadata: false,
  });
  const kinds = {};
  const texts = [];
  for (const p of doc.getPages())
    for (const ref of p.node.lookupMaybe(N('Annots'), PDFArray)?.asArray() ??
      []) {
      const a = doc.context.lookup(ref);
      if (!(a instanceof PDFDict)) continue;
      const kind = a.get(N('Subtype'))?.toString().slice(1);
      kinds[kind] = (kinds[kind] ?? 0) + 1;
      const c = a.lookup(N('Contents'));
      if (c?.decodeText) texts.push(c.decodeText());
    }
  const fields = {};
  for (const f of doc.getForm().getFields())
    fields[f.getName()] = f.getText?.() ?? f.isChecked?.() ?? '';
  return {
    pages: doc.getPageCount(),
    turned: doc.getPage(0).getRotation().angle,
    kinds,
    texts,
    fields,
  };
}

/* In the app ----------------------------------------------------------- */
async function pair(what, kindA, kindB) {
  console.log(`\n— ${what}`);
  const dir = join(root, kindA);
  mkdirSync(dir);
  const docs = [];
  for (const [i, kind] of [kindA, kindB].entries()) {
    const name = `${'AB'[i]} ${kind}.pdf`;
    const path = join(dir, name);
    await MAKE[kind](path);
    docs.push({ kind, name, path, before: await read(path), notes: [] });
  }
  const app = await launch({ args: [docs[0].path] });
  const { page } = app;
  const wrong = [];
  page.on('pageerror', (e) => wrong.push(String(e?.message ?? e)));
  page.on('console', (m) => {
    // (a thumbnail drawn again before its last picture had loaded drops that
    // one; turn() checks that they all come. And GitHub refuses the update
    // check now and then on a busy CI runner)
    if (/^(blob:|https:\/\/api\.github\.com\/)/.test(m.location()?.url ?? ''))
      return;
    if (m.type() === 'error' && !/Content.Security/.test(m.text()))
      wrong.push(m.text().slice(0, 200));
  });
  await page.setViewport({ width: 1500, height: 950 });

  const shown = () =>
    page.evaluate(() => {
      const v = window.__acro?.viewer;
      return {
        name: document.querySelector('#tabs .tab.is-active .tab-label')
          ?.textContent,
        pages: (v?.current && v.pageInfo(v.current)?.total) || 0,
        busy: !!document.querySelector('#doc-stage.is-loading'),
      };
    });
  const isOpen = (d) =>
    until(async () => {
      const s = await shown();
      return s.name === d.name && !s.busy && s.pages === d.before.pages;
    }, 90000);
  const go = async (d) => {
    await page.evaluate((name) => {
      [...document.querySelectorAll('#tabs .tab')]
        .find((t) => t.querySelector('.tab-label')?.textContent === name)
        ?.click();
    }, d.name);
    await isOpen(d);
    await sleep(400);
  };
  const toasts = (clear) =>
    page.evaluate((clear) => {
      const t = document.querySelector('#toasts');
      const said = t?.textContent ?? '';
      if (clear) t?.replaceChildren();
      return said;
    }, clear);
  const save = async (d) => {
    await toasts(true);
    await page.keyboard.down(MOD);
    await page.keyboard.press('s');
    await page.keyboard.up(MOD);
    let asked = false;
    let spoke = 0;
    const t = Date.now();
    const said = await until(async () => {
      // (a signed one asks first)
      asked =
        (await page.evaluate(() => {
          const b = [...document.querySelectorAll('button')].find(
            (b) => b.textContent.trim() === 'Save anyway'
          );
          b?.click();
          return !!b;
        })) || asked;
      const now = await toasts();
      if (now) spoke ||= Date.now() - t;
      return /Saved |Couldn/.test(now) && now;
    }, 300000);
    check(
      !!said && said.includes(`Saved ${d.name}`),
      `${d.name}: saved`,
      said || 'nothing said'
    );
    // (a large file's save took a minute without a word)
    if (!asked)
      check(
        spoke && spoke < 5000,
        `${d.name}: "Saving…" while it takes a while`,
        `${spoke} ms`
      );
    return asked;
  };
  /** A highlight and a text box on page 1, by the viewer's own commands */
  const markUp = async (d, note, y) => {
    d.notes.push(note);
    await page.evaluate(
      async (note, y) => {
        const v = window.__acro.viewer;
        const a = v.cap('annotation').forDocument(v.docIds.get(v.current));
        const rect = { origin: { x: 60, y }, size: { width: 220, height: 20 } };
        const all = { pageIndex: 0, rect };
        a.createAnnotation(0, {
          ...all,
          type: 9,
          id: crypto.randomUUID(),
          segmentRects: [rect],
          color: '#FFD84D',
          contents: note,
        });
        await new Promise((r) => setTimeout(r, 500));
      },
      note,
      y
    );
  };
  const panel = (id) =>
    page.evaluate((id) => {
      const b = document.querySelector(`#right-rail [data-panel="${id}"]`);
      if (b && b.getAttribute('aria-pressed') !== 'true') b.click();
    }, id);
  /** Page 1 turned, from its thumbnail's menu */
  const turn = async (d) => {
    await panel('sidebar-panel:thumbnails');
    const at = await until(() =>
      page.evaluate(() => {
        const v = window.__acro.viewer;
        let at = null;
        const walk = (root) => {
          for (const el of root.querySelectorAll('*')) {
            if (el.shadowRoot) walk(el.shadowRoot);
            if (
              el.style?.position === 'absolute' &&
              el.querySelector(':scope > div > span') &&
              v.thumbPage(v.current, parseFloat(el.style.top)) === 0
            ) {
              const r = el
                .querySelector(':scope > div > img')
                ?.getBoundingClientRect();
              if (r?.width)
                at = { x: r.x + r.width / 2, y: r.y + r.height / 2 };
            }
          }
        };
        walk(document);
        return at;
      })
    );
    if (at) await page.mouse.click(at.x, at.y, { button: 'right' });
    // (how the document shown has page 1. The undo list isn't counted: edits
    // made quickly become one step as a page is turned)
    const way = () =>
      page.evaluate(() => {
        const v = window.__acro.viewer;
        const { documents } = v.registry.getStore().getState().core;
        return documents[v.docIds.get(v.current)]?.document?.pages[0].rotation;
      });
    const before = await way();
    const chosen = await until(
      () =>
        page.evaluate(() => {
          const b = [...document.querySelectorAll('.popover .menu-item')].find(
            (b) => b.textContent.trim() === 'Rotate clockwise' && !b.disabled
          );
          b?.click();
          return !!b;
        }),
      5000
    );
    const turned =
      chosen &&
      (await until(
        async () => (await way()) === (before + 1) % 4 && !(await shown()).busy,
        90000
      ));
    // (what was there, to tell why)
    check(
      turned,
      `${d.name}: page 1 turned`,
      turned
        ? ''
        : JSON.stringify({
            at,
            chosen,
            before,
            after: await way(),
            ...(await shown()),
            said: await toasts(),
          })
    );
    // (the panel's rows are columns: a comment on the page looks the same
    // otherwise)
    const drawn = await until(() =>
      page.evaluate(() => {
        const pictures = [];
        const walk = (root) => {
          for (const el of root.querySelectorAll('*')) {
            if (el.shadowRoot) walk(el.shadowRoot);
            if (
              el.style?.position === 'absolute' &&
              el.style.flexDirection === 'column' &&
              el.querySelector(':scope > div > span') &&
              el.getClientRects().length
            )
              pictures.push(el.querySelector(':scope > div > img'));
          }
        };
        walk(document);
        return (
          pictures.length > 0 &&
          pictures.every((i) => i?.complete && i.naturalWidth > 0) &&
          pictures.length
        );
      })
    );
    // (which aren't, and what became of their drawing, to tell why)
    const missing = () =>
      page.evaluate(() => {
        const v = window.__acro.viewer;
        const id = v.docIds.get(v.current);
        const tasks = v.registry.getPlugin('thumbnail').taskCaches.get(id);
        const list = [];
        const walk = (root) => {
          for (const el of root.querySelectorAll('*')) {
            if (el.shadowRoot) walk(el.shadowRoot);
            if (
              el.style?.position !== 'absolute' ||
              el.style.flexDirection !== 'column' ||
              !el.querySelector(':scope > div > span') ||
              !el.getClientRects().length
            )
              continue;
            const i = el.querySelector(':scope > div > img');
            if (i?.complete && i.naturalWidth > 0) continue;
            const p = v.thumbPage(v.current, parseFloat(el.style.top));
            const task = tasks?.get(p);
            list.push({
              page: p,
              picture: i ? { src: i.src, complete: i.complete } : null,
              task: task ? { ...task.state, result: undefined } : null,
            });
          }
        };
        walk(document);
        return JSON.stringify(list);
      });
    check(
      drawn,
      `${d.name}: its thumbnails are all drawn`,
      drawn ? `${drawn}` : await missing()
    );
    d.turned = true;
  };
  /** Edit bookmarks opened, and left again (it reads the whole document) */
  const bookmarks = async (d) => {
    await toasts(true);
    const found = await page.evaluate(async () => {
      const box = [
        ...document.querySelectorAll('#left-panel .lp-search input'),
      ].find((i) => i.getClientRects().length);
      if (!box) return 'no search box';
      box.value = 'Edit bookmarks';
      box.dispatchEvent(new Event('input', { bubbles: true }));
      await new Promise((r) => setTimeout(r, 400));
      const t = [...document.querySelectorAll('#left-panel .lp-tool')].find(
        (x) =>
          x.getClientRects().length &&
          x.textContent.trim().startsWith('Edit bookmarks')
      );
      t?.click();
      return t ? 'ok' : 'no tool';
    });
    const ready = await until(
      () =>
        page.evaluate(() => {
          const said = document.querySelector('#toasts')?.textContent ?? '';
          if (/Couldn/.test(said)) return said;
          const left = document.querySelector('#left-panel .bm-left');
          return left?.getClientRects().length &&
            document.querySelector('.bm-search')?.getClientRects().length &&
            !document.querySelector('#doc-stage.is-loading')
            ? 'open'
            : '';
        }),
      90000
    );
    if (process.env.SHOTS)
      await page.screenshot({ path: join(process.env.SHOTS, `${d.name}.png`) });
    check(
      found === 'ok' && ready === 'open',
      `${d.name}: Edit bookmarks opens`,
      `${found}, ${ready || 'nothing after 90 s'}`
    );
    await page.evaluate(() =>
      document
        .querySelector('#left-panel [aria-label="Back to tools"]')
        ?.click()
    );
    await sleep(800);
  };
  const fill = async (d) => {
    const at = await until(() =>
      page.evaluate(async () => {
        const f = [
          ...document
            .querySelector('embedpdf-container')
            .shadowRoot.querySelectorAll('.pwf-layer [data-element-id]'),
        ].find((x) => x.getAttribute('name') === 'Full name');
        if (!f) return null;
        f.scrollIntoView({ block: 'center' });
        await new Promise((r) => setTimeout(r, 300));
        const r = f.getBoundingClientRect();
        return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      })
    );
    check(!!at, `${d.name}: its field is there to click`);
    if (!at) return;
    await page.mouse.click(at.x, at.y);
    await page.keyboard.type('Ada Lovelace');
    await page.keyboard.press('Tab');
    await sleep(400);
  };
  const [a, b] = docs;
  try {
    check(await isOpen(a), `${a.name}: opens`, JSON.stringify(await shown()));
    await app.openFile(b.path);
    check(await isOpen(b), `${b.name}: opens`, JSON.stringify(await shown()));
    await sleep(1500);

    // Changed in turn, back and forth
    for (const d of [b, a]) {
      await go(d);
      await markUp(d, `first in ${d.name}`, 150);
      if (d.kind === 'form') await fill(d);
    }
    for (const d of [b, a]) {
      await go(d);
      await bookmarks(d);
      await go(d);
      await turn(d);
    }
    for (const d of docs) {
      await go(d);
      const asked = await save(d);
      if (d.kind === 'signed')
        check(asked, `${d.name}: asks before its signature goes`);
    }

    // One closed, the other changed and saved again
    await page.evaluate((name) => {
      [...document.querySelectorAll('#tabs .tab')]
        .find((t) => t.querySelector('.tab-label')?.textContent === name)
        ?.querySelector('.tab-close')
        ?.click();
    }, a.name);
    check(
      await until(() =>
        page.evaluate(
          (name) =>
            ![...document.querySelectorAll('#tabs .tab-label')].some(
              (t) => t.textContent === name
            ),
          a.name
        )
      ),
      `${a.name}: closes, saved`
    );
    await go(b);
    await markUp(b, `second in ${b.name}`, 200);
    await save(b);

    // What's in the files
    for (const d of docs) {
      const now = await read(d.path);
      const was = d.before;
      check(now.pages === was.pages, `${d.name}: all its pages`, now.pages);
      check(now.turned === 90, `${d.name}: page 1 turned in the file`);
      check(
        d.notes.every((n) => now.texts.includes(n)),
        `${d.name}: what was added is in the file`,
        `${now.texts.length} notes`
      );
      const lost = Object.entries(was.kinds)
        // (a pop-up is made anew with the note it belongs to)
        .filter(([k, n]) => k !== 'Popup' && (now.kinds[k] ?? 0) < n)
        .map(([k, n]) => `${k} ${n} → ${now.kinds[k] ?? 0}`);
      check(!lost.length, `${d.name}: none of its own lost`, lost.join(', '));
      if (d.kind === 'form')
        check(
          now.fields['Full name'] === 'Ada Lovelace' &&
            now.fields.Agree === true,
          `${d.name}: its fields`,
          JSON.stringify(now.fields)
        );
    }

    // Opened again, in the app
    await page.evaluate(() =>
      document.querySelector('#tabs .tab.is-active .tab-close')?.click()
    );
    await sleep(800);
    for (const d of docs) {
      await app.openFile(d.path);
      check(await isOpen(d), `${d.name}: opens again`);
      const found = await until(
        () =>
          page.evaluate(async (notes) => {
            const v = window.__acro.viewer;
            const doc = v
              .cap('document-manager')
              .getDocument(v.docIds.get(v.current));
            const list = await v.registry
              .getEngine()
              .getPageAnnotations(doc, doc.pages[0])
              .toPromise();
            const texts = list.map((m) => m.contents);
            return notes.every((n) => texts.includes(n));
          }, d.notes),
        20000
      );
      check(found, `${d.name}: with what was added`);
    }
    check(!wrong.length, 'nothing went wrong on the way', wrong.join(' | '));
  } catch (e) {
    check(false, 'the bench ran', String(e?.stack ?? e).slice(0, 500));
  }
  await app.close();
}

const PAIRS = {
  large: ['two large PDFs', 'large', 'large'],
  markups: ["other apps' markups, and a form", 'markups', 'form'],
  signed: ['a signed PDF, and scanned pages', 'signed', 'scan'],
};
const only = process.argv.slice(2);
for (const [key, args] of Object.entries(PAIRS))
  if (!only.length || only.includes(key)) await pair(...args);
await tidy(root);
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
