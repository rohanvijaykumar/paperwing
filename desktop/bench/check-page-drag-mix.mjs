/**
 * Dragging pages together with the rest of the app, with the real pointer
 * and keys, the results read back from the document or the saved file:
 *   node bench/check-page-drag-mix.mjs
 * - undo: drags among comments, turned and deleted pages, in one list:
 *   Ctrl+Z all the way back and Redo all the way forward, in both documents;
 *   Redo after a message's Undo; a new drag after Undo
 * - save: Ctrl+S writes the pages dragged in, with their comments, links and
 *   form values; the document they came from has nothing to save; Undo still
 *   works after it
 * - crash: pages moved to another document are in both recovered copies
 * - marks: comments, and redaction marks not applied yet, go along; Save
 *   then asks about the marks where they are now
 * - forms: a value typed a moment ago goes along; a field whose name the
 *   other document has already keeps its own value; both still fill in
 * - signed: copying a page out of a signed document leaves it as it was,
 *   byte for byte; a page put into one makes Save ask
 * - locked: a password-protected document's pages stay, and it says why
 * - sign, prepare: Fill & Sign and Prepare a form with things placed and not
 *   applied yet: they stay on their page when pages move, come or go
 * - request: Request signature with fields for two people placed, and one of
 *   the document's own changed, none of it in the document yet: all of it
 *   stays on its page, a copied page's field is the same person's, and the
 *   PDF emailed has each where it was put
 * - tools: with Delete pages, Rotate, Crop, Redact, Annotate, Measure,
 *   Compare, Edit text or Organize open: pages picked still fill the tool's
 *   range, drags still work, and the tool still does its job after one
 * - tabs: tabs still change places; a document closed, or another shown by
 *   its shortcut, during a drag; keys that would change the document wait
 * - busy: a document being worked on says so
 * - views: two pages side by side, the split view, a small window, dark
 * - organize: Organize pages' own actions, its drags and the thumbnails' in
 *   one list, undone and redone; every page moved to another document
 * - after: once a page is in: found by Find text, its comment in the
 *   comments panel, in the print dialog's count and in a shared copy
 * - layers: what a hidden layer hides stays hidden, in another document and
 *   dragged out
 * - touch: a held finger drags from the grid
 * - large: a page of 80 MB goes out
 * check-page-drag.mjs covers dragging by itself.
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFHexString,
  PDFName,
  StandardFonts,
} from 'pdf-lib';
import { editCommands, launch, sleep, tidy } from './harness.mjs';
import {
  COPY,
  H,
  MOD,
  W,
  are,
  begin,
  cdp,
  cell,
  check,
  clearToasts,
  closeTool,
  dragged,
  errors,
  failures,
  front,
  go,
  label,
  lift,
  log,
  page,
  pages,
  pickTool,
  said,
  show,
  tabAt,
  tabs,
  thumb,
  thumbnails,
  toasts,
  undo,
  until,
  widths,
} from './page-drag-lib.mjs';

const TMP = process.env.BENCH_TMP || tmpdir();
mkdirSync(TMP, { recursive: true });
const root = mkdtempSync(join(TMP, 'pw-drag-mix-'));
const N = PDFName.of;
/** Only these parts (PAGE_DRAG_ONLY=undo,forms), all of them otherwise */
const only = process.env.PAGE_DRAG_ONLY?.split(',');
const A = [400, 401, 402, 403, 404, 405];
const B = [500, 501, 502, 503];

/* The files ------------------------------------------------------------- */

/** Page i is (width + i) points wide and says so */
async function make(file, count, width, extra) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < count; i++)
    doc.addPage([width + i, 520]).drawText(`${width + i}`, {
      x: 30,
      y: 440,
      size: 36,
      font,
    });
  await extra?.(doc, font);
  writeFileSync(file, await doc.save());
  return file;
}
const text = (doc, name, value, i) => {
  const f = doc.getForm().createTextField(name);
  f.setText(value);
  f.addToPage(doc.getPage(i), { x: 40, y: 300, width: 200, height: 26 });
};

/* Reading back ---------------------------------------------------------- */

const has = (d, k) => d.lookup(N(k));
/** A document's pages: "width" and, after it, what's on the page ("401
 *  Square Redact"); form widgets as name=value */
async function read(bytes) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  return doc.getPages().map((p) => {
    const list = p.node.lookup(N('Annots'));
    const out = [String(Math.round(p.getWidth()))];
    const turn = p.getRotation().angle;
    if (turn) out[0] += `@${turn}`;
    for (const a of list instanceof PDFArray ? list.asArray() : []) {
      const d = doc.context.lookup(a);
      if (!(d instanceof PDFDict)) continue;
      const sub = has(d, 'Subtype')?.decodeText?.();
      if (sub === 'Popup') continue;
      if (sub !== 'Widget') {
        out.push(sub);
        continue;
      }
      const up = has(d, 'Parent');
      const of = (k) => has(d, k) ?? (up instanceof PDFDict && has(up, k));
      const v = of('V');
      out.push(
        `${of('T')?.decodeText?.()}=${v?.decodeText ? v.decodeText() : ''}`
      );
    }
    return out.join(' ');
  });
}
/** The document in front, as it is now */
const now = async () => {
  const b64 = await page.evaluate(async () => {
    const v = window.__acro.viewer;
    const u = new Uint8Array(await v.exportBytes(v.current));
    let s = '';
    for (let i = 0; i < u.length; i += 0x8000)
      s += String.fromCharCode(...u.subarray(i, i + 0x8000));
    return btoa(s);
  });
  return read(Buffer.from(b64, 'base64'));
};
/** The document in front becomes this */
const becomes = async (want, what) => {
  let got;
  for (const end = Date.now() + 15000; Date.now() < end; ) {
    got = (await now().catch(() => [])).join(' | ');
    if (got === want.join(' | ')) break;
    await sleep(150);
  }
  await sleep(250);
  const ok = got === want.join(' | ');
  return check(ok, what, ok ? got : `${got}\n       not ${want.join(' | ')}`);
};
const steps = () =>
  page.evaluate(() => window.__acro.undoState(window.__acro.viewer.current));
const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
const dirty = (name) =>
  page.evaluate(
    (name) =>
      [...document.querySelectorAll('.tab')]
        .find((t) => t.querySelector('.tab-label').textContent === name)
        ?.classList.contains('is-dirty'),
    name
  );
const key = async (k, ...mods) => {
  for (const m of mods) await page.keyboard.down(m);
  // (⌘A in a text box on a Mac comes from its Edit menu)
  await page.keyboard.press(k, mods.includes(MOD) ? editCommands(k) : {});
  for (const m of [...mods].reverse()) await page.keyboard.up(m);
};
const press = (name) =>
  page.evaluate(
    (name) =>
      [...document.querySelectorAll('.dlg button')]
        .find((b) => b.textContent.trim().startsWith(name))
        ?.click() ?? !!document.querySelector('.dlg'),
    name
  );
/** A comment on a page (0-based), made in the viewer: one Undo step */
const mark = async (index, type = 5, more = {}) => {
  const before = (await steps()).undo.length;
  await page.evaluate(
    (index, type, more) => {
      const v = window.__acro.viewer;
      v.cap('annotation')
        .forDocument(v.docIdOf(v.current))
        .createAnnotation(index, {
          id: crypto.randomUUID(),
          type,
          pageIndex: index,
          rect: {
            origin: { x: 60, y: 150 },
            size: { width: 120, height: 60 },
          },
          color: '#FF0000',
          strokeColor: '#FF0000',
          strokeWidth: 3,
          opacity: 1,
          segmentRects: [],
          created: new Date(),
          ...more,
        });
    },
    index,
    type,
    more
  );
  await until(
    (n) =>
      window.__acro.undoState(window.__acro.viewer.current).undo.length > n,
    before
  );
  await sleep(500);
};
/** Page `n`'s thumbnail dragged among this document's own */
const move = async (n, to, below = true) => {
  await lift(await thumb(n));
  const t = await thumb(to);
  await go(t.x, below ? t.bottom - 4 : t.top + 4);
  await page.mouse.up();
};
/** …into another open document, before its page `to` */
const across = async (n, name, to, shift = false) => {
  const t = await tabAt(name);
  await lift(await thumb(n));
  await go(t.x, t.y, 4);
  const ok = await until(
    (name) =>
      document.querySelector('.tab.is-active .tab-label').textContent ===
        name && window.__drag.thumbs().length >= 2,
    name
  );
  if (!ok) throw new Error(`${name} didn't come to the front`);
  await sleep(500);
  const at = await thumb(to);
  if (shift) await page.keyboard.down('Shift');
  await go(at.x, at.top + 4);
  await page.mouse.up();
  if (shift) await page.keyboard.up('Shift');
};
const menu = async (n, item) => {
  const t = await thumb(n);
  await page.mouse.click(t.x, t.y, { button: 'right' });
  await sleep(250);
  return page.evaluate((item) => {
    const b = [...document.querySelectorAll('.popover .menu-item')].find(
      (b) => b.textContent.trim() === item && !b.disabled
    );
    b?.click();
    return !!b;
  }, item);
};

const thumbnailsShown = () =>
  until(() => window.__drag.thumbs().length >= 2, undefined, 6000);

/** The thumbnails in view: their middle and top */
const near = () =>
  page.evaluate(() =>
    window.__drag
      .thumbs()
      .map((t) => {
        const r = t.el.querySelector('img').getBoundingClientRect();
        return {
          n: t.n,
          x: r.x + r.width / 2,
          y: r.y + Math.min(r.height / 2, 60),
          top: r.y,
        };
      })
      .filter((t) => t.top > 0 && t.top < innerHeight - 60)
      .sort((a, b) => a.n - b.n)
  );
const thumbnailsHere = async () => {
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    if (v.activePanel(v.current)?.tab !== 'thumbnails')
      v.toggleSidebar(v.current, 'sidebar-panel', 'thumbnails');
  });
  await until(() => window.__drag.thumbs().length >= 1);
  await sleep(700);
};

const typedPages = () =>
  page.evaluate(
    () =>
      [...document.querySelectorAll('#left-panel input[type="text"]')].find(
        (i) => i.getClientRects().length && !i.closest('.lp-search')
      )?.value
  );
/** Where a page (0-based) is on the screen, scrolled into view */
const pageBox = async (i) => {
  await page.evaluate((i) => {
    const v = window.__acro.viewer;
    v.goToPage(v.current, i + 1);
  }, i);
  await sleep(1200);
  return page.evaluate((i) => {
    const b = window.__acro
      .pageBox(window.__acro.viewer.current, i)
      ?.getBoundingClientRect();
    return b && { x: b.x, y: b.y, w: b.width, h: b.height };
  }, i);
};

/** The text of a page (0-based) of the document in front */
const textOf = (i) =>
  page.evaluate(async (i) => {
    const v = window.__acro.viewer;
    const { engine, doc } = v.engineDoc(v.current);
    return engine.extractText(doc, [i]).toPromise();
  }, i);

/* Each part starts the app anew, with files of its own ------------------- */

let app;
let dir;
const part = async (name, files, run, opts = {}) => {
  if (only && !only.includes(name)) return;
  console.log(`\n${name}`);
  dir = join(root, name);
  const profile = join(dir, 'profile');
  mkdirSync(join(dir, 'saved'), { recursive: true });
  mkdirSync(profile);
  try {
    const paths = await files();
    app = await launch({
      profile,
      args: [paths[0]],
      env: {
        PAPERWING_DRAG_DRY_RUN: '1',
        PAPERWING_SHARE_DRY_RUN: '1',
        PAPERWING_TEST_SAVE_DIR: join(dir, 'saved'),
      },
    });
    await begin(app, profile);
    await until(() => window.__drag.pages().length > 0);
    for (const [k, f] of paths.slice(1).entries()) {
      await app.openFile(f);
      await until((n) => document.querySelectorAll('.tab').length === n, k + 2);
      if (!opts.asks) await until(() => window.__drag.pages().length > 0);
      await sleep(700);
    }
    await run(paths, profile);
  } catch (e) {
    check(false, `${name} ran to its end`, String(e.stack ?? e).slice(0, 500));
    await page
      .screenshot({ path: join(TMP, `drag-mix-${name}.png`) })
      .catch(() => {});
    await page.mouse.up().catch(() => {});
  } finally {
    await page
      ?.evaluate(() => {
        // (nothing to save: it closes at once)
        window.onbeforeunload = null;
      })
      .catch(() => {});
    app?.child.kill('SIGKILL');
    await sleep(800);
  }
};
const two = async () => [
  await make(join(dir, 'Alpha.pdf'), 6, 400),
  await make(join(dir, 'Beta.pdf'), 4, 500),
];
const both = async () => {
  await show('Beta.pdf');
  await thumbnails(true);
  await show('Alpha.pdf');
  await thumbnails(true);
};

/* ----------------------------------------------------------------------- */

await part('undo', two, async () => {
  await both();
  const states = [await now()];
  const did = async (what) => {
    await sleep(500);
    states.push(await now());
    const n = (await steps()).undo.length;
    check(n === states.length - 1, `${what}: one step`, `${n}`);
  };
  await mark(1);
  await did('a comment on page 2');
  await move(2, 4);
  await are([400, 402, 403, 401, 404, 405], 'its page dragged after page 4');
  await did('the drag');
  check(await menu(1, 'Rotate clockwise'), 'page 1 turned from the menu');
  await until(
    () =>
      window.__acro.undoState(window.__acro.viewer.current).undo.length === 3
  );
  await did('the turn');
  await mark(3, 6);
  await did('another comment on the page moved');
  await page.keyboard.down(COPY);
  await move(4, 1, false);
  await page.keyboard.up(COPY);
  await are(
    [401, 400, 402, 403, 401, 404, 405],
    'that page copied to the front'
  );
  await did('the copy');
  check(await menu(3, 'Delete page'), 'page 3 deleted');
  await are([401, 400, 403, 401, 404, 405], 'it is gone');
  await did('the deletion');
  await across(1, 'Beta.pdf', 2, true);
  await until(() => window.__drag.pages().length === 5);
  await sleep(800);
  const betaAfter = await now();
  check(
    betaAfter[1] === '401 Square Circle',
    'moved to Beta with both comments',
    betaAfter.join(' | ')
  );
  await show('Alpha.pdf');
  await are([400, 403, 401, 404, 405], 'and left Alpha');
  await did('the move');
  console.log(`     (${(await steps()).undo.join(' | ')})`);

  for (let i = states.length - 2; i >= 0; i--) {
    await key('z', MOD);
    await becomes(states[i], `Ctrl+Z, ${i} left`);
  }
  check((await steps()).undo.length === 0, 'nothing left to undo');
  for (let i = 1; i < states.length; i++) {
    await key('z', MOD, 'Shift');
    await becomes(states[i], `Redo ${i}`);
  }
  check((await steps()).redo.length === 0, 'nothing left to redo');
  await show('Beta.pdf');
  await becomes(betaAfter, "Beta wasn't touched by any of it");
  await key('z', MOD);
  await are(B, 'its own Ctrl+Z takes the page out');
  await key('z', MOD, 'Shift');
  await becomes(betaAfter, 'and Redo puts it back, comments and all');
  // The message's Undo, then Redo in each
  await clearToasts();
  await across(5, 'Alpha.pdf', 1, true);
  await said('Moved page 5 from Beta.pdf');
  await are([503, 400, 403, 401, 404, 405], 'a page moved the other way');
  await page.evaluate(() =>
    [...document.querySelectorAll('#toasts .toast')]
      .find((t) => t.textContent.includes('Moved'))
      .querySelector('button')
      .click()
  );
  await are([400, 403, 401, 404, 405], "the message's Undo takes it out");
  await key('z', MOD, 'Shift');
  await are([503, 400, 403, 401, 404, 405], 'Redo brings it in again');
  await show('Beta.pdf');
  await are([500, 401, 501, 502, 503], 'back in Beta since that Undo');
  await key('z', MOD, 'Shift');
  await are([500, 401, 501, 502], 'and Redo takes it out again');
  await key('z', MOD);
  await are([500, 401, 501, 502, 503], 'Undo once more');
  await move(1, 3);
  await are([401, 501, 500, 502, 503], 'a new drag after Undo');
  check((await steps()).redo.length === 0, 'which leaves nothing to redo');
});

await part(
  'save',
  async () => [
    await make(join(dir, 'Alpha.pdf'), 6, 400, (doc) => {
      text(doc, 'city', 'Lisbon', 1);
      doc
        .getPage(1)
        .node.lookup(N('Annots'))
        .push(
          doc.context.register(
            doc.context.obj({
              Type: 'Annot',
              Subtype: 'Link',
              Rect: [30, 40, 90, 60],
              Border: [0, 0, 0],
              A: {
                S: 'URI',
                URI: PDFHexString.fromText('https://example.org'),
              },
            })
          )
        );
    }),
    await make(join(dir, 'Beta.pdf'), 4, 500),
  ],
  async ([alpha, beta]) => {
    await both();
    const was = hash(alpha);
    await mark(1);
    await across(2, 'Beta.pdf', 3);
    await until(() => window.__drag.pages().length === 5);
    await sleep(700);
    check((await dirty('Beta.pdf')) === true, 'Beta has something to save');
    await key('s', MOD);
    await until(
      () =>
        !document.querySelector('.tab.is-active').classList.contains('is-dirty')
    );
    const file = await read(readFileSync(beta));
    check(
      file.join(' | ') ===
        '500 | 501 | 401 city=Lisbon Link Square | 502 | 503',
      'Ctrl+S: the file has the page, its field, link and comment',
      file.join(' | ')
    );
    await undo();
    await are(B, 'Undo still works after saving');
    check(
      (await dirty('Beta.pdf')) === true,
      'and there is something to save again'
    );
    await key('z', MOD, 'Shift');
    await are([500, 501, 401, 502, 503], 'Redo');
    check(hash(alpha) === was, "Alpha's file is as it was");
    // Out of a document that has nothing to save: it still hasn't
    await show('Beta.pdf');
    await key('s', MOD);
    await sleep(1500);
    const n = log().length;
    await lift(await thumb(1));
    await go(W + 40, 300);
    await dragged(n);
    await page.mouse.up();
    check(
      (await dirty('Beta.pdf')) === false,
      'dragging out leaves nothing to save'
    );
  }
);

await part('crash', two, async (paths, profile) => {
  await both();
  await across(2, 'Beta.pdf', 1, true);
  await are([401, ...B], 'a page moved to Beta');
  // (each document's recovery copy is written a few seconds after a change)
  const recovery = join(profile, 'recovery');
  const ready = () => {
    if (!existsSync(recovery)) return 0;
    return JSON.stringify(statSync(recovery)).length;
  };
  for (let i = 0; i < 60 && !ready(); i++) await sleep(250);
  await sleep(9000);
  app.child.kill('SIGKILL');
  await sleep(1500);
  app = await launch({ profile, env: { PAPERWING_DRAG_DRY_RUN: '1' } });
  await begin(app, profile);
  await until(
    () =>
      [...document.querySelectorAll('.tab .tab-label')].filter((t) =>
        t.textContent.includes('(Recovered)')
      ).length === 2,
    undefined,
    30000
  );
  const names = await tabs();
  check(
    names.filter((n) => n.includes('(Recovered)')).length === 2,
    'after a crash, both documents are recovered',
    names.join(' | ')
  );
  for (const [name, want] of [
    ['Alpha (Recovered).pdf', [400, 402, 403, 404, 405]],
    ['Beta (Recovered).pdf', [401, ...B]],
  ]) {
    await show(name);
    await until(() => window.__drag.pages().length > 0);
    await are(want, `${name} has its pages`);
  }
});

await part('marks', two, async ([, beta]) => {
  await both();
  await mark(0, 28, { color: '#000000', strokeColor: undefined });
  await mark(0, 5, {
    rect: { origin: { x: 220, y: 330 }, size: { width: 90, height: 50 } },
  });
  await across(1, 'Beta.pdf', 1);
  await until(() => window.__drag.pages().length === 5);
  await becomes(
    ['400 Redact Square', ...B.map(String)],
    'a redaction mark and a comment go along'
  );
  await key('s', MOD);
  check(
    !!(await until(() =>
      document.querySelector('.dlg')?.textContent.includes('Apply redactions?')
    )),
    'Save there asks about the mark'
  );
  await press('Apply and save');
  await until(
    () =>
      !document.querySelector('.tab.is-active').classList.contains('is-dirty')
  );
  const file = await read(readFileSync(beta));
  check(
    file[0] === '400 Square',
    'applied and saved, the comment kept',
    file.join(' | ')
  );
  await show('Alpha.pdf');
  check(
    (await now())[0] === '400 Redact Square',
    'the first document still has its mark'
  );
});

await part(
  'forms',
  async () => [
    await make(join(dir, 'Alpha.pdf'), 6, 400, (doc) => {
      text(doc, 'name', 'Ada', 1);
      text(doc, 'other', 'here', 2);
    }),
    await make(join(dir, 'Beta.pdf'), 4, 500, (doc) =>
      text(doc, 'name', 'Bob', 0)
    ),
  ],
  async ([, beta]) => {
    await both();
    const field = async (name, value) => {
      const at = await page.evaluate(async (name) => {
        const root = window.__acro.viewer.shadow();
        const i = [...root.querySelectorAll('.pwf-layer input')].find(
          (i) => i.name === name && i.getClientRects().length
        );
        i?.scrollIntoView({ block: 'center' });
        await new Promise((r) => setTimeout(r, 400));
        const r = i?.getBoundingClientRect();
        return r && { x: r.x + r.width / 2, y: r.y + r.height / 2 };
      }, name);
      if (!at) return false;
      await page.mouse.click(at.x, at.y);
      await key('a', MOD);
      await page.keyboard.type(value);
      return true;
    };
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      v.goToPage(v.current, 2);
    });
    await sleep(1200);
    check(await field('name', 'Grace'), 'a value typed in the form on page 2');
    await across(2, 'Beta.pdf', 2);
    await until(() => window.__drag.pages().length === 5);
    await sleep(800);
    const got = await now();
    check(
      got[0] === '500 name=Bob' && /^401 name\S*=Grace$/.test(got[1]),
      'dragged at once, the page has what was just typed, and Beta keeps its own value',
      got.join(' | ')
    );
    const renamed = got[1].split(' ')[1].split('=')[0];
    await sleep(800);
    check(
      await field(renamed, 'Linus'),
      'the field that came along can be filled in'
    );
    await page.keyboard.press('Tab');
    await sleep(600);
    await key('s', MOD);
    await until(
      () =>
        !document.querySelector('.tab.is-active').classList.contains('is-dirty')
    );
    const file = await read(readFileSync(beta));
    check(
      file[0] === '500 name=Bob' && file[1] === `401 ${renamed}=Linus`,
      'and is saved, the other one left alone',
      file.join(' | ')
    );
  }
);

await part(
  'signed',
  async () => {
    const [plain, signed] = await two();
    // (a signature as far as Paperwing asks before saving goes)
    await make(signed, 4, 500, (doc) => {
      const ctx = doc.context;
      const sig = ctx.register(
        ctx.obj({
          Type: 'Sig',
          Filter: 'Bench.None',
          SubFilter: 'bench.none',
          ByteRange: [0, 10, 20, 30],
          Contents: PDFHexString.of('00'.repeat(32)),
        })
      );
      const field = ctx.register(
        ctx.obj({
          Type: 'Annot',
          Subtype: 'Widget',
          FT: 'Sig',
          T: PDFHexString.fromText('Signature1'),
          Rect: [300, 40, 420, 90],
          V: sig,
          F: 132,
          P: doc.getPage(0).ref,
        })
      );
      doc.getPage(0).node.set(N('Annots'), ctx.obj([field]));
      doc.catalog.set(N('AcroForm'), ctx.obj({ Fields: [field], SigFlags: 3 }));
    });
    // (its dictionary readable, as signing leaves it)
    const doc = await PDFDocument.load(readFileSync(signed));
    writeFileSync(signed, await doc.save({ useObjectStreams: false }));
    return [plain, signed];
  },
  async ([, signed]) => {
    const was = hash(signed);
    await show('Alpha.pdf');
    await thumbnails(true);
    await show('Beta.pdf');
    await thumbnails(true);
    const n = log().length;
    await lift(await thumb(2));
    await go(W + 40, 300);
    check(!!(await dragged(n)), 'a page of a signed document goes out');
    await page.mouse.up();
    await across(3, 'Alpha.pdf', 1);
    await are([502, ...A], 'and into another');
    await show('Beta.pdf');
    check(
      (await dirty('Beta.pdf')) === false && hash(signed) === was,
      'the signed one has nothing to save'
    );
    await show('Alpha.pdf');
    await across(2, 'Beta.pdf', 1);
    await are([400, ...B], 'a page put into it');
    await key('s', MOD);
    check(
      !!(await until(() =>
        document
          .querySelector('.dlg')
          ?.textContent.includes('Save changes to a signed document?')
      )),
      'Save asks first'
    );
    await press('Cancel');
    await sleep(500);
    check(hash(signed) === was, 'Cancel: the file is as it was');
  }
);

await part(
  'locked',
  async () => {
    const [alpha] = await two();
    const locked = join(dir, 'Locked.pdf');
    writeFileSync(
      locked,
      readFileSync(
        fileURLToPath(
          new URL('../../src/tests/fixtures/protected.pdf', import.meta.url)
        )
      )
    );
    return [alpha, locked];
  },
  async () => {
    await until(() => document.querySelector('.dlg input[type=password]'));
    await page.type('.dlg input[type=password]', 'secret');
    await page.keyboard.press('Enter');
    await until(() => window.__drag.pages().length > 0);
    await sleep(800);
    const count = (await pages()).length;
    check(count > 0, 'the protected document is open', String(count));
    await thumbnails(true);
    await clearToasts();
    const n = log().length;
    await lift(await thumb(1));
    await go(W + 40, 300);
    check(
      !!(await said("Pages of a password-protected PDF can't be copied here")),
      'dragged out: it says why not',
      (await toasts()).join(' | ')
    );
    await page.mouse.up();
    check(log().length === n, 'and nothing has left');
    await clearToasts();
    const t = await tabAt('Alpha.pdf');
    await lift(await thumb(1));
    await go(t.x, t.y, 3);
    await page.mouse.up();
    check(
      !!(await said("Pages of a password-protected PDF can't be copied here")),
      'into another: the same',
      (await toasts()).join(' | ')
    );
    await show('Alpha.pdf');
    check((await pages()).join() === A.join(), 'which has not changed');
    await thumbnails(true);
    await clearToasts();
    const l = await tabAt('Locked.pdf');
    await lift(await thumb(1));
    await go(l.x, l.y, 3);
    await page.mouse.up();
    check(
      !!(await said("Pages of a password-protected PDF can't be changed here")),
      'a page put into it: it says why not',
      (await toasts()).join(' | ')
    );
    await sleep(500);
    await show('Locked.pdf');
    check((await pages()).length === count, 'and it has not changed');
  },
  { asks: true }
);

await part('sign', two, async ([alpha]) => {
  await both();
  await pickTool('Fill & Sign');
  await until(() =>
    document.querySelector('#quickbar .qb-btn[aria-label="Check"]')
  );
  await sleep(600);
  await thumbnails(true);
  const put = async (i) => {
    await page.click('#quickbar .qb-btn[aria-label="Check"]');
    const b = await pageBox(i);
    await page.mouse.click(b.x + b.w * 0.4, Math.max(b.y, 130) + 160);
    await sleep(500);
    await page.keyboard.press('Escape');
    await sleep(200);
  };
  const placed = () =>
    page.evaluate(
      () => window.__acro.viewer.shadow().querySelectorAll('.fs-item').length
    );
  await put(1);
  check(
    (await placed()) >= 1,
    'a check mark placed on page 2, not applied yet'
  );
  const plain = await steps();
  // Dragged about in the window it stays unapplied; dragged out, the page
  // goes with it
  await lift(await thumb(2));
  await go(700, 400);
  await sleep(1200);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  check(
    (await placed()) >= 1 && (await steps()).undo.length === 0,
    'a drag that ends in the window leaves it unapplied'
  );
  await move(5, 1, false);
  await are([404, 400, 401, 402, 403, 405], 'page 5 dragged to the front');
  await page.evaluate(() =>
    [...document.querySelectorAll('#toasts .toast')].forEach((t) => t.remove())
  );
  await across(6, 'Beta.pdf', 1);
  await are([405, ...B], 'the last page copied to Beta');
  await show('Alpha.pdf');
  await sleep(500);
  await key('s', MOD);
  await until(
    () =>
      !document.querySelector('.tab.is-active').classList.contains('is-dirty')
  );
  await sleep(500);
  const file = await inked(readFileSync(alpha));
  check(
    file.join() === '401',
    'saved: the check mark is on the page it was put on',
    file.join()
  );
  check(
    plain.undo.length === 0,
    'and placing it was not a step of the document'
  );
  await put(3);
  check((await placed()) >= 1, 'another one placed');
  const n = log().length;
  await thumbnails(true);
  await lift(await thumb(4));
  await go(W + 40, 300);
  const out = await dragged(n);
  await page.mouse.up();
  check(
    !!out && (await inked(readFileSync(out))).join() === '402',
    'dragged out, the page has the mark placed on it',
    out && (await widths(out)).join()
  );
  await are([404, 400, 401, 402, 403, 405], 'the document has the same pages');
});

/** The pages (by width) with something drawn on them besides their number */
async function inked(bytes) {
  const doc = await PDFDocument.load(bytes, { updateMetadata: false });
  return doc
    .getPages()
    .filter((p) => {
      const c = p.node.lookup(N('Contents'));
      const many = c instanceof PDFArray && c.size() > 1;
      const a = p.node.lookup(N('Annots'));
      return many || (a instanceof PDFArray && a.size() > 0);
    })
    .map((p) => Math.round(p.getWidth()));
}

await part('prepare', two, async ([alpha]) => {
  await both();
  await pickTool('Prepare a form');
  await until(() =>
    document.querySelector('#left-panel .tp-tool-btn[data-type="text"]')
  );
  await sleep(1500);
  await thumbnails(true);
  await page.evaluate(() =>
    document.querySelector('#left-panel .tp-tool-btn[data-type="text"]').click()
  );
  const b = await pageBox(1);
  await page.mouse.click(b.x + b.w * 0.4, Math.max(b.y, 130) + 160);
  await sleep(600);
  const fields = () =>
    page.evaluate(() =>
      window
        .__formPrep(window.__acro.viewer.current)
        .fields.map((f) => f.pageIndex)
    );
  check(
    (await fields()).join() === '1',
    'a field added on page 2, not applied yet',
    (await fields()).join()
  );
  // (its properties took the thumbnails' place)
  await thumbnails(true);
  await move(5, 1, false);
  await are([404, 400, 401, 402, 403, 405], 'page 5 dragged to the front');
  await sleep(800);
  const got = await now();
  check(
    /^401 \S+=/.test(got[2]) && got.filter((g) => /=/.test(g)).length === 1,
    'the field is in the document, on the page it was put on',
    got.join(' | ')
  );
  check(
    (await steps()).undo.join().includes('Added 1 field'),
    'as a step of its own',
    (await steps()).undo.join(' | ')
  );
  check(
    (await fields()).join() === '2',
    'and can still be changed there',
    (await fields()).join()
  );
  void alpha;
});

await part(
  'request',
  async () => [
    await make(join(dir, 'Alpha.pdf'), 6, 400, (doc) =>
      text(doc, 'Ship to', '', 2)
    ),
    await make(join(dir, 'Beta.pdf'), 4, 500),
  ],
  async (_paths, profile) => {
    await both();
    await pickTool('Request signature');
    await until(() => document.querySelector('#rq-name-0'));
    await until(
      () => window.__formPrep(window.__acro.viewer.current)?.fields.length === 1
    );
    await sleep(600);
    const press = async (sel) => {
      await page.$eval(sel, (e) => e.scrollIntoView({ block: 'center' }));
      await sleep(150);
      await page.click(sel);
      await sleep(200);
    };
    const type = async (sel, value) => {
      await press(sel);
      await page.keyboard.type(value);
    };
    const place = async (what, i) => {
      const b = await pageBox(i);
      await press(`#left-panel .tp-tool-btn[data-type="${what}"]`);
      await page.mouse.click(b.x + b.w * 0.4, Math.max(b.y, 130) + 160);
      await sleep(400);
    };
    /** Each field: what it is, its page's width, whose, and its hint */
    const fields = () =>
      page.evaluate(() => {
        const widths = window.__drag.pages();
        return window
          .__formPrep(window.__acro.viewer.current)
          .fields.map((f) =>
            [f.name, widths[f.pageIndex], f.signer ?? 0, f.hint ?? ''].join(' ')
          )
          .sort()
          .join(' | ');
      });
    const stay = async (want, what) => {
      for (let i = 0; i < 60 && (await fields()) !== want; i++)
        await sleep(100);
      const got = await fields();
      check(got === want, what, got === want ? '' : `${got}, not ${want}`);
    };
    await type('#rq-name-0', 'Sam Lee');
    await type('#rq-email-0', 'sam@example.com');
    await place('text', 0);
    await press('#rq-add');
    await page.keyboard.type('Priya Shah');
    await type('#rq-email-1', 'priya@example.com');
    await place('signature', 1);
    // (one of the document's own, changed here)
    const own = await page.evaluate(
      () =>
        window
          .__formPrep(window.__acro.viewer.current)
          .fields.find((f) => f.name === 'Ship to').id
    );
    await press(`.ffp-row[data-id="${own}"]`);
    await type('#rqs-hint', 'Street and town');
    await page.keyboard.press('Tab');
    await sleep(300);
    const all =
      'Ship to 402 0 Street and town | Signature 401 1  | Text field 400 0 ';
    await stay(all, 'fields for two people, and one of its own changed');

    await thumbnails(true);
    await move(5, 1, false);
    await are([404, 400, 401, 402, 403, 405], 'page 5 dragged to the front');
    await stay(all, 'every field is still on its page, as it was set');

    const t = await thumb(4);
    await lift(t);
    const end = await thumb(6);
    await page.keyboard.down(COPY);
    await go(end.x, end.bottom - 4);
    await page.mouse.up();
    await page.keyboard.up(COPY);
    await are([404, 400, 401, 402, 403, 405, 402], 'its form page copied');
    await stay(
      `Ship to 402 0 Street and town | ${all}`,
      "the copy's field is the same person's, with the same words"
    );
    const linked = await page.evaluate(() => {
      const two = window
        .__formPrep(window.__acro.viewer.current)
        .fields.filter((f) => f.name === 'Ship to');
      return (
        two.length === 2 && !!two[0].linkId && two[0].linkId === two[1].linkId
      );
    });
    check(linked, 'and one field with it');

    await show('Beta.pdf');
    await thumbnails(true);
    await across(2, 'Alpha.pdf', 1);
    await are(
      [501, 404, 400, 401, 402, 403, 405, 402],
      "another document's page put first"
    );
    await stay(
      `Ship to 402 0 Street and town | ${all}`,
      'every field is still on its page after that'
    );
    for (let i = 0; i < 3; i++) await undo();
    await are(A, 'Undo, three times');
    await stay(all, 'and the fields are where they were put');
    await page.click('#redo-btn');
    await are([404, 400, 401, 402, 403, 405], 'Redo the first');
    await stay(all, 'and they follow again');

    // Emailed (only written down here)
    await type('#rq-my-name', 'Alex Morgan');
    await type('#rq-my-email', 'alex@example.com');
    await press('#left-panel .tp-run');
    const mail = join(profile, 'share-log.jsonl');
    for (let i = 0; i < 150 && !existsSync(mail); i++) await sleep(100);
    const sent = existsSync(mail)
      ? JSON.parse(readFileSync(mail, 'utf8').trim().split('\n').at(-1)).file
      : null;
    if (!check(!!sent, 'Email request makes the PDF')) return;
    const doc = await PDFDocument.load(readFileSync(sent));
    const where = doc
      .getForm()
      .getFields()
      .flatMap((f) =>
        f.acroField.getWidgets().map((x) => {
          const i = doc
            .getPages()
            .findIndex((p) =>
              (p.node.Annots()?.asArray() ?? []).some(
                (a) => doc.context.lookup(a) === x.dict
              )
            );
          return `${f.getName()} ${i < 0 ? '?' : Math.round(doc.getPage(i).getWidth())}`;
        })
      )
      .sort()
      .join(' | ');
    check(
      where === 'Ship to 402 | Signature 401 | Text field 400',
      'each field is on its page in it',
      where
    );
  }
);

await part('tools', two, async () => {
  await both();
  // A tool with a page range: the thumbnails fill it, a drag doesn't upset it
  await pickTool('Delete pages');
  await until(() =>
    [...document.querySelectorAll('#left-panel input[type="text"]')].some(
      (i) => i.getClientRects().length && !i.closest('.lp-search')
    )
  );
  await thumbnails(true);
  let t = await thumb(2);
  await page.mouse.click(t.x, t.y);
  await sleep(300);
  check(
    (await typedPages()) === '2',
    'Delete pages: a click picks its page',
    await typedPages()
  );
  await page.keyboard.down(MOD);
  t = await thumb(3);
  await page.mouse.click(t.x, t.y);
  await page.keyboard.up(MOD);
  await sleep(300);
  check(
    /^2(-|, ?)3$/.test(await typedPages()),
    `${MOD}+click another`,
    await typedPages()
  );
  let n = log().length;
  await lift(await thumb(2));
  check((await label()) === '2 pages', 'both are dragged', await label());
  await go(W + 40, 300);
  const file = await dragged(n);
  await page.mouse.up();
  check((await widths(file)).join() === '401,402', 'out of the window');
  check(
    /^2(-|, ?)3$/.test(await typedPages()),
    'and are still picked',
    await typedPages()
  );
  await page.evaluate(() =>
    [...document.querySelectorAll('#left-panel button')]
      .find(
        (b) =>
          b.getClientRects().length &&
          /^Delete \d+ pages|^Delete pages$/.test(b.textContent.trim()) &&
          !b.classList.contains('lp-tool')
      )
      ?.click()
  );
  await are([400, 403, 404, 405], 'the tool then deletes them');
  await undo();
  await are(A, 'Undo');
  await closeTool();

  for (const name of [
    'Rotate PDF',
    'Crop PDF',
    'Redact a PDF',
    'Annotate & draw',
    'Measure',
    'Add watermark',
  ]) {
    await pickTool(name);
    const open = await until(
      () =>
        [...document.querySelectorAll('#left-panel .lp-head-tool')].some(
          (h) => h.getClientRects().length
        ),
      undefined,
      8000
    );
    if (!open) {
      check(false, `${name} opens`);
      continue;
    }
    await sleep(900);
    await thumbnails(true);
    await move(1, 3);
    const ok = await are(
      [401, 402, 400, 403, 404, 405],
      `${name} open: a page moves`
    );
    if (ok) {
      await undo();
      await are(A, 'Undo');
    }
    await across(3, 'Beta.pdf', 1);
    await are([402, ...B], `${name} open: a page goes to Beta`);
    await undo();
    await are(B, 'Undo there');
    await show('Alpha.pdf');
    await closeTool();
    await sleep(400);
    await press('Discard');
  }

  // Edit text covers the pages: a page let go on its tab goes at the end
  await show('Beta.pdf');
  await pickTool('Edit text & images');
  await until(() => document.querySelector('.tool-doc-area'), undefined, 20000);
  await until(
    () => {
      const w = document.querySelector('.ept-wrap');
      return !!w && !w.classList.contains('is-loading');
    },
    undefined,
    60000
  );
  const frame = page.frames().find((f) => f.url().includes('edit-pdf-text'));
  await sleep(2500);
  // (its number, drawn at 30, 440 of a page 520 tall: two clicks edit it)
  const spot = await page.evaluate(() => {
    const r = document.querySelector('.ept-frame').getBoundingClientRect();
    return { x: r.x, y: r.y };
  });
  const canvas = await frame.evaluate(() => {
    const r = document
      .querySelector('#pageWrap canvas')
      .getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  const word = {
    x: spot.x + canvas.x + (55 / 500) * canvas.w,
    y: spot.y + canvas.y + ((520 - 452) / 520) * canvas.h,
  };
  await page.mouse.click(word.x, word.y, { count: 2 });
  await sleep(600);
  await page.keyboard.press('End');
  await page.keyboard.type('77');
  await sleep(150);
  await show('Alpha.pdf');
  await thumbnails(true);
  const b = await tabAt('Beta.pdf');
  await lift(await thumb(1));
  await go(b.x, b.y, 3);
  await sleep(1200);
  check(
    (await front()) === 'Beta.pdf',
    'a document with Edit text open comes to the front'
  );
  await page.mouse.up();
  await are([...B, 400], 'and takes the page at its end');
  await sleep(2500);
  const typed = await textOf(0);
  check(/500\s*77/.test(typed), 'with what was being typed there', typed);
  await undo();
  await are(B, 'Undo');
  await closeTool();
});

await part('tabs', two, async () => {
  await both();
  // Tabs still change places, by the browser's own drag
  const a = await tabAt('Alpha.pdf');
  const b = await tabAt('Beta.pdf');
  await page.evaluate(
    (from, to) => {
      const els = [...document.querySelectorAll('.tab')];
      const dt = new DataTransfer();
      const at = (p) => ({
        clientX: p.x,
        clientY: p.y,
        bubbles: true,
        cancelable: true,
        dataTransfer: dt,
      });
      els[0].dispatchEvent(new DragEvent('dragstart', at(from)));
      els[1].dispatchEvent(new DragEvent('dragover', at(to)));
      els[1].dispatchEvent(new DragEvent('drop', at(to)));
    },
    a,
    b
  );
  await sleep(400);
  check(
    (await tabs()).join() === 'Beta.pdf,Alpha.pdf',
    'tabs change places',
    (await tabs()).join()
  );
  await show('Alpha.pdf');
  // Keys during a drag: one that would change the document waits, one that
  // shows another doesn't
  await mark(0);
  await lift(await thumb(1));
  await key('z', MOD);
  await sleep(400);
  check(
    (await steps()).undo.length === 1,
    'Ctrl+Z while dragging does nothing'
  );
  // (Alpha is the last tab now: the one before it)
  await key('Tab', 'Control', 'Shift');
  await sleep(800);
  check(
    (await front()) === 'Beta.pdf',
    'Ctrl+Tab shows the other document',
    await front()
  );
  await thumbnailsShown();
  const to = await thumb(2);
  await go(to.x, to.top + 4);
  await page.mouse.up();
  await are([500, 400, 501, 502, 503], 'and the page can go there');
  await undo();
  await are(B, 'Undo');
  // The document it comes from is closed on the way
  await show('Alpha.pdf');
  await key('z', MOD);
  await sleep(600);
  await lift(await thumb(1));
  await page.evaluate(() =>
    document.querySelector('.tab.is-active .tab-close').click()
  );
  await sleep(600);
  await press("Don't save");
  await sleep(500);
  await go(700, 400);
  await page.mouse.up();
  await sleep(400);
  check(
    (await tabs()).join() === 'Beta.pdf' && !(await label()),
    'closed while dragged: the drag just ends',
    (await tabs()).join()
  );
  check((await pages()).join() === B.join(), 'and Beta is as it was');
  check(
    await page.evaluate(
      () => !/is-dragging-page|is-copying-page/.test(document.body.className)
    ),
    'nothing of the drag is left'
  );
});
await part('busy', two, async () => {
  await both();
  await clearToasts();
  // (a change that takes its time, as OCR does)
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    const run = v.replace;
    v.replace = async function (...x) {
      await new Promise((r) => setTimeout(r, 4000));
      delete v.replace;
      return run.apply(v, x);
    };
  });
  await show('Beta.pdf');
  await menu(1, 'Rotate clockwise');
  await sleep(500);
  await show('Alpha.pdf');
  const b = await tabAt('Beta.pdf');
  await lift(await thumb(1));
  await go(b.x, b.y, 3);
  await page.mouse.up();
  check(
    !!(await said('Beta.pdf is still being changed')),
    'let go on a document being worked on: it says so',
    (await toasts()).join(' | ')
  );
  await sleep(4500);
  await show('Beta.pdf');
  await are(B, 'which has only its own change');
});

await part('views', two, async () => {
  await both();
  // Two pages side by side, and the document again in the split view
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    v.setPageDisplay(v.current, { layout: 'two-page-continuous' });
  });
  await sleep(700);
  check(
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      return v.pageDisplay(v.current).layout === 'two-page-continuous';
    }),
    'two pages side by side'
  );
  await move(1, 2);
  await are(
    [401, 400, 402, 403, 404, 405],
    'two pages side by side: a page moves'
  );
  await undo();
  await are(A, 'Undo');
  const splitView = async () => {
    await page.click('#right-rail [aria-label="Page display"]');
    await sleep(400);
    await page.evaluate(() =>
      [...document.querySelectorAll('.menu .menu-item')]
        .find((b) => b.textContent.includes('Split view'))
        .click()
    );
    await sleep(1500);
    return page.evaluate(
      () =>
        !![...document.querySelectorAll('.split-pane, #split-pane')].find(
          (e) => e.getClientRects().length
        )
    );
  };
  check(await splitView(), 'the split view opens');
  await move(3, 1, false);
  await are([402, 400, 401, 403, 404, 405], 'with the split view open too');
  await undo();
  await are(A, 'Undo');
  check(!(await splitView()), 'and closes');
  const theme = (t) =>
    page.evaluate((t) => {
      localStorage.setItem('paperwing:theme', t);
      window.dispatchEvent(new CustomEvent('paperwing:themechange'));
    }, t);
  for (const [w, h] of [
    [760, 620],
    [420, 560],
  ]) {
    await page.setViewport({ width: w, height: h });
    await sleep(900);
    await show('Alpha.pdf');
    // (in a small window the tools lie over the thumbnails: put away)
    await page.evaluate(() =>
      [...document.querySelectorAll('#left-panel [aria-label^="Close"]')]
        .find((b) => b.getClientRects().length)
        ?.click()
    );
    await thumbnailsHere();
    const from = (await near())[0];
    // (messages lie over the thumbnails in a window this small)
    await clearToasts();
    await lift({ x: from.x, y: from.y });
    const b = await tabAt('Beta.pdf');
    await go(b.x, b.y, 4);
    await until(
      () =>
        document.querySelector('.tab.is-active .tab-label').textContent ===
        'Beta.pdf'
    );
    await until(() => window.__drag.thumbs().length >= 1);
    await sleep(600);
    const at = (await near())[0];
    await go(at.x, at.top + 4);
    check(
      await page.evaluate(() => !!document.querySelector('.page-drop-line')),
      `${w} × ${h}: the other document's thumbnails take it`
    );
    await page.mouse.up();
    await are([400, ...B], 'and the page goes in');
    await undo();
    await are(B, 'Undo');
  }
  await page.setViewport({ width: W, height: H });
  await sleep(600);
  await theme('dark');
  await show('Alpha.pdf');
  await thumbnailsHere();
  await move(2, 3);
  await are([400, 402, 401, 403, 404, 405], 'dark: a page moves');
  await theme('light');
  await undo();
  await are(A, 'Undo');
});
await part('organize', two, async () => {
  await both();
  await pickTool('Organize pages');
  const settled = (n) =>
    until(
      (n) =>
        [...document.querySelectorAll('.og-cell')].filter(
          (c) => c.getClientRects().length
        ).length === n && !document.querySelector('.og.is-busy'),
      n
    );
  await settled(6);
  await sleep(700);
  const states = [await now()];
  const did = async (count, what) => {
    await settled(count);
    await sleep(500);
    states.push(await now());
    check(
      (await steps()).undo.length === states.length - 1,
      `${what}: one step`,
      states.at(-1).join(' | ')
    );
  };
  const pick = async (n) => {
    const c = await cell(n);
    await page.mouse.click(c.x, c.y);
    await sleep(250);
  };
  await pick(2);
  await page.keyboard.press('r');
  await did(6, 'R turns page 2');
  let to = await cell(5);
  await lift(await cell(2));
  await go(to.right - 3, to.y);
  await page.mouse.up();
  await did(6, 'dragged after page 5');
  await key('d', MOD);
  await did(7, `${MOD}+D duplicates it`);
  await pick(1);
  await key('x', MOD);
  await did(6, `${MOD}+X cuts page 1`);
  await pick(2);
  await key('v', MOD);
  await did(7, `${MOD}+V pastes it`);
  // From Page thumbnails, beside the grid
  await thumbnails(true);
  to = await thumb(1);
  await lift(await thumb(3));
  await go(to.x, to.top + 4);
  await page.mouse.up();
  await did(7, 'a thumbnail dragged beside the grid');
  await pick(4);
  await page.keyboard.press('Delete');
  await did(6, 'Delete');
  await page.keyboard.down(COPY);
  await lift(await cell(1));
  to = await cell(4);
  await go(to.right - 3, to.y);
  await page.mouse.up();
  await page.keyboard.up(COPY);
  await did(7, `${COPY}+drag copies`);
  for (let i = states.length - 2; i >= 0; i--) {
    await key('z', MOD);
    await becomes(states[i], `Ctrl+Z, ${i} left`);
  }
  for (let i = 1; i < states.length; i++) {
    await key('z', MOD, 'Shift');
    await becomes(states[i], `Redo ${i}`);
  }
  // Every page moved: a PDF needs one, so they stay too
  await settled(7);
  await sleep(500);
  await clearToasts();
  await pick(1);
  await key('a', MOD);
  await sleep(300);
  const b = await tabAt('Beta.pdf');
  await page.keyboard.down('Shift');
  await lift(await cell(1));
  await go(b.x, b.y, 3);
  await page.mouse.up();
  await page.keyboard.up('Shift');
  check(
    !!(await said('a PDF needs at least one page')),
    'every page moved to another document: they stay here too, and it says so',
    (await toasts()).join(' | ')
  );
  check(
    (await pages()).length === 11,
    'and are all in the other one',
    String((await pages()).length)
  );
  await show('Alpha.pdf');
  await becomes(states.at(-1), 'the first document has them still');
});

await part('after', two, async ([, beta], profile) => {
  await both();
  await mark(1, 5, { contents: 'Check this figure' });
  await across(2, 'Beta.pdf', 3);
  await are([500, 501, 401, 502, 503], 'a page with a comment goes to Beta');
  await sleep(600);
  await key('f', MOD);
  await sleep(700);
  await page.keyboard.type('401');
  await page.keyboard.press('Enter');
  const found = await until(() => {
    const v = window.__acro.viewer;
    const s = v.cap('search').forDocument(v.docIdOf(v.current)).getState();
    return s.results?.length ? s.results.map((r) => r.pageIndex + 1).join() : 0;
  });
  check(found === '3', 'Find text finds it, on page 3', String(found));
  await page.keyboard.press('Escape');
  await page.evaluate(() =>
    document.querySelector('#right-rail [data-panel="comment-panel"]')?.click()
  );
  check(
    !!(await until(() =>
      window.__acro.viewer.shadow().textContent.includes('Check this figure')
    )),
    'its comment is in the comments panel'
  );
  await key('p', MOD);
  const count = await until(() =>
    /\b5\b/.test(document.querySelector('.pd-count')?.textContent ?? '')
      ? document.querySelector('.pd-count').textContent
      : 0
  );
  check(!!count, 'Print has five pages', String(count));
  await page.keyboard.press('Escape');
  await sleep(500);
  await page.click('#share-btn');
  await until(() =>
    [...document.querySelectorAll('.menu .menu-item')].some((b) =>
      b.textContent.includes('Copy the file')
    )
  );
  await page.evaluate(() =>
    [...document.querySelectorAll('.menu .menu-item')]
      .find((b) => b.textContent.includes('Copy the file'))
      .click()
  );
  const shares = join(profile, 'share-log.jsonl');
  for (let i = 0; i < 80 && !existsSync(shares); i++) await sleep(100);
  await sleep(300);
  const sent = JSON.parse(
    readFileSync(shares, 'utf8').trim().split('\n').at(-1)
  );
  const copy = await read(readFileSync(sent.file));
  check(
    copy.join(' | ') === '500 | 501 | 401 Square | 502 | 503',
    'and so has a shared copy, its comment too',
    copy.join(' | ')
  );
  check(
    (await read(readFileSync(beta))).length === 4,
    'the file itself waits for Save'
  );
});

await part(
  'layers',
  async () => [
    await make(join(dir, 'Alpha.pdf'), 6, 400, (doc) => {
      const ctx = doc.context;
      const layer = ctx.register(
        ctx.obj({ Type: 'OCG', Name: PDFHexString.fromText('Draft') })
      );
      // (a black box on page 2 in it, and one on page 3 in no layer)
      for (const [i, of] of [
        [1, '/OC /L BDC'],
        [2, '/Span BMC'],
      ]) {
        const p = doc.getPage(i).node;
        p.lookup(N('Resources')).set(N('Properties'), ctx.obj({ L: layer }));
        const box = ctx.register(
          ctx.stream(`${of} 0 0 0 rg 60 60 280 280 re f EMC`)
        );
        const was = p.get(N('Contents'));
        const all = p.lookup(N('Contents'));
        p.set(
          N('Contents'),
          ctx.obj([...(all instanceof PDFArray ? all.asArray() : [was]), box])
        );
      }
      doc.catalog.set(
        N('OCProperties'),
        ctx.obj({ OCGs: [layer], D: { Order: [layer], OFF: [layer] } })
      );
    }),
    await make(join(dir, 'Beta.pdf'), 4, 500),
  ],
  async () => {
    await both();
    /** How dark the middle of a page is drawn (0: white) */
    const dark = (i) =>
      page.evaluate(async (i) => {
        const v = window.__acro.viewer;
        const b = await v.pageImage(v.current, i, 0.5);
        const p = await createImageBitmap(b);
        const c = new OffscreenCanvas(p.width, p.height).getContext('2d');
        c.drawImage(p, 0, 0);
        const d = c.getImageData(p.width / 2 - 10, p.height * 0.6, 20, 20).data;
        let n = 0;
        for (let k = 0; k < d.length; k += 4) n += 255 - d[k];
        return Math.round(n / (d.length / 4));
      }, i);
    check(
      (await dark(2)) > 200,
      'a box shows on page 3',
      String(await dark(2))
    );
    check((await dark(1)) === 0, 'the same on page 2 is in a hidden layer');
    await across(2, 'Beta.pdf', 1);
    await are([401, ...B], 'the page goes to Beta');
    check(
      (await dark(0)) === 0,
      'where the layer is hidden still',
      String(await dark(0))
    );
    await show('Alpha.pdf');
    const n = log().length;
    await lift(await thumb(2));
    await go(W + 40, 300);
    const file = await dragged(n);
    await page.mouse.up();
    await app.openFile(file);
    await until(() => window.__drag.pages().join() === '401');
    await sleep(600);
    check(
      (await dark(0)) === 0,
      'and in the PDF dragged out',
      String(await dark(0))
    );
  }
);

await part('touch', two, async () => {
  await both();
  await pickTool('Organize pages');
  await until(() => document.querySelectorAll('.og-cell').length === 6);
  await sleep(900);
  const from = await cell(1);
  const to = await cell(3);
  const touch = (type, x, y) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
    });
  await touch('touchStart', from.x, from.y);
  await sleep(450);
  for (let i = 1; i <= 8; i++) {
    await touch(
      'touchMove',
      from.x + ((to.right - 3 - from.x) * i) / 8,
      from.y + ((to.y - from.y) * i) / 8
    );
    await sleep(40);
  }
  await touch('touchEnd');
  await are([401, 402, 400, 403, 404, 405], 'a finger held on a page drags it');
  await undo();
  await are(A, 'Undo');
  const b = await tabAt('Beta.pdf');
  await sleep(500);
  const one = await cell(2);
  await touch('touchStart', one.x, one.y);
  await sleep(450);
  for (let i = 1; i <= 8; i++) {
    await touch(
      'touchMove',
      one.x + ((b.x - one.x) * i) / 8,
      one.y + ((b.y - one.y) * i) / 8
    );
    await sleep(40);
  }
  await sleep(900);
  await touch('touchEnd');
  await are([...B, 401], "and onto another document's tab");
});

await part(
  'large',
  async () => {
    const [alpha] = await two();
    const { randomBytes } = await import('node:crypto');
    const big = join(dir, 'Big.pdf');
    await make(big, 2, 500, (doc) => {
      // (noise: nothing packs it smaller)
      const data = doc.context.stream(randomBytes(80 * 1024 * 1024), {
        Type: 'XObject',
        Subtype: 'Form',
        BBox: [0, 0, 1, 1],
      });
      doc
        .getPage(0)
        .node.set(
          N('PieceInfo'),
          doc.context.obj({ Bench: { Private: doc.context.register(data) } })
        );
    });
    return [alpha, big];
  },
  async () => {
    await show('Big.pdf');
    await thumbnails(true);
    const n = log().length;
    await lift(await thumb(1));
    await go(W + 40, 300);
    for (let i = 0; i < 300 && log().length <= n; i++) await sleep(100);
    const file = log()[n];
    check(
      !!file && statSync(file).size > 80 * 1024 * 1024,
      'a page of 80 MB goes out whole',
      file && `${Math.round(statSync(file).size / 1048576)} MB`
    );
    check(!!file && (await widths(file)).join() === '500', 'and can be read');
    await page.mouse.up();
  }
);

const bad = errors.filter(
  (e) =>
    !/status of 403|ERR_FILE_NOT_FOUND|EncryptedPDFError|is encrypted/i.test(e)
);
check(!bad.length, 'no errors in the app', bad.slice(0, 3).join(' | '));
await tidy(root);
console.log(failures ? `\n${failures} failed` : '\nAll passed');
process.exit(failures ? 1 : 0);
