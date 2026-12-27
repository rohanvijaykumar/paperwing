/** The signing page for the benches: built, served with its own strict
 *  policy, and the Chrome to use it in (check-sign-page.mjs,
 *  check-request-return.mjs) */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';
import puppeteer from 'puppeteer-core';
import { CSP, FRAME } from '../../sign/csp.mjs';
import { ROOT } from './sign-request-fixtures.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.wasm': 'application/wasm',
};

/** Serves the page at `origin`/sign/; `missing` fills with what was asked
 *  for and isn't there */
export async function servePage({ build = true } = {}) {
  // (built in a folder of its own: another bench may be building it too)
  const DIST = build
    ? mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-sign-dist-'))
    : resolve(ROOT, 'dist-sign');
  if (build) {
    process.on('exit', () => rmSync(DIST, { recursive: true, force: true }));
    const vite = resolve(ROOT, 'node_modules/vite/bin/vite.js');
    const r = spawnSync(
      process.execPath,
      [vite, 'build', '--config', 'sign/vite.config.ts', '--logLevel', 'error'],
      {
        cwd: ROOT,
        stdio: 'inherit',
        env: { ...process.env, SIGN_OUT: DIST },
      }
    );
    if (r.status) throw new Error("the signing page didn't build");
  }
  const missing = [];
  const server = createServer((req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = resolve(DIST, `.${path.replace(/^\/sign/, '')}`);
    const at = path === '/sign/' ? join(DIST, 'index.html') : file;
    if (
      !at.startsWith(DIST + sep) ||
      !path.startsWith('/sign/') ||
      !existsSync(at)
    ) {
      if (path !== '/favicon.ico') missing.push(`${req.method} ${path}`);
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': TYPES[extname(at)] ?? 'application/octet-stream',
      'Content-Security-Policy': `${CSP}; ${FRAME}`,
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(readFileSync(at));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    missing,
    close: () => server.close(),
  };
}

/** Chrome, unseen; CHROME_PATH picks another browser */
export function launchChrome() {
  const chrome = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].find((p) => p && existsSync(p));
  if (!chrome) throw new Error('Chrome not found: set CHROME_PATH');
  return puppeteer.launch({
    executablePath: chrome,
    headless: true,
    args: ['--no-sandbox'],
  });
}
