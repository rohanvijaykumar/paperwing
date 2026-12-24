/**
 * The viewer's own pop-ups (the ones it draws itself, in its shadow tree,
 * and that only come up partway through a task) look like Paperwing's, in
 * the light and the dark theme, in a normal window and the smallest one
 * (360×280):
 *  - Calibrate: its box while the two ends are clicked and while the
 *    length is typed, the line it draws on the page, and Calibrate with a
 *    distance measurement selected (its line is used, no clicks)
 *  - Set scale, New and Edit scale area, Copy scale area to pages
 *  - the hint shown when a scale area or a zoom box is to be dragged
 *  - the menu over a selected markup
 * Each is checked for: the theme's surface and text colours, Paperwing's
 * font, corners and shadow, its buttons (an accent pill for the main one,
 * an outlined pill for the others), fields without spinner arrows, labels
 * in sentence case and short (no sentences in a pop-up), the keyboard
 * (Enter, Escape) and that nothing is off the window.
 *
 *   node bench/check-viewer-popups.mjs [--shots=<dir>] [name filter…]
 */
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';
import { drawingPdf } from './make-measure-fixtures.mjs';

const args = process.argv.slice(2);
const shotsDir = args.find((a) => a.startsWith('--shots='))?.slice(8);
const filters = args.filter((a) => !a.startsWith('--'));
const wanted = (name) =>
  !filters.length || filters.some((f) => name.includes(f));

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
};

const dir = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-pops-'));
const drawing = join(dir, 'drawing.pdf');
writeFileSync(drawing, await drawingPdf());

const app = await launch({ args: [drawing] });
const { page } = app;
page.on('pageerror', (e) => console.log('page error:', e.message));
page.on('dialog', (d) => d.dismiss().catch(() => {}));
await page.setViewport({ width: 1300, height: 850 });
await page.waitForFunction(
  () =>
    document.querySelector('#view-doc.is-active') &&
    !document.querySelector('#doc-stage.is-loading') &&
    window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total &&
    globalThis.__pwMeasure,
  { timeout: 30000 }
);
await sleep(2500);
// (the welcome toast would sit over the pages)
await page.evaluate(() => {
  for (const t of document.querySelectorAll('#toasts .toast')) t.remove();
});

const until = async (fn, arg, timeout = 6000) => {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const r = await page.evaluate(fn, arg).catch(() => false);
    if (r) return r;
    await sleep(100);
  }
  return false;
};

async function setTheme(theme) {
  await page.evaluate(async (t) => {
    localStorage.setItem('paperwing:theme', t);
    window.dispatchEvent(new CustomEvent('paperwing:themechange'));
    await window.paperwing?.setTheme?.(t);
  }, theme);
  await sleep(500);
}

const command = (id) =>
  page.evaluate((id) => {
    const v = window.__acro.viewer;
    v.command(v.current, id);
  }, id);
const phase = () =>
  page.evaluate(() => {
    const v = window.__acro.viewer;
    return globalThis.__pwMeasure.calibration.get(v.docIdOf(v.current)).phase;
  });

/** Page 1 at 100% (a point a pixel), its top left on the screen */
async function showPage(i = 0) {
  await page.evaluate((i) => {
    const v = window.__acro.viewer;
    v.setZoom(v.current, 1);
    v.goToPage(v.current, i + 1);
  }, i);
  await sleep(900);
  return page.evaluate((i) => {
    const v = window.__acro.viewer;
    const r = window.__acro.pageBox(v.current, i)?.getBoundingClientRect();
    return r && { x: r.x, y: r.y };
  }, i);
}
/** A PDF point (y up) of US Letter page `g` on the screen */
const at = (g, x, y) => ({ x: g.x + x, y: g.y + (792 - y) });
async function clickAt(p) {
  await page.mouse.move(p.x + 10, p.y + 10);
  await page.mouse.move(p.x, p.y, { steps: 3 });
  await sleep(150);
  await page.mouse.down();
  await page.mouse.up();
  await sleep(350);
}
async function drag(a, b) {
  await page.mouse.move(a.x + 10, a.y + 10);
  await page.mouse.move(a.x, a.y, { steps: 3 });
  await sleep(150);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 5 });
  await page.mouse.move(b.x, b.y, { steps: 5 });
  await sleep(150);
  await page.mouse.up();
  await sleep(700);
}

async function shoot(combo, name, sel) {
  if (!shotsDir) return;
  const d = join(shotsDir, combo);
  mkdirSync(d, { recursive: true });
  await page.screenshot({ path: join(d, `${name}.png`) });
  // (and the pop-up alone, a little around it)
  const r = await page.evaluate((sel) => {
    const e = window.__acro.viewer.shadow()?.querySelector(sel);
    const b = e?.getBoundingClientRect();
    return b && b.width > 0 && { x: b.x, y: b.y, w: b.width, h: b.height };
  }, sel);
  if (!r) return;
  const vw = page.viewport();
  const x = Math.max(0, r.x - 16);
  const y = Math.max(0, r.y - 16);
  await page.screenshot({
    path: join(d, `${name}-close.png`),
    clip: {
      x,
      y,
      width: Math.min(vw.width - x, r.w + 32),
      height: Math.min(vw.height - y, r.h + 32),
    },
  });
}

/**
 * What a pop-up (the first match of `sel` in the viewer's shadow tree)
 * looks like, against Paperwing's tokens: the theme's colours, read from
 * the app's own stylesheet
 */
function measure(sel) {
  const root = window.__acro.viewer.shadow();
  const el = root?.querySelector(sel);
  if (!el || !el.getClientRects().length) return null;
  const probe = document.createElement('div');
  document.body.append(probe);
  const token = (v, prop = 'backgroundColor') => {
    probe.style.cssText = `position:fixed;${prop === 'color' ? 'color' : 'background-color'}:var(${v})`;
    return getComputedStyle(probe)[prop];
  };
  const tokens = {
    surface: token('--surface'),
    text: token('--text', 'color'),
    accent: token('--accent'),
    onAccent: token('--on-accent', 'color'),
    toastBg: token('--toast-bg'),
    toastFg: token('--toast-fg', 'color'),
  };
  probe.remove();
  const cs = getComputedStyle(el);
  const b = el.getBoundingClientRect();
  const shown = (e) => e.getClientRects().length > 0;
  const buttons = [...el.querySelectorAll('button')]
    .filter(shown)
    .map((btn) => {
      const s = getComputedStyle(btn);
      const r = btn.getBoundingClientRect();
      return {
        text: btn.textContent.trim(),
        label: btn.getAttribute('aria-label') ?? '',
        primary: btn.classList.contains('bg-accent'),
        outlined: /\bborder-border-default\b/.test(btn.className),
        iconOnly: !btn.textContent.trim(),
        bg: s.backgroundColor,
        color: s.color,
        radius: parseFloat(s.borderTopLeftRadius),
        border: parseFloat(s.borderTopWidth),
        weight: Number(s.fontWeight),
        height: r.height,
        font: s.fontFamily,
      };
    });
  const numbers = [...el.querySelectorAll('input[type="number"]')]
    .filter(shown)
    .map((i) => getComputedStyle(i).appearance);
  const fields = [
    ...el.querySelectorAll(
      'input:not([type]), input[type="text"], input[type="number"], select'
    ),
  ]
    .filter(shown)
    .map((i) => {
      const s = getComputedStyle(i);
      return {
        label: i.getAttribute('aria-label') ?? '',
        bg: s.backgroundColor,
        color: s.color,
        radius: parseFloat(s.borderTopLeftRadius),
        height: i.getBoundingClientRect().height,
      };
    });
  // The words it shows (its own text, not what's typed or picked)
  const lines = [];
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const p = n.parentElement;
    if (!p || !shown(p) || p.closest('select, option, svg')) continue;
    const t = n.nodeValue.trim();
    if (t) lines.push({ t, tag: p.tagName.toLowerCase() });
  }
  // (nothing of the app's over it: its middle and its corners, on the
  // window, are the pop-up's)
  const inset = 8;
  const onTop = [
    [b.x + b.width / 2, b.y + b.height / 2],
    [b.x + inset, b.y + inset],
    [b.right - inset, b.y + inset],
    [b.x + inset, b.bottom - inset],
    [b.right - inset, b.bottom - inset],
  ]
    .filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight)
    .every(([x, y]) => {
      const top = document.elementFromPoint(x, y);
      return (
        !!top &&
        (top === root.host || root.host.contains(top)) &&
        el.contains(root.elementFromPoint(x, y))
      );
    });
  return {
    onTop,
    rect: { x: b.x, y: b.y, r: b.right, b: b.bottom, w: b.width, h: b.height },
    view: { w: innerWidth, h: innerHeight },
    bg: cs.backgroundColor,
    color: cs.color,
    font: cs.fontFamily,
    radius: parseFloat(cs.borderTopLeftRadius),
    shadow: cs.boxShadow,
    borderW: parseFloat(cs.borderTopWidth),
    tokens,
    buttons,
    numbers,
    fields,
    lines,
  };
}

/** Words in a label that should be lower case ("Add Scale") */
const titleCased = (t) =>
  t
    .split(/\s+/)
    .slice(1)
    .filter(
      (w) => /^[A-Z][a-z]/.test(w) && !/^(PDF|Esc|Escape|Enter)$/.test(w)
    );

/** Checks every pop-up has to pass */
function looks(where, m, { kind = 'popover', short = false } = {}) {
  if (!m) return check(false, `${where}: shown`);
  const t = m.tokens;
  if (kind === 'hint') {
    check(
      m.bg === t.toastBg && m.color === t.toastFg,
      `${where}: the toast's colours`,
      `${m.bg} on ${m.color}`
    );
  } else {
    check(
      m.bg === t.surface && m.color === t.text,
      `${where}: the theme's surface and text`,
      `${m.bg} / ${m.color} (want ${t.surface} / ${t.text})`
    );
    check(
      m.radius === (kind === 'dialog' ? 10 : 8),
      `${where}: Paperwing's corners`,
      `${m.radius}px`
    );
    check(
      m.borderW === 0 && m.shadow !== 'none',
      `${where}: a shadow, no border`,
      `border ${m.borderW}px`
    );
  }
  check(/Source Sans 3/.test(m.font), `${where}: Paperwing's font`, m.font);
  const off =
    m.rect.x < 0 ||
    m.rect.y < 0 ||
    m.rect.r > m.view.w + 0.5 ||
    m.rect.b > m.view.h + 0.5;
  check(
    !off,
    `${where}: on the window`,
    `${Math.round(m.rect.x)},${Math.round(m.rect.y)} ${Math.round(m.rect.w)}×${Math.round(m.rect.h)} in ${m.view.w}×${m.view.h}`
  );
  if (kind !== 'hint') check(m.onTop, `${where}: nothing over it`);
  for (const b of m.buttons.filter((b) => !b.iconOnly)) {
    if (b.primary)
      check(
        b.bg === t.accent &&
          b.color === t.onAccent &&
          b.radius >= 15 &&
          b.weight >= 700,
        `${where}: "${b.text}" is Paperwing's accent pill`,
        `${b.bg} r${b.radius} w${b.weight}`
      );
    else if (b.outlined)
      check(
        // (2 px, which a scaled screen can draw as 1.6)
        b.radius >= 15 && b.border >= 1.5 && b.weight >= 700,
        `${where}: "${b.text}" is Paperwing's outlined pill`,
        `r${b.radius} border ${b.border} w${b.weight}`
      );
  }
  check(
    m.numbers.every((a) => a === 'textfield'),
    `${where}: number fields without spinner arrows`,
    m.numbers.join(',')
  );
  for (const f of m.fields)
    check(
      f.bg === t.surface && f.color === t.text && f.radius === 4,
      `${where}: field "${f.label}" is Paperwing's`,
      `${f.bg} / ${f.color} r${f.radius}`
    );
  const cased = m.lines
    .filter((l) => /^(button|h2|h3|strong|span|label)$/.test(l.tag))
    .filter((l) => l.t.split(/\s+/).length <= 6 && !/[.!?]$/.test(l.t))
    .flatMap((l) => titleCased(l.t).map((w) => `${l.t} (${w})`));
  check(!cased.length, `${where}: labels in sentence case`, cased.join('; '));
  if (short) {
    const long = m.lines.filter((l) => l.t.split(/\s+/).length > 4);
    check(
      !long.length,
      `${where}: short labels, no sentences`,
      long.map((l) => l.t).join(' | ')
    );
  }
}

const CAL = "[data-floating][aria-label='Calibrate']";
const DLG = (label) =>
  `[role='dialog'][aria-modal='true'][aria-label='${label}']`;

const COMBOS = [
  { theme: 'light', width: 1300, height: 850 },
  { theme: 'dark', width: 1300, height: 850 },
  { theme: 'light', width: 360, height: 280 },
  { theme: 'dark', width: 360, height: 280 },
];

let firstNormal = true;
for (const c of COMBOS) {
  const small = c.width < 600;
  const combo = `${c.theme}-${c.width}x${c.height}`;
  console.log(`\n# ${combo}`);
  await page.setViewport({ width: c.width, height: c.height });
  await setTheme(c.theme);
  await sleep(400);
  // (in the smallest window the tools panel would cover the page: put
  // away, as anyone measuring there would)
  if (small)
    await page.evaluate(() =>
      [...document.querySelectorAll('#left-panel [aria-label="Close panel"]')]
        .find((b) => b.getClientRects().length)
        ?.click()
    );
  await sleep(300);

  // Calibrate: while the ends are clicked
  if (wanted('calibrate')) {
    await command('measurement:calibrate');
    await until((s) => !!window.__acro.viewer.shadow().querySelector(s), CAL);
    await sleep(250);
    const m = await page.evaluate(measure, CAL);
    looks(`${combo} Calibrate, first end`, m, { short: true });
    await shoot(combo, 'calibrate-1-first', CAL);
    await page.keyboard.press('Escape');
    await sleep(300);
    check((await phase()) === 'idle', `${combo} Calibrate: Escape stops it`);

    // …and the length typed in
    let g = null;
    if (!small) {
      g = await showPage(0);
      await command('measurement:calibrate');
      await sleep(300);
      await clickAt(at(g, 100, 500));
      await clickAt(at(g, 500, 500));
    } else {
      // (no room to click on a page: its two ends handed over)
      await page.evaluate(() => {
        const v = window.__acro.viewer;
        globalThis.__pwCalibrateWith?.(
          v.docIdOf(v.current),
          0,
          { x: 100, y: 292 },
          { x: 500, y: 292 }
        );
      });
    }
    const shown = await until(
      (s) =>
        !!window.__acro.viewer
          .shadow()
          .querySelector(`${s} input[type="number"]`),
      CAL
    );
    check(!!shown, `${combo} Calibrate: asks for the real length`);
    // (its field takes the focus, and what it's over is put away, a frame
    // or so later: a slow Mac was measured before that)
    await until(
      () =>
        window.__acro.viewer
          .shadow()
          .activeElement?.getAttribute('aria-label') === 'Real length',
      undefined,
      3000
    );
    await sleep(150);
    const m2 = await page.evaluate(measure, CAL);
    looks(`${combo} Calibrate, real length`, m2, { short: true });
    if (m2) {
      const words = m2.lines.map((l) => l.t).join(' | ');
      check(
        /Calibrate/.test(words) &&
          /Line: 400\.0 pt/.test(words) &&
          /Real length/.test(words),
        `${combo} Calibrate: titled, the line's length, "Real length"`,
        words
      );
      check(
        m2.buttons.some((b) => b.primary && b.text === 'Set scale') &&
          m2.buttons.some((b) => b.outlined && b.text === 'Cancel'),
        `${combo} Calibrate: Set scale and Cancel`,
        m2.buttons.map((b) => b.text).join(', ')
      );
    }
    const focus = await page.evaluate(
      () =>
        window.__acro.viewer
          .shadow()
          .activeElement?.getAttribute('aria-label') ?? ''
    );
    check(
      focus === 'Real length',
      `${combo} Calibrate: the length field has the focus`,
      focus
    );
    // The line on the page: Paperwing's accent, set apart from measurements
    const line = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.style.cssText = 'position:fixed;color:var(--accent)';
      document.body.append(probe);
      const accent = getComputedStyle(probe).color;
      probe.remove();
      const svg = window.__acro.viewer
        .shadow()
        .querySelector('svg.pw-calibration-line');
      const l = svg?.querySelector('line');
      if (!l) return null;
      const s = getComputedStyle(l);
      return {
        accent,
        stroke: s.stroke,
        dash: s.strokeDasharray,
        halo: getComputedStyle(svg).filter,
        label: svg.querySelector('text')?.textContent ?? '',
      };
    });
    check(
      !!line &&
        line.stroke === line.accent &&
        line.dash !== 'none' &&
        line.halo !== 'none',
      `${combo} Calibrate: its line is dashed, in the accent, with a halo`,
      JSON.stringify(line)
    );
    await shoot(combo, 'calibrate-2-length', CAL);
    await page.keyboard.press('Escape');
    await sleep(300);
    check(
      (await phase()) === 'idle',
      `${combo} Calibrate: Escape in the box cancels`
    );

    // Enter sets the scale (once)
    if (firstNormal) {
      await command('measurement:calibrate');
      await sleep(300);
      await clickAt(at(g, 100, 500));
      await clickAt(at(g, 500, 500));
      await until(
        (s) =>
          !!window.__acro.viewer
            .shadow()
            .querySelector(`${s} input[type="number"]`),
        CAL
      );
      await page.keyboard.type('50');
      await page.keyboard.press('Enter');
      await sleep(500);
      const s = await page.evaluate(() => {
        const v = window.__acro.viewer;
        const p = globalThis.__pwMeasure.scale.active(v.docIdOf(v.current));
        return { page: p.page, world: p.world };
      });
      // (kept per inch of the page: 400 pt = 50 is 1 in = 9)
      check(
        (await phase()) === 'idle' &&
          s.page.value === 1 &&
          s.page.unit === 'in' &&
          Math.abs(s.world.value - 9) < 1e-6,
        'Calibrate: Enter sets the scale (400 pt = 50: 1 in = 9)',
        JSON.stringify(s)
      );
      // (back to 1 in = 1 in)
      await page.evaluate(() => {
        const v = window.__acro.viewer;
        const b = globalThis.__pwMeasure;
        const d = v.docIdOf(v.current);
        const p = b.scale.active(d);
        b.scale.update(d, p.id, {
          page: { value: 1, unit: 'in' },
          world: { value: 1, unit: 'in' },
        });
      });
    }

    // With a distance measurement selected: its line, no clicks
    if (!small) {
      await page.evaluate(() => {
        const v = window.__acro.viewer;
        v.setTool(v.current, 'distance');
      });
      await sleep(400);
      g = await showPage(0);
      await drag(at(g, 103, 503), at(g, 297, 497));
      // (its length in points, as Calibrate shows it)
      const len = await page.evaluate(() => {
        const v = window.__acro.viewer;
        v.setTool(v.current, null);
        const a = v
          .pageAnnotations(v.current, 0)
          .filter((a) => a.intent === 'LineDimension')
          .at(-1);
        if (!a) return null;
        v.selectAnnot(v.current, a);
        const { start, end } = a.linePoints;
        return Math.hypot(end.x - start.x, end.y - start.y).toFixed(1);
      });
      await sleep(500);
      const menuSel = "[data-epdf-i='annotation'] > .bg-bg-elevated";
      const menu = await page.evaluate(measure, menuSel);
      looks(`${combo} the menu over a selected markup`, menu);
      await shoot(combo, 'markup-menu', menuSel);
      await command('measurement:calibrate');
      // (offered in the box; the two ends can still be clicked instead)
      const offer = await until(
        (s) =>
          [
            ...window.__acro.viewer.shadow().querySelectorAll(`${s} button`),
          ].some((b) => b.textContent.trim() === 'Use selected line'),
        CAL,
        3000
      );
      check(
        !!offer,
        `${combo} Calibrate with a distance selected: offers its line`
      );
      looks(
        `${combo} Calibrate, with a line to offer`,
        await page.evaluate(measure, CAL),
        { short: true }
      );
      await shoot(combo, 'calibrate-3-offer', CAL);
      await page.evaluate((s) => {
        [...window.__acro.viewer.shadow().querySelectorAll(`${s} button`)]
          .find((b) => b.textContent.trim() === 'Use selected line')
          ?.click();
      }, CAL);
      const used = await until(
        (s) =>
          !!window.__acro.viewer
            .shadow()
            .querySelector(`${s} input[type="number"]`),
        CAL,
        3000
      );
      const m3 = await page.evaluate(measure, CAL);
      check(
        !!used && !!len && m3?.lines.some((l) => l.t === `Line: ${len} pt`),
        `${combo} Calibrate, Use selected line: its line (${len} pt), no clicks`,
        m3?.lines.map((l) => l.t).join(' | ')
      );
      await shoot(combo, 'calibrate-4-selected-line', CAL);
      await page.keyboard.press('Escape');
      await sleep(300);
      // (the measurement goes again)
      await page.evaluate(() => {
        const v = window.__acro.viewer;
        for (const a of v
          .pageAnnotations(v.current, 0)
          .filter((a) => a.intent === 'LineDimension'))
          v.removeAnnot(v.current, a);
      });
      await sleep(300);
    }
  }

  // Set scale
  if (wanted('set-scale')) {
    await command('measurement:set-scale');
    const sel = DLG('Set Scale');
    await until((s) => !!window.__acro.viewer.shadow().querySelector(s), sel);
    await sleep(300);
    looks(`${combo} Set scale`, await page.evaluate(measure, sel), {
      kind: 'dialog',
    });
    await shoot(combo, 'set-scale', sel);
    await page.keyboard.press('Escape');
    await sleep(300);
    check(
      !(await page.evaluate(
        (s) => !!window.__acro.viewer.shadow().querySelector(s),
        sel
      )),
      `${combo} Set scale: Escape closes it`
    );
  }

  // Scale areas: the hint, New, Edit, Copy to pages
  if (wanted('scale-area')) {
    let g = small ? null : await showPage(0);
    await command('measurement:scale-area');
    const hint = await until(
      () => !!window.__acro.viewer.shadow().querySelector('.hint-text'),
      undefined,
      2000
    );
    if (hint) {
      looks(
        `${combo} the scale area hint`,
        await page.evaluate(measure, '.hint-text'),
        { kind: 'hint', short: true }
      );
      await shoot(combo, 'scale-area-hint', '.hint-text');
    } else check(false, `${combo} the scale area hint: shown`);
    if (!small) {
      await drag(at(g, 60, 760), at(g, 300, 600));
      const sel = DLG('New Scale Area');
      await until((s) => !!window.__acro.viewer.shadow().querySelector(s), sel);
      await sleep(300);
      looks(`${combo} New scale area`, await page.evaluate(measure, sel), {
        kind: 'dialog',
      });
      await shoot(combo, 'scale-area-new', sel);
      await page.keyboard.press('Escape');
      await sleep(300);
    }
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      globalThis.__pwMeasure.areas.disarm(v.docIdOf(v.current));
    });
    await sleep(300);
    // (page 3's area, "Offset plan")
    const area = await until(() => {
      const v = window.__acro.viewer;
      const b = globalThis.__pwMeasure;
      const d = v.docIdOf(v.current);
      b.areas.ensure(d);
      return b.areas.get(d, 2).length > 0;
    });
    check(!!area, `${combo} page 3 has its scale area`);
    // Its menu (a right-click on it, with scale areas being drawn)
    if (!small && area) {
      const g3 = await showPage(2);
      const mid = await page.evaluate(() => {
        const v = window.__acro.viewer;
        const b = globalThis.__pwMeasure;
        const d = v.docIdOf(v.current);
        const a = b.areas.get(d, 2)[0];
        b.areas.arm(d);
        return {
          x: (a.box.left + a.box.right) / 2,
          y: (a.box.top + a.box.bottom) / 2,
        };
      });
      await sleep(500);
      const p = at(g3, mid.x, mid.y);
      await page.mouse.move(p.x, p.y, { steps: 3 });
      await page.mouse.click(p.x, p.y, { button: 'right' });
      const sel = "[role='menu'][data-floating]";
      await until((s) => !!window.__acro.viewer.shadow().querySelector(s), sel);
      await sleep(250);
      looks(`${combo} a scale area's menu`, await page.evaluate(measure, sel));
      await shoot(combo, 'scale-area-menu', sel);
      await page.keyboard.press('Escape');
      await sleep(300);
      await page.evaluate(() => {
        const v = window.__acro.viewer;
        globalThis.__pwMeasure.areas.disarm(v.docIdOf(v.current));
      });
      await sleep(300);
    }
    for (const [kind, label, name] of [
      ['edit', 'Edit Scale Area', 'scale-area-edit'],
      ['copy', 'Copy Scale Area to Pages', 'scale-area-copy'],
    ]) {
      await page.evaluate((kind) => {
        const v = window.__acro.viewer;
        const b = globalThis.__pwMeasure;
        const d = v.docIdOf(v.current);
        b.areas.dialog(d, { kind, area: b.areas.get(d, 2)[0] });
      }, kind);
      // (the pointer away, so no button shows its hover)
      await page.mouse.move(2, 2);
      const sel = DLG(label);
      await until((s) => !!window.__acro.viewer.shadow().querySelector(s), sel);
      await sleep(300);
      looks(`${combo} ${label}`, await page.evaluate(measure, sel), {
        kind: 'dialog',
      });
      await shoot(combo, name, sel);
      await page.keyboard.press('Escape');
      await sleep(300);
      check(
        !(await page.evaluate(
          (s) => !!window.__acro.viewer.shadow().querySelector(s),
          sel
        )),
        `${combo} ${label}: Escape closes it`
      );
    }
  }

  // A zoom box's hint
  if (wanted('zoom')) {
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      v.setMode(v.current, 'marquee');
    });
    const hint = await until(
      () => !!window.__acro.viewer.shadow().querySelector('.hint-text'),
      undefined,
      2000
    );
    if (hint) {
      looks(
        `${combo} the zoom box hint`,
        await page.evaluate(measure, '.hint-text'),
        { kind: 'hint', short: true }
      );
      await shoot(combo, 'zoom-hint', '.hint-text');
    }
    await page.evaluate(() => {
      const v = window.__acro.viewer;
      v.setMode(v.current, 'select');
    });
    await sleep(300);
  }
  if (!small) firstNormal = false;
}

await page.setViewport({ width: 1300, height: 850 });
await app.close();
console.log(failures ? `\n${failures} failed` : '\nall passed');
process.exit(failures ? 1 : 0);
