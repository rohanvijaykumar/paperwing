/**
 * Opens the real app (built from this code, throwaway profile, off the
 * screen on Windows) and takes pictures of it, light and dark:
 *   node .claude/skills/verify/look.mjs <out-dir> [steps.mjs] [file.pdf…]
 * steps.mjs does what the change is about, as a user would, and is kept
 * outside the repository:
 *   export default async ({ app, page, shot, sleep, check }) => {
 *     await page.click('#help-btn');
 *     await sleep(400);
 *     await shot('help-menu');
 *     check(await page.$('.menu-item'), 'the Help menu opens');
 *   };
 * Exits with 1 when a check fails or the page reports an error.
 */
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const { launch, sleep } = await import(
  pathToFileURL(join(ROOT, 'desktop', 'bench', 'harness.mjs')).href
);
const [dir, ...rest] = process.argv.slice(2);
if (!dir) {
  console.error('Usage: look.mjs <out-dir> [steps.mjs] [file.pdf…]');
  process.exit(2);
}
const out = resolve(dir);
mkdirSync(out, { recursive: true });
const steps = rest.find((a) => /\.m?js$/.test(a));
const pdfs = rest.filter((a) => /\.pdf$/i.test(a)).map((f) => resolve(f));
if (!pdfs.length)
  pdfs.push(
    join(ROOT, 'docs/screenshots/samples/Service Agreement - Northbeam.pdf')
  );

let failures = 0;
const check = (ok, what) => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
};
const app = await launch({ args: pdfs });
const { page } = app;
const errors = [];
page.on('pageerror', (e) => errors.push(String(e?.message ?? e)));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
const shot = async (name) => {
  await page.screenshot({ path: join(out, `${name}.png`) });
  console.log(`     ${join(out, `${name}.png`)}`);
};
const theme = async (name) => {
  await page.evaluate((t) => {
    localStorage.setItem('paperwing:theme', t);
    window.dispatchEvent(new CustomEvent('paperwing:themechange'));
  }, name);
  await sleep(800);
};
try {
  let pages = 0;
  for (let i = 0; i < 80 && !pages; i++) {
    await sleep(250);
    pages = await page.evaluate(() => {
      const v = window.__acro?.viewer;
      return v?.pageInfo(v.current)?.total ?? 0;
    });
  }
  check(pages > 0, `the document opens (${pages} pages)`);
  await sleep(1500);
  await theme('dark');
  await shot('document-dark');
  await theme('light');
  await shot('document-light');
  if (steps) {
    const { default: go } = await import(pathToFileURL(resolve(steps)).href);
    await go({ app, page, shot, sleep, check, theme });
  }
} catch (e) {
  check(false, `stopped: ${e?.message ?? e}`);
} finally {
  await app.close().catch(() => {});
}
check(!errors.length, `no errors on the page${errors.length ? ':' : ''}`);
for (const e of errors.slice(0, 10)) console.log(`     ${e.slice(0, 300)}`);
process.exit(failures ? 1 : 0);
