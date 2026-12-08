/**
 * Builds the platform app icons from the artwork in build/icon.svg:
 *
 *   build/icon.ico       Windows. Tile icons there fill the whole canvas
 *                        (taskbar, Start, Explorer), so the tile is
 *                        full-bleed at every size, like other apps'; each
 *                        size is drawn on its own so the small ones stay
 *                        sharp.
 *   build/icon-mac.png   macOS (electron-builder makes the .icns). Apple's
 *                        grid: an 824 px tile on the 1024 px canvas, with
 *                        the standard soft shadow, as every Mac app has.
 *   build/icon-linux.png Linux (taskbars and docks): full-bleed, 512 px.
 *   build/icons-linux/   The same at each size the packages install (16 to
 *                        512 px, named 16x16.png and so on), each drawn on
 *                        its own so small panels and menus show it sharp.
 *   build/icon.png       The artwork as drawn (1024 px): the development
 *                        app's window icon and the README's logo.
 *
 * The tile is drawn again at each icon's own corner radius, and the mark (with
 * its shadow, from the <defs>) is clipped to it, so nothing shows outside.
 *
 *   node scripts/gen-icons.mjs        (CHROME_PATH if Chrome isn't found)
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const build = join(dirname(fileURLToPath(import.meta.url)), '..', 'build');
const svg = readFileSync(join(build, 'icon.svg'), 'utf8');
// (its comments left out, except the mark's markers, so words in them can't
// be mistaken for the parts below)
// (repeated until nothing changes, so a comment can't survive by being split)
let art = svg;
for (let prev = ''; prev !== art; ) {
  prev = art;
  art = art.replace(/<!--(?! \/?mark -->)[\s\S]*?-->/g, '');
}

// The tile in icon.svg, the mark drawn on it (between <!-- mark --> and
// <!-- /mark -->) and the gradients and shadow they use (<defs>; icon.svg's own
// clip is left out: each icon clips to its own tile)
const tile = art.match(
  /<rect x="(\d+)" y="(\d+)" width="(\d+)" height="(\d+)" rx="(\d+)"[^>]*fill="([^"]+)"/
);
if (!tile) throw new Error('icon.svg: tile <rect> not found');
const [, tx, , tw, , rx, fill] = tile.map((v, i) => (i && i < 6 ? +v : v));
const mark = art.match(/<!-- mark -->([\s\S]*?)<!-- \/mark -->/)?.[1];
if (!mark)
  throw new Error('icon.svg: <!-- mark --> … <!-- /mark --> not found');
const defs = (art.match(/<defs>([\s\S]*?)<\/defs>/)?.[1] ?? '').replace(
  /<clipPath[\s\S]*?<\/clipPath>/g,
  ''
);

/** The icon on a size×size canvas, the tile inset by `inset` px */
function iconSvg(size, { inset, radius = rx / tw, shadow = false }) {
  const t = size - 2 * inset;
  const k = t / tw;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <defs>${defs}
      <clipPath id="tile-clip"><rect x="${inset}" y="${inset}" width="${t}" height="${t}" rx="${t * radius}"/></clipPath>
      ${
        shadow
          ? `<filter id="s" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="${size * 0.012}" stdDeviation="${size * 0.014}" flood-color="#000" flood-opacity="0.28"/>
          </filter>`
          : ''
      }
    </defs>
    <rect x="${inset}" y="${inset}" width="${t}" height="${t}" rx="${t * radius}"
      fill="${fill}"${shadow ? ' filter="url(#s)"' : ''}/>
    <g clip-path="url(#tile-clip)">
      <g transform="translate(${inset} ${inset}) scale(${k}) translate(${-tx} ${-tx})">${mark}</g>
    </g>
  </svg>`;
}

const chrome = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
]
  .filter(Boolean)
  .find((p) => existsSync(p));
if (!chrome) throw new Error('Chrome not found: set CHROME_PATH');
const browser = await puppeteer.launch({ executablePath: chrome });
const page = await browser.newPage();

async function png(markup, size) {
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
  await page.setContent(
    `<style>html,body{margin:0;background:transparent}</style>${markup}`
  );
  return Buffer.from(await page.screenshot({ omitBackground: true }));
}

// Windows: one PNG per size, packed into an .ico
const WIN_SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];
const images = [];
for (const size of WIN_SIZES) {
  // Edge to edge: any margin makes it look smaller than its neighbours
  images.push({
    size,
    data: await png(iconSvg(size, { inset: 0, radius: 0.2 }), size),
  });
}
const header = Buffer.alloc(6 + 16 * images.length);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2); // icon
header.writeUInt16LE(images.length, 4);
let offset = header.length;
images.forEach(({ size, data }, i) => {
  const e = 6 + 16 * i;
  header.writeUInt8(size >= 256 ? 0 : size, e);
  header.writeUInt8(size >= 256 ? 0 : size, e + 1);
  header.writeUInt16LE(1, e + 4); // colour planes
  header.writeUInt16LE(32, e + 6); // bits per pixel
  header.writeUInt32LE(data.length, e + 8);
  header.writeUInt32LE(offset, e + 12);
  offset += data.length;
});
writeFileSync(
  join(build, 'icon.ico'),
  Buffer.concat([header, ...images.map((i) => i.data)])
);

// macOS: Apple's icon grid
writeFileSync(
  join(build, 'icon-mac.png'),
  await png(iconSvg(1024, { inset: 100, radius: 0.225, shadow: true }), 1024)
);

// Linux: full-bleed too. The window's icon, and one per size for the
// desktop's menus and panels (electron-builder installs them in hicolor)
const linuxIcon = (size) => png(iconSvg(size, { inset: 0, radius: 0.2 }), size);
writeFileSync(join(build, 'icon-linux.png'), await linuxIcon(512));
const LINUX_SIZES = [16, 24, 32, 48, 64, 128, 256, 512];
mkdirSync(join(build, 'icons-linux'), { recursive: true });
for (const size of LINUX_SIZES)
  writeFileSync(
    join(build, 'icons-linux', `${size}x${size}.png`),
    await linuxIcon(size)
  );

// The artwork as drawn
writeFileSync(
  join(build, 'icon.png'),
  await png(svg.replace('<svg ', '<svg width="1024" height="1024" '), 1024)
);

await browser.close();
console.log(
  'icon.ico (' +
    WIN_SIZES.join(', ') +
    ' px), icon-mac.png, icon-linux.png, icons-linux/ (' +
    LINUX_SIZES.join(', ') +
    ' px), icon.png'
);
