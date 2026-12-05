// Every scrollbar looks the same on every system: 10px, no track or arrows,
// shown only while its area scrolls (or the pointer is at its edge), in
// Home, the All tools panel, the viewer and a tool page. Hidden ones stay
// hidden.
//   node bench/check-scrollbars.mjs
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
const { PDFDocument, StandardFonts } = require('../../node_modules/pdf-lib');
const { PNG } = require('../../node_modules/pngjs');

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};

const dir = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-sb-'));
const file = join(dir, 'pages.pdf');
{
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= 12; i++)
    doc
      .addPage([612, 792])
      .drawText(`Page ${i}`, { x: 72, y: 700, size: 24, font });
  writeFileSync(file, await doc.save());
}

const app = await launch({ args: [file] });
const { page } = app;
await page.setViewport({ width: 1000, height: 460 });
await page.waitForFunction(
  () => document.querySelector('#view-doc.is-active'),
  {
    timeout: 30000,
  }
);
await sleep(2500);

// The element's scrollbar: its width, whether it's shown, and its strip
// on the screen. `find` runs in the page and returns the element.
const probe = (find) =>
  page.evaluate((src) => {
    const el = new Function(`return (${src})()`)();
    if (!el) return null;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    // (room kept on both sides for it, as in the viewer: half is the bar)
    const bar =
      (r.width -
        el.clientWidth -
        parseFloat(cs.borderLeftWidth) -
        parseFloat(cs.borderRightWidth)) /
      (/both-edges/.test(cs.scrollbarGutter) ? 2 : 1);
    return {
      bar: Math.round(bar),
      scrolls: el.scrollHeight > el.clientHeight + 1,
      shown: el.classList.contains('pw-sb-shown'),
      strip: {
        x: r.right - parseFloat(cs.borderRightWidth) - bar,
        y: r.top + 4,
        width: Math.max(1, bar),
        height: Math.max(1, Math.min(r.height - 8, 200)),
      },
    };
  }, find.toString());
// (a whole-window screenshot, cut down here: a clipped one lays the page
// out again, which resets its scrollbars)
let shot = 0;
const strip = async (s) => {
  const buf = await page.screenshot({
    type: 'png',
    captureBeyondViewport: false,
  });
  if (process.env.SB_SHOTS)
    writeFileSync(join(process.env.SB_SHOTS, `window-${++shot}.png`), buf);
  const full = PNG.sync.read(buf);
  const scale = full.width / (await page.evaluate(() => innerWidth));
  const x0 = Math.round(s.x * scale);
  const y0 = Math.round(s.y * scale);
  const w = Math.max(1, Math.round(s.width * scale));
  const h = Math.max(1, Math.round(s.height * scale));
  const out = { data: new Uint8Array(w * h * 4) };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const from = ((y0 + y) * full.width + x0 + x) * 4;
      out.data.set(full.data.subarray(from, from + 4), (y * w + x) * 4);
    }
  return out;
};
/** The share of pixels that changed (by more than a faint tint) */
const diff = (a, b) => {
  let changed = 0;
  const n = a.data.length / 4;
  for (let i = 0; i < a.data.length; i += 4) {
    const d =
      Math.abs(a.data[i] - b.data[i]) +
      Math.abs(a.data[i + 1] - b.data[i + 1]) +
      Math.abs(a.data[i + 2] - b.data[i + 2]);
    if (d > 45) changed++;
  }
  return changed / n;
};
const scrollBy = (find, dy) =>
  page.evaluate(
    (src, dy) => {
      const el = new Function(`return (${src})()`)();
      el.scrollTop += dy;
    },
    find.toString(),
    dy
  );

/** Rest → scrolled (thumb shows) → a second later (gone again) */
async function scrollbar(name, find) {
  const rest = await probe(find);
  if (!rest?.scrolls) {
    check(
      false,
      `${name}: scrolls (to test its scrollbar)`,
      JSON.stringify(rest)
    );
    return;
  }
  const before = await strip(rest.strip);
  await scrollBy(find, 40);
  await sleep(120);
  const during = await probe(find);
  const shownPx = await strip(rest.strip);
  await sleep(1500);
  const after = await probe(find);
  const afterPx = await strip(rest.strip);
  const visible = diff(before, shownPx);
  const left = diff(before, afterPx);
  check(
    rest.bar >= 9 && rest.bar <= 10 && !rest.shown,
    `${name}: a 10px scrollbar, hidden at rest`,
    JSON.stringify({ bar: rest.bar, shown: rest.shown })
  );
  check(
    during.shown && visible > 0.05,
    `${name}: scrolling shows it`,
    JSON.stringify({ shown: during.shown, changed: visible.toFixed(3) })
  );
  check(
    !after.shown && left < 0.01,
    `${name}: a moment later it's gone`,
    JSON.stringify({ shown: after.shown, changed: left.toFixed(3) })
  );
  return rest;
}

// The All tools panel
await page.evaluate(() => {
  const all = document.querySelector('#gb-tabs [data-panel="all"]');
  if (!all?.classList.contains('is-active')) all?.click();
});
await sleep(600);
const lp = await scrollbar('All tools panel', () =>
  document.querySelector('#left-panel .lp-body')
);
// At its edge, the pointer brings it back
if (lp) {
  await page.mouse.move(lp.strip.x + 4, lp.strip.y + 40);
  await sleep(200);
  const near = await probe(() =>
    document.querySelector('#left-panel .lp-body')
  );
  check(near?.shown, 'All tools panel: the pointer at its edge shows it');
  await page.mouse.move(500, 300);
  await sleep(1300);
}

// The viewer (in its shadow root)
await scrollbar('viewer', () =>
  window.__acro.viewer.shadow().querySelector('.bg-bg-app')
);

// Hidden ones stay hidden: the tab strip
const tabs = await page.evaluate(() => {
  const t = document.querySelector('#tabs');
  return t && t.offsetHeight - t.clientHeight;
});
check(tabs === 0, 'the tab strip has no scrollbar', String(tabs));

// A tool page (its own document): the same scrollbar
await page.evaluate(() => {
  const b = [...document.querySelectorAll('#left-panel .lp-tool')].find(
    (x) =>
      x.getClientRects().length &&
      (x.querySelector('span')?.textContent.trim() || x.textContent.trim()) ===
        'Compress a PDF'
  );
  b?.click();
});
const frame = await (async () => {
  for (let i = 0; i < 60; i++) {
    const f = page
      .frames()
      .find((f) => f.url().startsWith('app://tools/') && !f.isDetached());
    if (f) return f;
    await sleep(250);
  }
  return null;
})();
await sleep(1500);
const tool = frame
  ? await frame.evaluate(() => {
      const box = document.createElement('div');
      box.style.cssText =
        'position:fixed;left:0;top:0;width:200px;height:100px;overflow:auto';
      box.innerHTML = '<div style="height:400px"></div>';
      document.body.append(box);
      const bar = box.offsetWidth - box.clientWidth;
      box.scrollTop = 30;
      return new Promise((resolve) =>
        setTimeout(() => {
          const shown = box.classList.contains('pw-sb-shown');
          box.remove();
          resolve({
            bar,
            shown,
            styled: !!document.querySelector('style[data-pw="scrollbars"]'),
          });
        }, 100)
      );
    })
  : null;
// (2.0: a tool's page is hidden, driven by Paperwing's own panel, so it's
// never seen scrolling: only its scrollbar's look is checked)
check(
  tool?.bar === 10 && tool.styled,
  'a tool page (hidden, driven by a native tool): the same 10px scrollbar',
  JSON.stringify(tool)
);

// Home
await page.click('#home-btn');
await sleep(800);
await scrollbar('Home', () => document.querySelector('.home-main'));

await app.close();
console.log(
  failures ? `${failures} check(s) failed` : 'all scrollbar checks passed'
);
process.exitCode = failures ? 1 : 0;
