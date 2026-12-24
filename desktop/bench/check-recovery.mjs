/**
 * Unsaved changes after a crash are never lost: their copy stays until the
 * recovered document is open. One that can't be opened, is closed while it
 * loads, or is still loading when the app quits comes back at the next
 * start; the session's own tab waits meanwhile (pass/fail).
 *   node bench/check-recovery.mjs [MB]
 */
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launch, sleep, tidy } from './harness.mjs';
import { makeLargePdf } from './large-pdf.mjs';

// (large enough to be caught while it loads)
const MB = Number(process.argv[2]) || 150;
const TMP = process.env.BENCH_TMP || tmpdir();
const root = mkdtempSync(join(TMP, 'recovery-'));
const profile = join(root, 'profile');
mkdirSync(profile, { recursive: true });
const file = join(root, 'Report.pdf');
const unsaved = join(profile, 'Unsaved');

let failed = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
  return ok;
};
const until = async (fn, timeout = 60000) => {
  const end = Date.now() + timeout;
  let v;
  while (Date.now() < end) {
    v = await fn().catch(() => null);
    if (v) return v;
    await sleep(200);
  }
  return v;
};
const kept = (ext) =>
  existsSync(unsaved)
    ? readdirSync(unsaved).filter((f) => f.endsWith(ext))
    : [];

/** What the window shows: its tabs, which have their document, toasts */
const state = () =>
  app.page.evaluate(() => {
    const v = window.__acro?.viewer;
    return {
      tabs: [...document.querySelectorAll('#tabs [role="tab"]')].map((t) =>
        t.textContent.trim()
      ),
      docs: v ? v.docIds.size : 0,
      loading: !!document.querySelector('#doc-stage.is-loading'),
      pages: (v?.current && v.pageInfo(v.current)?.total) || 0,
      toasts: document.querySelector('#toasts')?.textContent ?? '',
    };
  });
const highlights = () =>
  app.page.evaluate(async () => {
    const v = window.__acro.viewer;
    const doc = v.cap('document-manager').getDocument(v.docIds.get(v.current));
    const list = await v.registry
      .getEngine()
      .getPageAnnotations(doc, doc.pages[0])
      .toPromise();
    return list.filter((a) => a.type === 9).length;
  });
const crash = async () => {
  app.child.kill('SIGKILL'); // (a plain kill on macOS only asks it to quit)
  await sleep(1500);
};
/** Started again: the recovered document, open with its highlight */
async function comesBack(what) {
  const back = await until(async () => {
    const s = await state();
    return (
      s.tabs.some((t) => t.includes('(Recovered)')) &&
      !s.loading &&
      s.pages === MB &&
      (await highlights()) === 1
    );
  }, 90000);
  return check(!!back, what, back ? '' : JSON.stringify(await state()));
}
/** While the recovered document loads: `then` runs in the page */
const whileLoading = (then) =>
  app.page.evaluate(
    (then) =>
      new Promise((done) => {
        const end = Date.now() + 60000;
        const look = () => {
          const tab = [...document.querySelectorAll('#tabs [role="tab"]')].find(
            (t) => t.textContent.includes('(Recovered)')
          );
          if (tab && document.querySelector('#doc-stage.is-loading')) {
            if (then === 'close') tab.querySelector('.tab-close').click();
            if (then === 'quit') void window.paperwing.requestClose();
            return done(true);
          }
          if (Date.now() > end) return done(false);
          setTimeout(look, 5);
        };
        look();
      }),
    then
  );

makeLargePdf(file, MB);
let app = await launch({ profile, args: [file] });
try {
  check(
    !!(await until(async () => (await state()).pages === MB)),
    'it opens',
    `${MB} pages`
  );
  await sleep(1500);
  await app.page.evaluate(() => {
    const v = window.__acro.viewer;
    const rect = { origin: { x: 72, y: 72 }, size: { width: 200, height: 30 } };
    v.cap('annotation')
      .forDocument(v.docIds.get(v.current))
      .createAnnotation(0, {
        type: 9,
        id: crypto.randomUUID(),
        pageIndex: 0,
        rect,
        segmentRects: [rect],
        color: '#FFD84D',
      });
  });
  check(
    !!(await until(async () => kept('.json').length === 1)),
    'an unsaved highlight is kept for after a crash'
  );
  await sleep(1000);
  await crash();

  // It can't be opened (damaged here; out of memory for a very large one)
  const copy = join(unsaved, kept('.pdf')[0]);
  const aside = join(root, 'aside.pdf');
  renameSync(copy, aside);
  writeFileSync(copy, 'not a PDF');
  app = await launch({ profile });
  const said = await until(async () => {
    const { toasts } = await state();
    return /Couldn/.test(toasts) && toasts;
  });
  check(
    /changes are kept/.test(said || ''),
    'a recovered document that can’t be opened: says its changes are kept',
    said || JSON.stringify(await state())
  );
  await sleep(1000);
  check(
    kept('.pdf').length === 1 && kept('.json').length === 1,
    'and its copy is still there'
  );
  check(
    !!(await until(async () => {
      const s = await state();
      return s.tabs.length === 1 && s.pages === MB && !s.loading;
    })),
    'the file itself is shown instead'
  );
  await crash();
  rmSync(copy, { force: true });
  renameSync(aside, copy);

  // Closed while it loads
  app = await launch({ profile });
  check(await whileLoading('close'), 'the recovered document is loading');
  check(
    !!(await until(
      async () => !(await state()).tabs.some((t) => t.includes('(Recovered)'))
    )),
    'and closed before it was open'
  );
  await sleep(2000);
  check(
    kept('.pdf').length === 1 && kept('.json').length === 1,
    'its copy is still there'
  );
  await app.close();

  // The app quits while it loads (or, if it's just open by then, asks about
  // the unsaved changes, as it should: a fast load on a Mac)
  app = await launch({ profile });
  let gone = false;
  app.child.once('exit', () => (gone = true));
  app.page.once('close', () => (gone = true)); // (macOS: the window)
  check(
    (await whileLoading('quit').catch(() => gone)) || gone,
    'loading again, and the app quits'
  );
  const asked = () =>
    app.page.evaluate(
      () =>
        document.querySelector('.dlg[role="alertdialog"]')?.textContent ?? ''
    );
  let question = '';
  await until(async () => {
    if (gone) return true;
    question = await asked();
    return !!question;
  }, 30000);
  check(
    gone || /Save changes to .*\(Recovered\)/.test(question),
    question && !gone
      ? 'just open by then: it asks about the changes'
      : 'without asking anything',
    gone ? '' : question || JSON.stringify(await state().catch(String))
  );
  await app.close();
  await sleep(1000);
  check(
    kept('.pdf').length === 1 && kept('.json').length === 1,
    'its copy is still there'
  );

  // And left alone, it's back, the file's own tab waiting beside it
  app = await launch({ profile });
  await comesBack('it comes back with its highlight');
  const s = await state();
  check(
    s.tabs.length === 2 && s.docs === 1,
    'the file’s own tab is there, not loaded yet',
    JSON.stringify(s)
  );
  check(
    /Recovered 1 document/.test(s.toasts),
    'and Paperwing says what it did',
    s.toasts
  );
  await app.page.evaluate(() =>
    [...document.querySelectorAll('#tabs [role="tab"]')]
      .find((t) => !t.textContent.includes('(Recovered)'))
      .click()
  );
  check(
    !!(await until(async () => {
      const s = await state();
      return s.docs === 2 && !s.loading && s.pages === MB;
    })) && (await highlights()) === 0,
    'clicked, the file itself opens (without the highlight)'
  );
} catch (err) {
  check(false, 'the bench ran', String(err?.stack ?? err).slice(0, 500));
} finally {
  await app.close();
  await tidy(root);
}
console.log(failed ? `\n${failed} check(s) failed` : '\nall checks passed');
process.exit(failed ? 1 : 0);
