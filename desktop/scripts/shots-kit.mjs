/**
 * What the screenshot scripts share (gen-screenshots.mjs in Chrome,
 * gen-desktop-screenshots.mjs in the desktop app): driving the workspace
 * (the page exposes its viewer as window.__acro.viewer) and framing a
 * capture as a macOS window.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function findChrome() {
  const found = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
  ]
    .filter(Boolean)
    .find((p) => existsSync(p));
  if (!found) throw new Error('Chrome not found: set CHROME_PATH');
  return found;
}

export const zoom = (p, level) =>
  p.evaluate((level) => {
    const v = window.__acro.viewer;
    v.command(v.current, `zoom:${level}`);
  }, level);
export const goToPage = (p, n) =>
  p.evaluate((n) => {
    const v = window.__acro.viewer;
    v.goToPage(v.current, n);
  }, n);

/** Highlights (and optionally circles) on the current document */
export async function annotate(p, spec) {
  await p.evaluate(({ page, highlight, circle }) => {
    const v = window.__acro.viewer;
    const a = v.cap('annotation').forDocument(v.docIds.get(v.current));
    if (circle) {
      const { cx, cy, rx, ry } = circle;
      const points = Array.from({ length: 60 }, (_, i) => {
        const k = (i / 59) * Math.PI * 2.08 - 0.3;
        return { x: cx + Math.cos(k) * rx, y: cy + Math.sin(k) * ry };
      });
      a.createAnnotation(page, {
        type: 15,
        id: crypto.randomUUID(),
        pageIndex: page,
        rect: {
          origin: { x: cx - rx - 4, y: cy - ry - 4 },
          size: { width: rx * 2 + 8, height: ry * 2 + 8 },
        },
        inkList: [{ points }],
        color: '#D7193A',
        strokeColor: '#D7193A',
        opacity: 1,
        strokeWidth: 3,
      });
    }
    const rect = {
      origin: { x: highlight.x, y: highlight.y },
      size: { width: highlight.w, height: highlight.h },
    };
    a.createAnnotation(page, {
      type: 9,
      id: crypto.randomUUID(),
      pageIndex: page,
      rect,
      segmentRects: [rect],
      color: '#FFD84D',
      opacity: 0.6,
    });
  }, spec);
  await sleep(600);
  await p.evaluate(() => {
    const v = window.__acro.viewer;
    for (const id of v.docIds.values()) {
      const a = v.cap('annotation').forDocument(id);
      a.deselectAnnotation?.();
      a.setSelection?.([]);
    }
  });
  await sleep(300);
}

export async function clickTool(p, label) {
  await p.waitForFunction(
    (label) => {
      const b = [...document.querySelectorAll('.lp-tool')].find(
        (x) => x.getClientRects().length && x.textContent.trim() === label
      );
      b?.click();
      return !!b;
    },
    { timeout: 15000 },
    label
  );
}

export async function menu(p, button, label) {
  await p.click(button);
  await sleep(300);
  await p.evaluate(
    (label) =>
      [...document.querySelectorAll('.menu-item')]
        .find((b) => b.textContent.includes(label))
        .click(),
    label
  );
  await sleep(800);
}

/** Page thumbnails in the right-hand panel have rendered */
export async function waitThumbs(p) {
  await p
    .waitForFunction(
      () => {
        const found = [];
        const walk = (root) =>
          root.querySelectorAll('*').forEach((el) => {
            if (el.shadowRoot) walk(el.shadowRoot);
            if (el.tagName === 'IMG' || el.tagName === 'CANVAS') found.push(el);
          });
        walk(document);
        const host = document.querySelector('#viewer-host');
        if (!host) return false;
        const hr = host.getBoundingClientRect();
        const thumbs = found.filter((el) => {
          const r = el.getBoundingClientRect();
          return (
            r.width > 40 &&
            r.width < 200 &&
            r.top < innerHeight &&
            r.bottom > 0 &&
            r.left > hr.left + hr.width * 0.6
          );
        });
        return (
          thumbs.length >= 3 &&
          thumbs.every(
            (el) => el.tagName !== 'IMG' || (el.complete && el.naturalWidth)
          )
        );
      },
      { timeout: 30000, polling: 500 }
    )
    .catch(() => console.warn('  thumbnails not detected; continuing'));
  await sleep(2500);
}

/**
 * A capture as a macOS window, filling the picture: rounded corners (what's
 * outside them is transparent, for GitHub's light and dark pages), a hair
 * line around it and the window buttons. `png` is `width`×`height` CSS
 * pixels of the app, drawn at `scale`.
 */
export function windowHtml(png, { width, height, scale, theme = 'light' }) {
  const px = (n) => `${+(n * scale).toFixed(2)}px`;
  const dots = ['#ff5f57', '#febc2e', '#28c840']
    .map(
      (c, i) =>
        `<i style="position: absolute; top: ${px(14)}; left: ${px(14 + i * 20)};
          width: ${px(12)}; height: ${px(12)}; border-radius: 50%; background: ${c}"></i>`
    )
    .join('');
  return `<div style="position: absolute; inset: 0; width: ${px(width)}; height: ${px(height)};
      border-radius: ${px(12)}; overflow: hidden">
    <img src="data:image/png;base64,${png}" style="display: block; width: 100%; height: 100%">
    ${dots}
    <div style="position: absolute; inset: 0; border-radius: inherit; box-sizing: border-box;
      border: ${px(1)} solid ${theme === 'dark' ? 'rgb(255 255 255 / 0.2)' : 'rgb(20 20 40 / 0.2)'}"></div>
  </div>`;
}

/** Frames a capture and saves it as <file> (WebP, transparent corners) */
export async function saveWindow(browser, file, png, opts) {
  const page = await browser.newPage();
  await page.setViewport({
    width: Math.round(opts.width * opts.scale),
    height: Math.round(opts.height * opts.scale),
  });
  await page.setContent(
    `<!doctype html><style>html, body { margin: 0; background: transparent; }</style>
    ${windowHtml(Buffer.from(png).toString('base64'), opts)}`
  );
  await page.evaluate(() =>
    Promise.all([...document.images].map((i) => i.decode()))
  );
  await page.screenshot({
    path: file,
    type: 'webp',
    quality: 90,
    omitBackground: true,
  });
  await page.close();
}

/** The repository's social image (1280×640) as a page body: the icon, name,
 *  tagline and features over the 1.3 edition's dark ribbon art, beside the
 *  dark hero (docs/screenshots/hero-dark.webp, so run that scene first) */
export function socialPreviewBody() {
  const root = resolve(here, '..', '..');
  const data = (...path) =>
    readFileSync(resolve(root, ...path)).toString('base64');
  const font = (weight) => `@font-face { font-family: 'Source Sans 3';
    font-weight: ${weight}; src: url(data:font/woff2;base64,${data(
      'src',
      'reskin',
      'fonts',
      `source-sans-3-latin-${weight}-normal.woff2`
    )}) format('woff2'); }`;
  const chips = [
    'Scan',
    'Sign with Digital IDs',
    'Edit',
    'Convert',
    'Fill forms',
    'OCR',
  ]
    .map((c) => `<span class="chip"><i></i>${c}</span>`)
    .join('');
  return `<style>${font(400)}${font(600)}${font(700)}
      body { background: #0b0a12; font-family: 'Source Sans 3'; color: #fff; }
      .chip { display: inline-flex; align-items: center; gap: 7px; padding: 7px 14px;
        border-radius: 999px; font-weight: 600; font-size: 19px;
        background: rgb(255 255 255 / 0.09); border: 1px solid rgb(255 255 255 / 0.16); }
      .chip i { width: 8px; height: 8px; border-radius: 50%; background: #ff5a74; }
    </style>
    <div style="position: absolute; right: -200px; top: -180px; width: 1100px; height: 700px;
      opacity: 0.9; background: url(data:image/webp;base64,${data('src', 'acro', 'edition', 'about.webp')})
        center 78% / cover; filter: blur(28px) saturate(1.3);
      -webkit-mask-image: radial-gradient(closest-side at 60% 45%, #000 50%, transparent 100%)"></div>
    <div style="position: absolute; left: -200px; bottom: -260px; width: 700px; height: 600px;
      background: radial-gradient(closest-side, rgb(215 25 58 / 0.35), transparent)"></div>
    <div style="position: absolute; left: 640px; top: 110px; width: 800px; height: 500px;
      border-radius: 14px; box-shadow: 0 0 0 1px rgb(255 255 255 / 0.12), 0 30px 80px rgb(0 0 0 / 0.6);
      transform: perspective(1800px) rotateY(-16deg) rotateX(5deg); transform-origin: left center;
      background: url(data:image/webp;base64,${data('docs', 'screenshots', 'hero-dark.webp')})
        0 0 / 100% auto no-repeat"></div>
    <div style="position: absolute; left: 72px; top: 92px; width: 540px">
      <div style="display: flex; align-items: center; gap: 18px">
        <img src="data:image/png;base64,${data('desktop', 'build', 'icon.png')}"
          style="width: 76px; height: 76px; filter: drop-shadow(0 8px 24px rgb(215 25 58 / 0.5))">
        <div style="font-size: 84px; line-height: 1; font-weight: 700; letter-spacing: -1.5px">Paperwing</div>
      </div>
      <div style="font-size: 31px; line-height: 1.25; margin: 28px 0 26px; color: #e9e6f2">The
        <b>free, open-source</b> PDF app for your desktop.</div>
      <div style="display: flex; flex-wrap: wrap; gap: 10px; width: 480px">${chips}</div>
    </div>
    <div style="position: absolute; left: 72px; bottom: 50px; color: #a9a3bd; font-size: 21px;
      line-height: 1.5">Windows · macOS · Linux · Offline · No account<br>
      <span style="color: #fff; font-weight: 600">paperwingapp.com</span></div>`;
}
