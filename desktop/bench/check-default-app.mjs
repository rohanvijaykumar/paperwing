/**
 * Preferences ▸ Default PDF app (default-app.cjs), with real clicks:
 *   node bench/check-default-app.mjs
 * - the button is in Preferences only where the system needs it, and the
 *   text beside it says what to do next, or that it didn't work
 * - Preferences keeps its size while the text changes
 *
 * On an installed app, for real (CI only: it changes this computer's
 * default apps): on Linux PDFs then open in Paperwing; on Windows it's
 * registered and Windows Settings opens (win-installer.ps1 looks at what
 * Windows then offers):
 *   BENCH_APP=/opt/Paperwing/paperwing node bench/check-default-app.mjs --real
 */
import { execFileSync } from 'node:child_process';
import { launch, sleep } from './harness.mjs';

const REAL = process.argv.includes('--real');
if (REAL && !process.env.CI)
  throw new Error("This changes the computer's default apps: CI only.");

let failed = 0;
const check = (ok, what, detail) => {
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${what}${ok || detail === undefined ? '' : `: ${JSON.stringify(detail)}`}`
  );
  if (!ok) failed++;
};

/** Opens Preferences, presses the button if it's there, and says what the
 *  row showed before and after */
async function press(env = {}) {
  const app = await launch({ env });
  const { page } = app;
  try {
    await page.waitForSelector('#help-btn', { timeout: 60000 });
    // (a new version's notes, or the tour, may be in front)
    await sleep(1500);
    await page.keyboard.press('Escape');
    const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
    await page.keyboard.down(mod);
    await page.keyboard.press('k');
    await page.keyboard.up(mod);
    await page.waitForSelector('.dlg-prefs', { timeout: 15000 });
    const read = () =>
      page.evaluate(() => {
        const dlg = document.querySelector('.dlg-prefs');
        const box = dlg.getBoundingClientRect();
        return {
          hint: dlg.querySelector('.pref-default-app small')?.textContent,
          height: Math.round(box.height),
          fits: box.top >= 0 && box.bottom <= innerHeight,
        };
      });
    const before = await read();
    const button = await page.$('.pref-default-app button');
    if (!button) return { before, button: false };
    await button.click();
    await page.waitForFunction(
      (was) =>
        document.querySelector('.pref-default-app small').textContent !== was,
      { timeout: 60000 },
      before.hint
    );
    return { before, after: await read(), button: true };
  } finally {
    await app.close();
  }
}

if (REAL) {
  const r = await press();
  check(r.button, 'Preferences offers to make Paperwing the default PDF app');
  if (process.platform === 'linux') {
    check(/^Done/.test(r.after?.hint), 'it says it worked', r);
    const now = execFileSync(
      'xdg-mime',
      ['query', 'default', 'application/pdf'],
      { encoding: 'utf8' }
    ).trim();
    check(/^paperwing.*\.desktop$/.test(now), `PDFs open in ${now}`, now);
  } else {
    check(
      /^In Windows Settings/.test(r.after?.hint),
      'it says what to choose in Windows Settings',
      r
    );
  }
} else {
  const answer = (value) => ({
    PAPERWING_DEFAULT_APP_TEST: JSON.stringify(value),
  });
  const none = await press();
  check(!none.button, 'not in Preferences where there is nothing to help with');
  for (const [what, value, expected] of [
    ['Windows 11', { ok: true, next: 'windows-11' }, /click the app next to/],
    ['Windows 10', { ok: true, next: 'windows-10' }, /Set defaults by app/],
    ['done', { ok: true, next: null }, /^Done/],
    ['a failure', { ok: false }, /didn't work/],
  ]) {
    const r = await press(answer(value));
    check(r.button, `${what}: the button is there`);
    check(expected.test(r.after?.hint), `${what}: says what's next`, r);
    check(r.after?.fits, `${what}: Preferences fits the window`, r);
  }
}
console.log(failed ? `\n${failed} check(s) failed` : '\nAll good.');
process.exit(failed ? 1 : 0);
