/**
 * Screenshots of the app on Linux (or wherever it runs), for a person to
 * look at: Home in light and dark, a PDF open, the main menu and the Share
 * menu. Not a check: it fails only if the app can't be driven at all.
 *   node bench/shot-linux.mjs <folder>
 */
import { copyFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launch, sleep } from './harness.mjs';

const out = process.argv[2] || join(process.env.BENCH_TMP || tmpdir(), 'shots');
mkdirSync(out, { recursive: true });
const profile = mkdtempSync(
  join(process.env.BENCH_TMP || tmpdir(), 'pw-shot-')
);
const sample = fileURLToPath(
  new URL(
    '../../docs/screenshots/samples/Invoice INV-2048.pdf',
    import.meta.url
  )
);
const file = join(profile, 'Invoice INV-2048.pdf');
copyFileSync(sample, file);

const app = await launch({ profile });
const { page } = app;
const shot = (name) => page.screenshot({ path: join(out, `${name}.png`) });
await sleep(3000);
console.log(
  'platform:',
  await page.evaluate(() => window.paperwing?.platform),
  '| window:',
  await page.evaluate(() => `${innerWidth}×${innerHeight}`)
);
for (const theme of ['light', 'dark']) {
  await page.emulateMediaFeatures([
    { name: 'prefers-color-scheme', value: theme },
  ]);
  await sleep(600);
  await shot(`home-${theme}`);
}
await page.emulateMediaFeatures([]);

await app.openFile(file);
for (let i = 0; i < 80; i++) {
  if (
    await page.evaluate(
      () =>
        !!window.__acro?.viewer?.pageInfo(window.__acro.viewer.current)?.total
    )
  )
    break;
  await sleep(250);
}
await sleep(1500);
await shot('pdf-open');

const click = async (sel) => {
  const box = await page.$eval(sel, (el) => {
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  await page.mouse.click(box.x, box.y);
  await sleep(600);
};
await click('#menu-btn');
await shot('main-menu');
await page.keyboard.press('Escape');
await sleep(300);
await click('#share-btn');
await shot('share-menu');
await page.keyboard.press('Escape');

await app.close();
console.log(`screenshots in ${out}`);
