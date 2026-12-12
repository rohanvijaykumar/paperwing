/**
 * Organize pages' page grid zooms with the viewer's zoom controls (#74):
 *   node bench/check-organize-zoom.mjs
 * - the rail keeps its controls over the grid, and they work it: Zoom
 *   in / out and the level, the page number, Previous / Next pages; no
 *   Rotate (the grid's own bar turns pages, both ways); the grid has no
 *   zoom buttons of its own
 * - the viewer's panels (Comments, Bookmarks…) open beside the grid, and
 *   a page picked in them shows in the grid
 * - Zoom in goes on to large pages (two a row and fewer on a 1080p
 *   window), the level shows on the rail
 * - the thumbnails are drawn as sharp as they're shown, also after zooming in
 * - Ctrl+Y offers the grid's levels; 100% is the page's actual size
 * - the zoom shortcuts and Ctrl + wheel work the grid
 * - zooming is calm: the page at the top of the view stays there (from the
 *   top of the document the first row stays fully in view), wheel or pinch
 * - Document view: the rail's controls are the viewer's again
 * Uses the sample documents in docs/screenshots/samples/.
 */
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './harness.mjs';

const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
const SAMPLES = new URL('../../docs/screenshots/samples/', import.meta.url);
const CONTRACT = 'Service Agreement - Northbeam.pdf';

let failures = 0;
const check = (ok, label, extra = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? ` (${extra})` : ''}`);
  if (!ok) failures++;
};
const until = async (page, fn, arg, timeout = 20000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await page.evaluate(fn, arg).catch(() => false)) return true;
    await sleep(150);
  }
  return false;
};

const app = await launch();
const { page } = app;
// (the page's errors and warnings, printed when a check fails, for CI)
const logs = [];
page.on('console', (m) => {
  if (m.type() === 'error' || m.type() === 'warn')
    logs.push(`${m.type()}: ${m.text().slice(0, 300)}`);
});
page.on('pageerror', (e) => logs.push(`pageerror: ${String(e).slice(0, 300)}`));
await page.setViewport({ width: 1920, height: 1040 });
await app.openFile(fileURLToPath(new URL(CONTRACT, SAMPLES)));
await until(
  page,
  () =>
    document.querySelector('#view-doc.is-active') &&
    !document.querySelector('#doc-stage.is-loading')
);
await sleep(1500);

const state = () =>
  page.evaluate(() => {
    const shown = (sel) => {
      const e = document.querySelector(sel);
      return !!e && !!e.offsetParent;
    };
    const list = document.querySelector('.og-list');
    const cells = [...document.querySelectorAll('.og-cell')];
    const tops = new Set(cells.map((c) => Math.round(c.offsetTop)));
    const firstRow = cells.filter((c) => c.offsetTop === cells[0]?.offsetTop);
    const sc = document.querySelector('.og-scroll')?.getBoundingClientRect();
    const img = [...document.querySelectorAll('.og-cell .og-paper img')].find(
      (i) => {
        const r = i.getBoundingClientRect();
        return sc && r.bottom > sc.top && r.top < sc.bottom;
      }
    );
    return {
      zoomIn: shown('#right-rail [aria-label="Zoom in"]'),
      zoomOut: shown('#right-rail [aria-label="Zoom out"]'),
      pageInput: shown('#right-rail .rr-page'),
      pageValue: document.querySelector('#right-rail .rr-page')?.value ?? '',
      panelBtns: [...document.querySelectorAll('#right-rail [data-panel]')]
        .filter((b) => b.offsetParent)
        .map((b) => b.getAttribute('aria-label')),
      label: document.querySelector('#right-rail .rr-zoom')?.textContent ?? '',
      gridButtons: [...document.querySelectorAll('.og-head button')].map((b) =>
        b.getAttribute('aria-label')
      ),
      cols: firstRow.length,
      rows: tops.size,
      cellW: cells[0]?.getBoundingClientRect().width ?? 0,
      listW: list?.getBoundingClientRect().width ?? 0,
      img: img
        ? {
            natural: img.naturalWidth,
            shown: img.getBoundingClientRect().width,
            dpr: devicePixelRatio,
          }
        : null,
    };
  });
const sharp = (s) =>
  !!s.img &&
  s.img.natural >= Math.floor(s.img.shown * Math.min(2, s.img.dpr) * 0.97);
const clickRail = (label) =>
  page.evaluate(
    (label) =>
      document.querySelector(`#right-rail [aria-label="${label}"]`).click(),
    label
  );

/** What the grid is doing (printed when a check fails, for CI) */
const diag = () =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        let frames = 0;
        const tick = () => {
          frames++;
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        setTimeout(() => {
          const list = document.querySelector('.og-list');
          const sc = document.querySelector('.og-scroll');
          const r0 = document
            .querySelector('.og-cell')
            ?.getBoundingClientRect();
          resolve(
            JSON.stringify({
              frames500ms: frames,
              visibility: document.visibilityState,
              focus: document.hasFocus(),
              og: document.querySelector('.og')?.className,
              transform: list?.style.transform,
              ogw: list?.style.getPropertyValue('--og-w'),
              scrollTop: sc?.scrollTop,
              scroller: sc && [sc.clientWidth, sc.clientHeight],
              cell0: r0 && [r0.x, r0.y, r0.width, r0.height].map(Math.round),
              imgs: document.querySelectorAll('.og-cell .og-paper img').length,
              win: [innerWidth, innerHeight],
            })
          );
        }, 500);
      })
  );

/* Open Organize pages ------------------------------------------------- */
await page.evaluate(() =>
  [...document.querySelectorAll('#left-panel .lp-tool')]
    .find((x) => x.textContent.trim() === 'Organize pages')
    .click()
);
await until(page, () => document.querySelector('.og-cell .og-paper img'));
await sleep(800);
let s = await state();
check(s.zoomIn && s.zoomOut, 'rail keeps Zoom in and Zoom out over the grid');
check(s.pageInput, "rail's page controls kept over the grid");
check(
  s.panelBtns.includes('Comments') && s.panelBtns.includes('Bookmarks'),
  "rail's panel buttons kept over the grid",
  s.panelBtns.join(', ')
);
check(
  s.label === '20%',
  'rail shows the grid’s zoom level (20% at first)',
  s.label
);
check(
  !s.gridButtons.some((l) => /thumbnails/i.test(l ?? '')),
  'grid has no zoom buttons of its own',
  s.gridButtons.join(', ')
);

/* The rail's page controls work the grid ------------------------------ */
// (the first page more than half in view)
const topPage = () =>
  page.evaluate(() => {
    const top = document
      .querySelector('.og-scroll')
      .getBoundingClientRect().top;
    const c = [...document.querySelectorAll('.og-cell')].find((c) => {
      const r = c.getBoundingClientRect();
      return r.top + r.height / 2 >= top;
    });
    return c ? Number(c.dataset.index) + 1 : 0;
  });
const total = await page.evaluate(
  () => document.querySelectorAll('.og-cell').length
);
// (zoomed in to 195%: a page a row, so they don't all fit)
for (let i = 0; i < 9; i++) {
  await clickRail('Zoom in');
  await sleep(250);
}
await sleep(400);
await page.evaluate((n) => {
  const input = document.querySelector('#right-rail .rr-page');
  input.focus();
  input.value = String(n);
  input.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
  );
}, total);
await sleep(500);
const atLast = await topPage();
check(
  atLast > 1,
  'page number + Enter: the grid shows that page',
  `typed ${total}, grid at ${atLast}`
);
await page.evaluate(() => document.querySelector('.og-scroll').scrollTo(0, 0));
await sleep(300);
// (the grid may still be gliding to the page typed: wait till it's at the top)
await until(
  page,
  () => document.querySelector('.og-scroll')?.scrollTop === 0,
  undefined,
  5000
);
await sleep(500);
await page.evaluate(() => document.querySelector('.og-scroll').scrollTo(0, 0));
await sleep(300);
await clickRail('Next pages');
// (the grid glides there: slow on a busy runner)
await until(
  page,
  () => {
    const s = document.querySelector('.og-scroll');
    return s && s.scrollTop > 0;
  },
  undefined,
  5000
);
await sleep(600);
const afterNext = await topPage();
s = await state();
check(
  afterNext > 1 && s.pageValue === String(afterNext),
  'Next pages: the next row, its first page on the rail',
  `grid at ${afterNext}, rail says ${s.pageValue}`
);
await clickRail('Previous pages');
await until(
  page,
  () => document.querySelector('.og-scroll')?.scrollTop === 0,
  undefined,
  5000
);
await sleep(200);
check((await topPage()) === 1, 'Previous pages: back to the first row');
// Rotate: none on the rail; the grid's bar turns the selected page (then Undo)
const rot = () =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    return v.pageRotations(v.current)[0] ?? 0;
  });
const rot0 = await rot();
await page.evaluate(() => document.querySelector('.og-cell .og-paper').click());
await sleep(200);
check(
  !(await page.evaluate(
    () => !!document.querySelector('#right-rail [aria-label^="Rotate"]')
  )),
  'no Rotate on the rail over the grid'
);
await page.evaluate(() =>
  document.querySelector('.og-head [aria-label="Rotate clockwise"]').click()
);
await until(
  page,
  (r) => {
    const v = window.__acro.viewer;
    return (v.pageRotations(v.current)[0] ?? 0) !== r;
  },
  rot0,
  8000
);
const rot1 = await rot();
check(
  rot1 === (rot0 + 1) % 4,
  'the grid’s Rotate clockwise turns the selected page',
  `${rot0} → ${rot1}`
);
await page.keyboard.down(MOD);
await page.keyboard.press('z');
await page.keyboard.up(MOD);
await until(
  page,
  (r) => {
    const v = window.__acro.viewer;
    return (v.pageRotations(v.current)[0] ?? 0) === r;
  },
  rot0,
  8000
);
await page.evaluate(() => document.querySelector('.og-scroll').click());

/* The viewer's panels open beside the grid ---------------------------- */
await page.evaluate(() =>
  document
    .querySelector('#right-rail [data-panel="sidebar-panel:outline"]')
    .click()
);
const beside = await until(
  page,
  () => {
    const a = document.querySelector('.tool-doc-area.og-area');
    return a && parseFloat(a.style.right) > 100;
  },
  undefined,
  5000
);
check(
  beside,
  'Bookmarks: the panel opens beside the grid, not under it',
  await page.evaluate(
    () => document.querySelector('.tool-doc-area.og-area')?.style.right
  )
);
// (a page picked in a panel: the viewer goes there, and so does the grid)
// (the viewer zoomed in, so the sample's last page can be its page)
await page.evaluate(() => {
  const v = window.__acro.viewer;
  v.setZoom(v.current, 2);
});
await sleep(800);
await page.evaluate((n) => {
  const v = window.__acro.viewer;
  v.goToPage(v.current, n);
}, total);
await sleep(800);
const shownLast = await page.evaluate((n) => {
  const c = document.querySelectorAll('.og-cell')[n - 1];
  const r = c.getBoundingClientRect();
  const box = document.querySelector('.og-scroll').getBoundingClientRect();
  return r.top >= box.top - 1 && r.top < box.bottom - 40;
}, total);
check(
  shownLast,
  'a page picked in a panel shows in the grid',
  await page.evaluate(() => {
    const v = window.__acro.viewer;
    const box = document.querySelector('.og-scroll').getBoundingClientRect();
    return JSON.stringify({
      info: v.pageInfo(v.current),
      rail: document.querySelector('#right-rail .rr-page').value,
      tops: [...document.querySelectorAll('.og-cell')].map((c) =>
        Math.round(c.getBoundingClientRect().top - box.top)
      ),
      h: Math.round(box.height),
    });
  })
);
await page.evaluate(() =>
  document
    .querySelector('#right-rail [data-panel="sidebar-panel:outline"]')
    .click()
);
await until(
  page,
  () => !document.querySelector('.tool-doc-area.og-area')?.style.right,
  undefined,
  4000
);
check(
  await page.evaluate(
    () => !document.querySelector('.tool-doc-area.og-area').style.right
  ),
  'panel closed: the grid takes the room again'
);
// (back to 20%, at the top, for the zoom checks)
await page.evaluate(() => document.querySelector('.og-scroll').scrollTo(0, 0));
for (let i = 0; i < 9; i++) {
  await clickRail('Zoom out');
  await sleep(250);
}
await sleep(500);

/* Zoom in all the way -------------------------------------------------- */
const levels = [s.label];
for (let i = 0; i < 12; i++) {
  await clickRail('Zoom in');
  await sleep(250);
  levels.push((await state()).label);
}
await until(
  page,
  () => {
    const sc = document.querySelector('.og-scroll').getBoundingClientRect();
    const img = [...document.querySelectorAll('.og-cell .og-paper img')].find(
      (i) => {
        const r = i.getBoundingClientRect();
        return r.bottom > sc.top && r.top < sc.bottom;
      }
    );
    return (
      !!img &&
      img.naturalWidth >=
        Math.floor(
          img.getBoundingClientRect().width *
            Math.min(2, devicePixelRatio) *
            0.97
        )
    );
  },
  undefined,
  15000
);
s = await state();
check(
  new Set(levels).size >= 6,
  'Zoom in steps through the levels, shown on the rail',
  levels.join(' → ')
);
check(s.cols <= 2, 'zoomed in: two pages a row or fewer', `${s.cols} a row`);
if (!sharp(s)) console.log('  diag', await diag());
check(
  sharp(s),
  'zoomed in: thumbnails drawn as sharp as shown',
  JSON.stringify(s.img)
);

/* Ctrl+Y: the grid's levels; 100% = actual size -------------------------- */
await page.keyboard.down(MOD);
await page.keyboard.press('y');
await page.keyboard.up(MOD);
await sleep(400);
const menu = await page.evaluate(() =>
  [...document.querySelectorAll('.menu [role="menuitem"], .menu button')].map(
    (b) => b.textContent.trim()
  )
);
check(
  menu.includes('100% (actual size)') && !menu.includes('Fit width'),
  'Ctrl+Y offers the grid’s levels',
  menu.join(', ')
);
await page.evaluate(() =>
  [...document.querySelectorAll('.menu [role="menuitem"], .menu button')]
    .find((b) => b.textContent.trim() === '100% (actual size)')
    ?.click()
);
await sleep(500);
s = await state();
check(s.label === '100%', '100% chosen: rail shows 100%', s.label);
// (Service Agreement is A4: 595 pt = 793 px at 100%, plus the cell's padding)
check(
  Math.abs(s.cellW - (793 + 12)) <= 3,
  '100%: a page at its actual size',
  `${s.cellW}px`
);

/* Shortcuts and Ctrl + wheel -------------------------------------------- */
await page.evaluate(() => document.querySelector('.og-list')?.focus());
await page.keyboard.down(MOD);
await page.keyboard.press('Minus');
await page.keyboard.up(MOD);
await sleep(300);
const afterKey = (await state()).label;
check(afterKey !== '100%', 'Zoom out shortcut zooms the grid out', afterKey);
// (the zoom settles: remembered, drawn sharp)
await sleep(800);
// (a point on a page, for the wheel: the first page's paper)
const box = await page.evaluate(() => {
  const r = document
    .querySelector('.og-cell .og-paper')
    .getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + Math.min(r.height / 3, 200) };
});
await page.mouse.move(box.x, box.y);
const scrollTo = (y) =>
  page.evaluate((y) => {
    document.querySelector('.og-scroll').scrollTop = y;
  }, y);
// Frame by frame while it zooms: the size the pages are seen at, and the
// page at the top of the view with the point on it at the view's top
// (its share of the page above the view; its gap below the view's top
// when it starts lower)
const watch = () =>
  page.evaluate(() => {
    window.__ogSeen = [];
    window.__ogTop = [];
    const tick = () => {
      const sc = document.querySelector('.og-scroll');
      const v = sc.getBoundingClientRect();
      const cells = [...document.querySelectorAll('.og-cell')];
      window.__ogSeen.push(Math.round(cells[0].getBoundingClientRect().width));
      const c = cells.find((c) => c.getBoundingClientRect().bottom > v.top + 1);
      const r = c.getBoundingClientRect();
      const f = Math.max(0, (v.top - r.top) / r.height);
      window.__ogTop.push({
        page: c.dataset.index,
        f: Math.round(f * 1000) / 1000,
        gap: Math.round(r.top - v.top),
        scrollTop: Math.round(sc.scrollTop),
        firstTop: Math.round(cells[0].getBoundingClientRect().top - v.top),
      });
      if (window.__ogSeen.length < 40) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
const frames = () =>
  page.evaluate(() => ({
    seen: [...new Set(window.__ogSeen)],
    top: window.__ogTop,
  }));
/** The page at the top stayed: the same page, its point at the top kept */
const steady = (top) =>
  top.every(
    (t) =>
      t.page === top[0].page &&
      (top[0].f > 0
        ? Math.abs(t.f - top[0].f) < 0.02
        : t.f === 0 && Math.abs(t.gap - top[0].gap) <= 1)
  );
const brief = (top) =>
  [top[0], top[top.length - 1]]
    .map((t) => `p${t.page} f${t.f} gap${t.gap} st${t.scrollTop}`)
    .join(' → ');
const notch = async (dir) => {
  await page.keyboard.down(MOD);
  // (one notch: a Mac sends a line, 40 px; Windows and Linux 100 px)
  await page.mouse.wheel({
    deltaY: dir * (process.platform === 'darwin' ? 40 : 100),
  });
  await page.keyboard.up(MOD);
  await sleep(800);
};

// From the top of the document: zooming out, then in, the first row stays
// where it is (fully in view, nothing scrolls away)
await scrollTo(0);
await sleep(200);
await watch();
await notch(1);
const afterWheel = (await state()).label;
let f = await frames();
check(
  parseInt(afterWheel) < parseInt(afterKey),
  'Ctrl + wheel zooms the grid',
  `${afterKey} → ${afterWheel}`
);
check(
  f.seen.length >= 4,
  'a wheel notch glides (sizes in between), not one jump',
  `${f.seen.length} sizes: ${f.seen.slice(0, 8).join(', ')}…`
);
check(
  f.top.every((t) => t.scrollTop === 0 && t.firstTop === f.top[0].firstTop),
  'zooming out from the top: the first page stays where it is',
  brief(f.top)
);
await watch();
await notch(-1);
await notch(-1);
f = await frames();
check(
  f.top.every(
    (t) =>
      t.scrollTop === 0 && t.firstTop === f.top[0].firstTop && t.firstTop >= 0
  ),
  'zooming in from the top: the first row stays fully in view (its top never cut off)',
  brief(f.top)
);

// Further down: the page at the top of the view stays there
const midway = await page.evaluate(() => {
  const sc = document.querySelector('.og-scroll');
  return Math.round((sc.scrollHeight - sc.clientHeight) * 0.4);
});
check(
  midway > 50,
  'the grid scrolls at this zoom (for the next checks)',
  `${midway}px`
);
await scrollTo(midway);
await sleep(300);
await watch();
await notch(-1);
f = await frames();
check(
  steady(f.top),
  'scrolled down, zooming in: the page at the top stays at the top',
  brief(f.top)
);
await watch();
await notch(1);
f = await frames();
check(
  steady(f.top),
  'scrolled down, zooming out: the page at the top stays at the top',
  brief(f.top)
);

/* A trackpad pinch: Ctrl-less wheel events with ctrlKey, small deltas ----- */
const pinchFrom = (await state()).cellW;
const pinchSteps = [];
await watch();
for (let i = 0; i < 12; i++) {
  await page.evaluate(
    ({ x, y }) =>
      document.querySelector('.og-scroll').dispatchEvent(
        new WheelEvent('wheel', {
          deltaY: -4,
          deltaMode: 0,
          ctrlKey: true,
          clientX: x,
          clientY: y,
          bubbles: true,
          cancelable: true,
        })
      ),
    box
  );
  await sleep(16);
  pinchSteps.push(Math.round((await state()).cellW));
}
f = await frames();
await sleep(300);
check(
  new Set(pinchSteps).size >= 8 &&
    pinchSteps.every((w, i) => !i || w >= pinchSteps[i - 1]),
  'a pinch follows the fingers (a little bigger each event)',
  `${Math.round(pinchFrom)} → ${pinchSteps.join(', ')}`
);
check(
  steady(f.top),
  'pinching: the page at the top stays at the top',
  brief(f.top)
);
const kept = (await state()).label;
// (a picture of the grid for review: SHOT_DIR=… node bench/check-organize-zoom.mjs)
if (process.env.SHOT_DIR) {
  await sleep(1500);
  await page.screenshot({
    path: `${process.env.SHOT_DIR}/organize-${kept}.png`,
  });
}
const viewerZoom = await page.evaluate(() => {
  const v = window.__acro.viewer;
  return Math.round((v.zoom(v.current) ?? 0) * 100);
});

/* Document view: the viewer's controls again -------------------------- */
await page.evaluate(() =>
  [...document.querySelectorAll('#left-panel button')]
    .find((b) => b.textContent.trim() === 'Document')
    .click()
);
await sleep(600);
s = await state();
check(
  s.pageInput && s.zoomIn,
  "Document view: the rail's page and zoom controls"
);
check(
  s.label === `${viewerZoom}%`,
  'Document view: the rail shows the viewer’s zoom',
  `${s.label} vs ${viewerZoom}%`
);

/* Back to the grid: its zoom is kept ------------------------------------ */
await page.evaluate(() =>
  [...document.querySelectorAll('#left-panel button')]
    .find((b) => b.textContent.trim() === 'Page grid')
    .click()
);
await sleep(500);
s = await state();
check(
  s.label === kept && s.pageInput,
  'Page grid again: its zoom is kept',
  s.label
);

/* Dragging a page: the others move aside; let go, it moves --------------- */
const rots = () =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    return JSON.stringify(v.pageRotations(v.current));
  });
for (let i = 0; i < 4; i++) await clickRail('Zoom out');
await sleep(900);
await page.evaluate(() => (document.querySelector('.og-scroll').scrollTop = 0));
await sleep(300);
// (page 1 turned, to tell the pages apart)
const p0 = await page.evaluate(() => {
  const r = document
    .querySelector('.og-cell .og-paper')
    .getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
});
await page.mouse.click(p0.x, p0.y);
await sleep(300);
await page.evaluate(() =>
  document.querySelector('.og-head [aria-label="Rotate clockwise"]').click()
);
if (
  !(await until(page, () => {
    const v = window.__acro.viewer;
    return JSON.stringify(v.pageRotations(v.current)) === '[1,0]';
  }))
) {
  console.log('  diag (page 1 not turned)', await diag());
  console.log(
    '  viewer',
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      return JSON.stringify({
        opening: [...(v.opening ?? [])].map(String),
        docIds: [...(v.docIds ?? new Map()).entries()],
        toasts: [...document.querySelectorAll('.toast')].map(
          (t) => t.textContent
        ),
      });
    })
  );
  console.log(logs.slice(-20).join(String.fromCharCode(10)));
}
await sleep(1500);
const turned = await rots();
const paper = (n) =>
  page.evaluate((n) => {
    const r = document
      .querySelectorAll('.og-cell .og-paper')
      [n].getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  }, n);
const dragShow = () =>
  page.evaluate(() => {
    const cells = [...document.querySelectorAll('.og-cell')];
    return {
      moved: cells.filter((c) => c.style.transform).length,
      lifted: cells.filter((c) => c.classList.contains('is-lifted')).length,
      line: !!document.querySelector('.og-line.is-on'),
    };
  });
const dragTo = async () => {
  const a = await paper(0);
  const b = await paper(1);
  await page.mouse.move(a.x + a.w / 2, a.y + a.h / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + a.w / 2 + 20, a.y + a.h / 2, { steps: 4 });
  await page.mouse.move(b.x + b.w - 6, b.y + b.h / 2, { steps: 12 });
  await sleep(450);
};
await dragTo();
let ds = await dragShow();
check(
  ds.moved >= 1 && ds.lifted === 1 && !ds.line,
  'dragging a page: the other pages move aside to show where it goes (no line)',
  JSON.stringify(ds)
);
await page.keyboard.press('Escape');
await sleep(500);
ds = await dragShow();
await page.mouse.up();
await sleep(800);
check(
  !ds.moved && !ds.lifted && (await rots()) === turned,
  'Esc: the pages go back, nothing moves',
  `${JSON.stringify(ds)} ${turned} → ${await rots()}`
);
await dragTo();
await page.mouse.up();
const movedOk = await until(
  page,
  (t) => {
    const v = window.__acro.viewer;
    return JSON.stringify(v.pageRotations(v.current)) !== t;
  },
  turned,
  8000
);
check(
  movedOk && JSON.parse(await rots())[1] === 1,
  'let go: the page moves there',
  `${turned} → ${await rots()}`
);
await sleep(600);
ds = await dragShow();
check(
  !ds.moved && !ds.lifted,
  'the grid is drawn in the new order',
  JSON.stringify(ds)
);

await app.close();
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
