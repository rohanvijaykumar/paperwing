/**
 * The workspace's own modes and notices (1.2.4), with real input:
 *  - full screen: one page at a time on black (portrait, landscape and
 *    rotated pages), turned by keys, the wheel and a click; Esc leaves at
 *    the zoom it had, on the page it got to; read mode stays its own mode
 *  - What's new: offered once after an update (2.2.x opens its tour, from
 *    1.2.3, which didn't note its version, 2.0.x and 2.1.0: 2.1's card only
 *    for those before 2.1), never going back; Help ▸ What's new opens it
 *    again; card by card to "Get started"; each card's button does what it
 *    says; every card fits a small window and a large one, light and dark
 *    (pictures of each in BENCH_TMP/tour-shots); a first launch only
 *    offers the tour, in a toast, and that tour is Paperwing's features
 *  - shortcuts follow the keyboard layout (#29): the key marked H is H on
 *    Colemak, a Russian layout uses the US places, and characters typed
 *    with AltGr or an input method never trigger shortcuts
 * Shortcuts use ⌘ on macOS, Ctrl elsewhere.
 *   node bench/check-shell.mjs
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
const {
  PDFDocument,
  StandardFonts,
  degrees,
} = require('../../node_modules/pdf-lib');

const mac = process.platform === 'darwin';
let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};

// Six pages: portrait, landscape, rotated, portrait...
const dir = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-shell-'));
const file = join(dir, 'mixed.pdf');
{
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = [
    [612, 792, 0],
    [792, 612, 0],
    [612, 792, 90],
    [612, 792, 0],
    [612, 792, 0],
    [612, 792, 0],
  ];
  for (const [i, [w, h, rotation]] of pages.entries()) {
    const p = doc.addPage([w, h]);
    p.drawText(`Page ${i + 1}`, { x: 60, y: h - 100, size: 48, font });
    if (rotation) p.setRotation(degrees(rotation));
  }
  writeFileSync(file, await doc.save());
}

const app = await launch({
  args: [file],
  // (Preferences offers Make default, and What's new has its card)
  env: { PAPERWING_DEFAULT_APP_TEST: '{"ok":true}' },
});
const { page } = app;
await sleep(4000);
const cdp = await page.target().createCDPSession();
// CDP modifiers: Alt 1, Ctrl 2, Meta 4, Shift 8
const MOD = mac ? 4 : 2;
const press = async (key, code, modifiers = 0) => {
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'rawKeyDown',
    key,
    code,
    modifiers,
  });
  await cdp.send('Input.dispatchKeyEvent', {
    type: 'keyUp',
    key,
    code,
    modifiers,
  });
};
const state = () =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    const f = document.querySelector('.present-frame')?.getBoundingClientRect();
    return {
      page: v.pageInfo(v.current)?.current,
      zoom: Math.round((v.zoom(v.current) ?? 0) * 100),
      reading: document.body.classList.contains('is-reading'),
      frame: f && { w: Math.round(f.width), h: Math.round(f.height) },
      toasts: [...document.querySelectorAll('.toast')]
        .map((t) => t.textContent)
        .join(' | '),
    };
  });
const show = (s) =>
  `page ${s.page}, zoom ${s.zoom}%, frame ${s.frame ? `${s.frame.w}×${s.frame.h}` : 'none'}`;

/* Full screen ------------------------------------------------------------ */

// (once the document is open and zoomed)
let before = await state();
for (let i = 0; i < 50 && !before.zoom; i++) {
  await sleep(200);
  before = await state();
}
await page.mouse.click(700, 400);
await press('l', 'KeyL', MOD);
await sleep(mac ? 3000 : 1500);
let s = await state();
check(
  s.reading && s.frame && s.frame.h > s.frame.w,
  'full screen shows the page framed on black',
  show(s)
);
check(
  /Full screen — press Esc or (Ctrl\+L|⌘L) to exit/.test(s.toasts),
  'and says how to leave it',
  s.toasts
);
await press('ArrowRight', 'ArrowRight');
await sleep(900);
s = await state();
check(
  s.page === 2 && s.frame && s.frame.w > s.frame.h,
  'the right arrow turns to the next page (a landscape page, framed wide)',
  show(s)
);
await page.mouse.move(700, 400);
await page.mouse.wheel({ deltaY: 120 });
await sleep(900);
s = await state();
check(s.page === 3, 'the wheel turns one page (a rotated page)', show(s));
check(
  s.frame && s.frame.w > s.frame.h,
  'the rotated page is framed as it shows (wide)',
  show(s)
);
await page.mouse.click(720, 450);
await sleep(900);
s = await state();
check(s.page === 4, 'a click turns the page', show(s));
await press('ArrowLeft', 'ArrowLeft');
await sleep(900);
check((await state()).page === 3, 'the left arrow turns back');
await press('End', 'End');
await sleep(900);
check((await state()).page === 6, 'End goes to the last page');
await press('Home', 'Home');
await sleep(900);
check((await state()).page === 1, 'Home goes to the first page');
await press('PageDown', 'PageDown');
await press('PageDown', 'PageDown');
await sleep(1200);
s = await state();
check(s.page === 3, 'Page Down twice, quickly, turns two pages', show(s));
await press('Escape', 'Escape');
await sleep(mac ? 2500 : 1200);
s = await state();
check(
  !s.reading && !s.frame && s.zoom === before.zoom && s.page === 3,
  'Esc leaves at the zoom it had, on the page it got to',
  `${show(s)} (zoom before: ${before.zoom}%)`
);

// Read mode: its own mode, its own message
await press('h', 'KeyH', mac ? MOD | 8 : MOD);
await sleep(800);
s = await state();
check(
  s.reading && !s.frame && /Read mode — press Esc/.test(s.toasts),
  'read mode hides the toolbars, with its own message',
  s.toasts
);
await press('Escape', 'Escape');
await sleep(500);

/* Shortcuts and keyboard layouts (#29) --------------------------------- */

const reading = async () => (await state()).reading;
const readMods = mac ? MOD | 8 : MOD;
await press('h', 'KeyJ', readMods); // Colemak: H sits where QWERTY has J
await sleep(500);
check(await reading(), 'Colemak: the key marked H is H (read mode)');
await press('Escape', 'Escape');
await sleep(400);
await press('j', 'KeyH', readMods); // and QWERTY's H place types J
await sleep(500);
check(!(await reading()), "Colemak: the key in QWERTY's H place isn't H");
await press('р', 'KeyH', readMods); // Russian: the key in H's place
await sleep(500);
check(await reading(), "Russian: the key in H's US place is H");
await press('Escape', 'Escape');
await sleep(400);
if (!mac) {
  await press('ħ', 'KeyH', 2 | 1); // AltGr = Ctrl+Alt
  await sleep(500);
  check(!(await reading()), 'a character typed with AltGr is no shortcut');
}
await press('Process', 'KeyH', readMods); // an input method composing
await sleep(500);
check(!(await reading()), 'a key an input method is composing is no shortcut');

/* What's new ----------------------------------------------------------- */

const toasts = async () => (await state()).toasts;
const seen = () =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('paperwing:prefs') || '{}').seenVersion
  );
const version = await seen();
check(
  !/was updated/.test(await toasts()) && !!version,
  'a first launch notes the version and offers no update notice',
  String(version)
);
// (the welcome's toast has gone by now: a fresh start shows it again)
const fresh = async () => {
  await page.evaluate(() => {
    for (const k of Object.keys(localStorage))
      if (k.startsWith('paperwing:')) localStorage.removeItem(k);
  });
  await page.reload();
  await sleep(2500);
  return toasts();
};
const relaunch = async (prefs) => {
  await page.evaluate(
    (p) => localStorage.setItem('paperwing:prefs', JSON.stringify(p)),
    prefs
  );
  await page.reload();
  await sleep(2500);
  return toasts();
};
// 2.2.x has a tour of what's new (tour.ts, tour-deck.ts): it opens once
// after an update from an older version, and What's new opens it again;
// other versions offer their release notes in a notice
const tourFor = /^2\.2\./.test(version);
const tourName = "What's new in Paperwing 2.2";
const tourShown = () => page.evaluate(() => !!document.querySelector('.tour'));
const tourInfo = () =>
  page.evaluate(() => {
    const t = document.querySelector('.tour');
    return (
      t && {
        label: t.getAttribute('aria-label'),
        titles: [...t.querySelectorAll('.tour-title')].map(
          (x) => x.textContent
        ),
      }
    );
  });
const offered = async (prefs) => {
  const t = await relaunch(prefs);
  await sleep(600);
  return tourFor ? await tourShown() : /was updated to/.test(t);
};
const closeTour = async () => {
  await press('Escape', 'Escape');
  await sleep(500);
  return !(await tourShown());
};
// Help ▸ What's new
const helpWhatsNew = async () => {
  await page.evaluate(async () => {
    document.querySelector('#help-btn').click();
    await new Promise((r) => setTimeout(r, 300));
    [...document.querySelectorAll('.menu-item')]
      .find((b) => b.textContent.trim().startsWith("What's new"))
      ?.click();
  });
  await sleep(900);
};
// Each card's button: Help ▸ What's new, that card, its button
const act = async (title, label) => {
  await helpWhatsNew();
  return page.evaluate(
    async (title, label) => {
      const wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const t = document.querySelector('.tour');
      if (!t) return 'no tour';
      const i = [...t.querySelectorAll('.tour-title')].findIndex(
        (x) => x.textContent === title
      );
      if (i < 0) return `no card "${title}"`;
      t.querySelectorAll('.tour-dot')[i].click();
      await wait(300);
      const b = t.querySelector('.tour-slide.is-on .tour-action');
      if (b?.textContent !== label) return `button: ${b?.textContent}`;
      b.click();
      await wait(1500);
      return document.querySelector('.tour') ? 'tour still open' : 'ok';
    },
    title,
    label
  );
};
// All the cards; 2.1's is for those updating from before 2.1
const ALL = 13;
const comments = 'Comments on any text';
const deck = (info, from, n) =>
  !!info &&
  info.label === tourName &&
  info.titles.length === n &&
  info.titles.includes(comments) === (n === ALL) &&
  info.titles.at(-1).includes('timestamp server') &&
  `${from}: ${info.titles.length} cards`;

check(
  await offered({ restoreSession: false }),
  `updated from 1.2.3 (which didn't note its version): ${tourFor ? 'the tour' : "What's new"} is offered`
);
if (tourFor) {
  let info = await tourInfo();
  check(
    deck(info, '1.2.3', ALL),
    "the tour is 2.2's, with 2.1's card too (1.2.3 never had it)",
    JSON.stringify(info)
  );
  check(await closeTour(), 'Esc closes the tour');
  await helpWhatsNew();
  info = await tourInfo();
  check(
    deck(info, 'again', ALL),
    "Help ▸ What's new opens it again, the same cards",
    JSON.stringify(info)
  );
  await closeTour();
}
check(
  !/was updated/.test(
    await relaunch({ restoreSession: false, seenVersion: version })
  ) && !(await tourShown()),
  'the same version again: nothing'
);
if (tourFor) {
  check(
    await offered({ restoreSession: false, seenVersion: '2.1.0' }),
    'updated from 2.1.0: the tour opens'
  );
  const info = await tourInfo();
  check(
    deck(info, '2.1.0', ALL - 1),
    "without 2.1's card (2.1.0 had it)",
    JSON.stringify(info)
  );
  await closeTour();
  check(
    !/was updated/.test(
      await relaunch({ restoreSession: false, seenVersion: version })
    ) && !(await tourShown()),
    'and only once'
  );
  // Within 2.2: a notice, whose What's new has this version's list first
  await relaunch({ restoreSession: false, seenVersion: '2.2.0' });
  await sleep(600);
  check(!(await tourShown()), 'updated from 2.2.0: no tour by itself');
  const first = await page.evaluate(async () => {
    [...document.querySelectorAll('.toast button')]
      .find((b) => b.textContent === "What's new")
      ?.click();
    await new Promise((r) => setTimeout(r, 900));
    const d = document.querySelector('.dlg-whats-new');
    const h = d?.querySelector('h3')?.textContent;
    d?.querySelector('.whats-new-tour')?.click();
    await new Promise((r) => setTimeout(r, 900));
    return { h, left: !!document.querySelector('.dlg-whats-new') };
  });
  check(
    first.h === `New in ${version}`,
    "its What's new opens this version's own list first",
    String(first.h)
  );
  check(
    !first.left && (await tourShown()),
    'and Take the tour there opens the cards'
  );
  await closeTour();
}
// (the session brings back mixed.pdf: some cards' buttons need a document)
check(
  await offered({
    restoreSession: true,
    seenVersion: tourFor ? '2.0.3' : '1.2.3',
  }),
  `updated from a version that noted itself: ${tourFor ? 'the tour' : "What's new"} is offered`
);
if (tourFor) {
  check(
    deck(await tourInfo(), '2.0.3', ALL),
    "from 2.0.3: 2.2's cards and 2.1's",
    JSON.stringify(await tourInfo())
  );
  // Next goes through the cards to "Get started", which closes it
  const tour = await page.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const t = document.querySelector('.tour');
    const cards = t.querySelectorAll('.tour-slide').length;
    const seen = [];
    for (let i = 0; i < cards; i++) {
      const on = t.querySelector('.tour-slide.is-on');
      seen.push(
        `${on.querySelector('.tour-title').textContent}` +
          (on.querySelector('.tour-action')
            ? ` [${on.querySelector('.tour-action').textContent}]`
            : '')
      );
      if (i < cards - 1) t.querySelector('.tour-next').click();
      await wait(120);
    }
    const last = {
      step: t.dataset.step,
      next: t.querySelector('.tour-next').textContent,
    };
    t.querySelector('.tour-next').click();
    await wait(600);
    return { cards, seen, ...last, closed: !document.querySelector('.tour') };
  });
  check(
    tour.cards === ALL &&
      tour.step === String(ALL - 1) &&
      tour.next === 'Get started' &&
      tour.closed,
    'the tour goes card by card to "Get started", which closes it',
    JSON.stringify(tour)
  );
  check(
    !!(await page.evaluate(
      () =>
        document.querySelector('#right-rail .rr-display')?.getClientRects()
          .length
    )),
    'and the session brought back the document'
  );

  const ringed = (sel) =>
    page.evaluate((sel) => {
      const s = document
        .querySelector('.tour-spotlight')
        ?.getBoundingClientRect();
      const b = document.querySelector(sel).getBoundingClientRect();
      return (
        !!s &&
        s.left <= b.left &&
        s.right >= b.right &&
        s.top <= b.top &&
        s.bottom >= b.bottom
      );
    }, sel);
  let r = await act('Drag pages out of a PDF', 'Show me');
  check(
    r === 'ok' &&
      (await ringed('#right-rail [data-panel="sidebar-panel:thumbnails"]')),
    '"Show me" rings the Page thumbnails button',
    r
  );
  await sleep(2500);
  r = await act('The Paperwing manual', 'Open the manual');
  const manual = (await app.browser.pages()).find((p) =>
    p.url().startsWith('app://manual/')
  );
  check(r === 'ok' && !!manual, '"Open the manual" opens it', r);
  await manual?.close();
  r = await act('Make Paperwing your default PDF app', 'Open Preferences');
  check(
    r === 'ok' &&
      (await page.evaluate(
        () =>
          !!document.querySelector('.pref-default-app')?.getClientRects().length
      )),
    '"Open Preferences" shows the default PDF app',
    r
  );
  await press('Escape', 'Escape');
  await sleep(500);
  r = await act('Page display and Split view', 'Show me');
  const ring = await ringed('#right-rail .rr-display');
  check(r === 'ok' && ring, '"Show me" rings the Page display button', r);
  await sleep(2500);
  r = await act('Measure', 'Show me');
  const measureRing = await page.evaluate(() => {
    const s = document
      .querySelector('.tour-spotlight')
      ?.getBoundingClientRect();
    const btn = [...document.querySelectorAll('#quickbar .qb-btn')].find((b) =>
      (b.getAttribute('aria-label') ?? '').startsWith('Measure')
    );
    const b = btn?.getBoundingClientRect();
    return (
      !!s &&
      !!b &&
      s.left <= b.left &&
      s.right >= b.right &&
      s.top <= b.top &&
      s.bottom >= b.bottom
    );
  });
  check(
    r === 'ok' && measureRing,
    '"Show me" on Measure rings the floating toolbar\'s Measure button',
    r
  );
  r = await act('Replies in My reports', 'Open My reports');
  check(
    r === 'ok' &&
      (await page.evaluate(() => !!document.querySelector('.rp-list'))),
    '"Open My reports" opens My reports',
    r
  );
  await press('Escape', 'Escape');
  await sleep(500);
  r = await act('Your organisation’s timestamp server', 'All the changes');
  check(r === 'ok', '"All the changes" closes the tour', r);
} else {
  await page.evaluate(() =>
    [...document.querySelectorAll('.toast button')]
      .find((b) => b.textContent === "What's new")
      ?.click()
  );
  await sleep(800);
}
const dialog = await page.evaluate(() => {
  const d = document.querySelector('.dlg-whats-new');
  return (
    d && {
      title: d.querySelector('h2').textContent,
      sections: [...d.querySelectorAll('h3')].map((x) => x.textContent),
      items: d.querySelectorAll('li').length,
    }
  );
});
check(
  dialog?.title === `What's new in Paperwing ${version}` &&
    dialog.sections.length >= 2 &&
    dialog.items > 3,
  "What's new shows this version's notes",
  JSON.stringify(dialog)
);
await press('Escape', 'Escape');
await sleep(300);
if (tourFor) {
  // (the tools last: they change what's in front)
  const tool = async (title, label, sel) => {
    const r = await act(title, label);
    const ok = await page.evaluate(
      (sel) => !!document.querySelector(sel)?.getClientRects().length,
      sel
    );
    check(r === 'ok' && ok, `"${label}" opens it`, r);
  };
  await tool('Find text & redact', 'Open Redact a PDF', '.rf-search-row');
  await tool(
    'Forms that format, check and calculate',
    'Open Prepare a form',
    '.tp-tool-grid'
  );
  await tool(
    'Request signature',
    'Open Request signature',
    '#left-panel #rq-name-0'
  );
  await tool('Batch actions', 'Open Batch actions', '.ba-left');
}

// The cards, in a small window and a large one, light and dark: the words
// all show and each picture keeps inside its stage. A picture of each goes
// in tour-shots (its animations stopped at 6 s) for a look
if (tourFor) {
  const shots = join(process.env.BENCH_TMP || tmpdir(), 'tour-shots');
  mkdirSync(shots, { recursive: true });
  const theme = await page.evaluate(
    () => document.documentElement.dataset.theme ?? null
  );
  await helpWhatsNew();
  const n = await page.evaluate(
    () => document.querySelectorAll('.tour-slide').length
  );
  const bad = [];
  for (const [w, h] of [
    [760, 520],
    [1280, 860],
  ]) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: w,
      height: h,
      deviceScaleFactor: 1,
      mobile: false,
    });
    for (const look of ['light', 'dark']) {
      await page.evaluate((look) => {
        document.documentElement.dataset.theme = look;
      }, look);
      for (let i = 0; i < n; i++) {
        const m = await page.evaluate(async (i) => {
          const wait = (ms) => new Promise((r) => setTimeout(r, ms));
          const t = document.querySelector('.tour');
          t.querySelectorAll('.tour-dot')[i].click();
          await wait(700);
          const art = t.querySelectorAll('.tour-art')[i];
          for (const a of t.getAnimations({ subtree: true })) {
            a.pause();
            const end = a.effect.getComputedTiming().endTime;
            a.currentTime =
              (a instanceof CSSTransition || !art.contains(a.effect.target)) &&
              Number.isFinite(end)
                ? end
                : 6000;
          }
          await wait(80);
          const box = (e) => e.getBoundingClientRect();
          const inside = (a, b, slack = 1) =>
            a.left >= b.left - slack &&
            a.right <= b.right + slack &&
            a.top >= b.top - slack &&
            a.bottom <= b.bottom + slack;
          const out = [];
          const slide = t.querySelectorAll('.tour-slide')[i];
          const title = slide.querySelector('.tour-title').textContent;
          if (
            !inside(box(t), {
              left: 0,
              top: 0,
              right: innerWidth,
              bottom: innerHeight,
            })
          )
            out.push('the tour is outside the window');
          const words = t.querySelector('.tour-slides');
          if (words.scrollHeight > words.clientHeight + 1)
            out.push(
              `words cut off (${words.scrollHeight}/${words.clientHeight})`
            );
          for (const e of slide.querySelectorAll(
            '.tour-title, .tour-text, .tour-action'
          ))
            if (
              e.scrollWidth > e.clientWidth + 1 ||
              !inside(box(e), box(words))
            )
              out.push(`${e.className} cut off`);
          const stage = t.querySelector('.tour-stage');
          if (stage.getClientRects().length) {
            if (!inside(box(art), box(stage)))
              out.push('art outside the stage');
            const ui = art.querySelector('.tour-ui');
            if (ui) {
              const u = box(ui);
              for (const p of ui.children) {
                const s = getComputedStyle(p);
                const b = box(p);
                if (
                  s.visibility === 'hidden' ||
                  +s.opacity === 0 ||
                  !b.width ||
                  !b.height
                )
                  continue;
                if (!inside(b, u, 2))
                  out.push(`${p.className} outside the picture`);
              }
              if (!inside(u, box(art))) out.push('the picture outside its box');
            }
          }
          const r = box(t);
          return {
            title,
            out,
            clip: { x: r.x, y: r.y, width: r.width, height: r.height },
          };
        }, i);
        const name = `${String(i + 1).padStart(2, '0')}-${w}x${h}-${look}`;
        if (m.out.length) bad.push(`${name} ${m.title}: ${m.out.join(', ')}`);
        await page.screenshot({
          path: join(shots, `${name}.png`),
          clip: m.clip,
          captureBeyondViewport: false,
        });
      }
    }
  }
  await cdp.send('Emulation.clearDeviceMetricsOverride');
  await page.evaluate((theme) => {
    if (theme) document.documentElement.dataset.theme = theme;
    else delete document.documentElement.dataset.theme;
  }, theme);
  check(
    !bad.length,
    `every card fits at 760×520 and 1280×860, light and dark (${n * 4} looks; pictures in ${shots})`,
    bad.join(' | ')
  );
  await closeTour();
}

check(
  !/was updated/.test(
    await relaunch({ restoreSession: false, seenVersion: '99.0.0' })
  ) && !(await tourShown()),
  'going back to an older version: nothing'
);
check((await seen()) === version, 'and the version is noted again');
if (tourFor) {
  const t = await fresh();
  check(
    /Welcome to Paperwing/.test(t) && !(await tourShown()),
    'a first launch: a welcome that offers the tour, and no tour by itself',
    t
  );
  const welcome = await page.evaluate(async () => {
    [...document.querySelectorAll('.toast button')]
      .find((b) => b.textContent === 'Take the tour')
      ?.click();
    await new Promise((r) => setTimeout(r, 800));
    const t = document.querySelector('.tour');
    return (
      t && {
        label: t.getAttribute('aria-label'),
        first: t.querySelector('.tour-slide.is-on .tour-title').textContent,
        titles: [...t.querySelectorAll('.tour-title')].map(
          (x) => x.textContent
        ),
        kickers: [...t.querySelectorAll('.tour-kicker')].length,
      }
    );
  });
  check(
    welcome?.label === 'Welcome to Paperwing' &&
      welcome.first === 'Welcome to Paperwing' &&
      welcome.titles.includes('Batch actions') &&
      !welcome.titles.includes(comments) &&
      welcome.kickers === 1,
    "Take the tour opens it, welcoming: Paperwing's features, Batch actions among them",
    JSON.stringify(welcome)
  );
  await closeTour();
  await relaunch({ restoreSession: false, seenVersion: version });
}

// The window in full screen (#62): a Mac hides its window buttons there, so
// the title bar stops keeping room for them, and keeps it again after
const titlebar = () =>
  page.evaluate(() => ({
    full: document.body.classList.contains('is-full-screen'),
    pad: parseFloat(
      getComputedStyle(document.querySelector('#titlebar')).paddingLeft
    ),
  }));
const fsBefore = await titlebar();
// How long after asking the title bar changes: a Mac's full-screen animation
// takes 0.7 to 1 s, and the title bar must change as it starts, not after
await page.evaluate(() => {
  window.__fsTimes = [];
  new MutationObserver(() =>
    window.__fsTimes.push({
      at: performance.now(),
      full: document.body.classList.contains('is-full-screen'),
    })
  ).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  window.__fsAsked = performance.now();
  void document.documentElement.requestFullscreen();
});
let during = fsBefore;
for (let i = 0; i < 40 && !during.full; i++) {
  await sleep(250);
  during = await titlebar();
}
await sleep(1500);
const entered = await page.evaluate(() => {
  const t = window.__fsTimes.find((x) => x.full);
  return t ? Math.round(t.at - window.__fsAsked) : null;
});
await page.evaluate(() => {
  window.__fsAsked = performance.now();
  void document.exitFullscreen().catch(() => {});
});
let after = during;
for (let i = 0; i < 40 && after.full; i++) {
  await sleep(250);
  after = await titlebar();
}
const left = await page.evaluate(() => {
  const t = window.__fsTimes.find((x) => !x.full && x.at > window.__fsAsked);
  return t ? Math.round(t.at - window.__fsAsked) : null;
});
console.log(
  `  (title bar changed ${entered} ms into full screen, ${left} ms out)`
);
check(
  !fsBefore.full && during.full && !after.full,
  'the app is told when the window goes into and out of full screen',
  JSON.stringify({ before: fsBefore, during, after })
);
if (mac)
  check(
    fsBefore.pad === 78 && during.pad === 6 && after.pad === 78,
    'Mac: no room kept for the hidden window buttons in full screen',
    JSON.stringify({ before: fsBefore, during, after })
  );
if (mac)
  check(
    entered != null && entered < 400 && left != null && left < 400,
    'Mac: the title bar changes as the full-screen animation starts, not after it',
    JSON.stringify({ entered, left })
  );

await app.close();
rmSync(dir, { recursive: true, force: true });
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
