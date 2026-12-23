/**
 * Read aloud (#60), with the computer's real voices (turned down):
 *  - Main menu and shortcuts (⇧+Ctrl+V and ⇧+Ctrl+B) start it; the
 *    control bar shows the voices on this computer, the speed and colour
 *  - the word being read is highlighted where it is on the page (checked
 *    against PDFium's character boxes, and by the pixels under it: dark
 *    text under the highlight colour, also on a rotated page)
 *  - the highlight colour, speed and voice can be changed while reading,
 *    and are remembered
 *  - pause keeps the word, going on starts from it; stop clears everything
 *  - "this page" stops at the end of the page; "to the end" goes on,
 *    passing over a page without text
 *  - a page without text (scanned) offers to recognize its text; another
 *    document then opened (its text recognized) is read, page for page
 *  - a character the viewer leaves out of a page's text (a soft hyphen or
 *    zero-width space, as Word writes them): the words after it are still
 *    highlighted where they are (checked against the font's own widths)
 *  - the bar stays in read mode; another tab stops the reading
 *  - clicking a word reads on from it; selected text can be read on its
 *    own (the selection's own menu, ⇧⌃V) or from its start on (⇧⌃B)
 *  - volume, and a custom colour from the app's own colour picker
 *  - Read previous / next paragraph (|< and >|), also paused
 *  - the window is the size of a Mac build machine's (1024×677), where a
 *    turned page is wider than the window: the reading follows across
 * Shortcuts use ⌘ on macOS, Ctrl elsewhere.
 *   node bench/check-read-aloud.mjs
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
  rgb,
  PDFName,
} = require('../../node_modules/pdf-lib');
const { PNG } = require('../../node_modules/pngjs');

const mac = process.platform === 'darwin';
let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};

// 1: two lines; 2: rotated; 3: a picture, no text; 4: text
const dir = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-ra-'));
const file = join(dir, 'read.pdf');
const FIRST = 'Paperwing reads this sentence aloud.';
{
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const p1 = doc.addPage([612, 792]);
  p1.drawText(FIRST, { x: 72, y: 700, size: 24, font });
  p1.drawText('A second line, with more words.', {
    x: 72,
    y: 660,
    size: 18,
    font,
  });
  // (enough to still be reading while the voice and speed change)
  [
    'More sentences follow, so the page takes a while to read.',
    'Each one is spoken in turn, a sentence at a time.',
    'The voice and the speed can change while it reads.',
    'A highlight marks each word as the voice gets to it.',
    'And this is the last sentence on the first page.',
  ].forEach((line, i) =>
    p1.drawText(line, { x: 72, y: 620 - i * 24, size: 14, font })
  );
  const p2 = doc.addPage([612, 792]);
  p2.drawText('Turned pages are read too.', { x: 72, y: 700, size: 24, font });
  p2.drawText('Their words are highlighted where they are.', {
    x: 72,
    y: 660,
    size: 18,
    font,
  });
  p2.setRotation(degrees(90));
  const p3 = doc.addPage([612, 792]);
  p3.drawRectangle({
    x: 72,
    y: 400,
    width: 400,
    height: 300,
    color: rgb(0.4, 0.5, 0.7),
  });
  const p4 = doc.addPage([612, 792]);
  p4.drawText('The last page.', { x: 72, y: 700, size: 24, font });
  writeFileSync(file, await doc.save());
}
// 3: text, with a character the viewer leaves out of its text (the font
// says the hyphen in "Hyphen-ated" is U+FEFF, as Word's PDFs can say of
// soft hyphens and zero-width spaces)
const recognized = join(dir, 'recognized.pdf');
const SOFT = 'Hyphen­ated words stay lined up with their highlight.';
const SOFT_AT = { x: 72, size: 20 };
let softFont;
{
  const doc = await PDFDocument.create();
  softFont = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage([612, 792]);
  doc.addPage([612, 792]);
  doc.addPage([612, 792]).drawText(SOFT, {
    x: SOFT_AT.x,
    y: 700,
    size: SOFT_AT.size,
    font: softFont,
  });
  await softFont.embed();
  const cmap = `/CIDInit /ProcSet findresource begin 12 dict begin begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /Adobe-Identity-UCS def /CMapType 2 def
1 begincodespacerange <00> <FF> endcodespacerange
1 beginbfchar <AD> <FEFF> endbfchar
endcmap CMapName currentdict /CMap defineresource pop end end`;
  doc.context
    .lookup(softFont.ref)
    .set(
      PDFName.of('ToUnicode'),
      doc.context.register(doc.context.stream(cmap))
    );
  writeFileSync(recognized, await doc.save());
}

// A small window, as on macOS build machines (where a turned page is wider
// than the window): the size the app remembers from last time
const profile = mkdtempSync(
  join(process.env.BENCH_TMP || tmpdir(), 'pw-ra-p-')
);
writeFileSync(
  join(profile, 'window-state.json'),
  JSON.stringify({
    bounds: { x: 40, y: 40, width: 1024, height: 700 },
    maximized: false,
  })
);
const app = await launch({ args: [file], profile });
const { page } = app;
await sleep(4000);
console.log(
  'window:',
  JSON.stringify(await page.evaluate(() => [innerWidth, innerHeight]))
);
const cdp = await page.target().createCDPSession();
const MOD = mac ? 4 : 2;
const SHIFT = 8;
const press = async (key, code, modifiers = 0) => {
  for (const type of ['rawKeyDown', 'keyUp'])
    await cdp.send('Input.dispatchKeyEvent', { type, key, code, modifiers });
};
const shortcut = (letter) =>
  press(letter.toUpperCase(), `Key${letter.toUpperCase()}`, MOD | SHIFT);
const until = async (fn, ms = 10000) => {
  const end = Date.now() + ms;
  let v;
  while (Date.now() < end) {
    v = await fn();
    if (v) return v;
    await sleep(100);
  }
  return v;
};
const state = () =>
  page.evaluate(() => {
    const ra = window.__acro.readAloud;
    const root = window.__acro.viewer.shadow();
    const words = [...(root?.querySelectorAll('.pw-ra-word') ?? [])];
    const r = words[0]?.getBoundingClientRect();
    const bar = document.querySelector('.ra-bar');
    return {
      active: ra.active,
      paused: ra.paused,
      speaking: speechSynthesis.speaking,
      status: document.querySelector('.ra-status')?.textContent ?? null,
      bar: !!bar,
      word: r
        ? {
            x: r.x,
            y: r.y,
            w: r.width,
            h: r.height,
            color: getComputedStyle(words[0]).backgroundColor,
          }
        : null,
      at: ra.session?.pos ?? null,
      page: ra.session ? ra.session.page + 1 : null,
    };
  });
// Quiet, and quick
await page.evaluate(() => {
  window.__acro.readAloud.volume = 0;
});
const voices = await page.evaluate(
  () =>
    new Promise((resolve) => {
      const list = () =>
        speechSynthesis.getVoices().filter((v) => v.localService).length;
      if (list()) return resolve(list());
      speechSynthesis.onvoiceschanged = () => resolve(list());
      setTimeout(() => resolve(list()), 4000);
    })
);
console.log(`voices on this computer: ${voices}`);

// The main menu offers it
await page.click('#menu-btn');
await sleep(300);
const menu = await page.evaluate(() =>
  [...document.querySelectorAll('.menu .menu-item')].map((b) =>
    b.textContent.trim()
  )
);
check(
  menu.some((t) => t.startsWith('Read this page aloud')) &&
    menu.some((t) => t.startsWith('Read aloud to the end')),
  'Main menu: Read this page aloud, Read aloud to the end',
  JSON.stringify(menu.filter((t) => /read/i.test(t)))
);
await press('Escape', 'Escape');
await sleep(200);

if (!voices) {
  // No voices (some servers): it says so, and nothing starts. A fresh
  // profile's "Welcome to Paperwing" toast goes first: it would hold the
  // toast's place
  await page.evaluate(() =>
    [...document.querySelectorAll('.toast')]
      .filter((x) => /Welcome to Paperwing/.test(x.textContent))
      .forEach((x) => x.remove())
  );
  await shortcut('v');
  // It waits up to 3 s for the system to list its voices first
  let toast = '';
  for (let i = 0; i < 30 && !/No voices are installed/.test(toast); i++) {
    await sleep(200);
    toast = await page.evaluate(
      () => document.querySelector('#toasts')?.textContent ?? ''
    );
  }
  check(
    /No voices are installed/.test(toast) && !(await state()).active,
    'no voices: says so, nothing starts',
    toast
  );
  console.log('skip the rest: no voices on this computer');
  await app.close();
  rmSync(dir, { recursive: true, force: true });
  rmSync(profile, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
  console.log(
    failures ? `\n${failures} check(s) failed` : '\nall checks passed'
  );
  process.exit(failures ? 1 : 0);
}

// Can this computer speak at all? (A server without a sound device may
// list voices that never start.) If not, the app must say so.
const speaks = await page.evaluate(
  () =>
    new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance('Testing.');
      u.volume = 0;
      const timer = setTimeout(
        () => resolve(started ? 'ok' : 'never started'),
        12000
      );
      // (let it finish: cancelled the moment it started, CI's Mac VMs'
      // speech service at times stopped answering after it)
      let started = false;
      u.onstart = () => {
        started = true;
      };
      u.onend = () => {
        clearTimeout(timer);
        resolve(started ? 'ok' : 'never started');
      };
      u.onerror = (e) => {
        clearTimeout(timer);
        resolve(`error: ${e.error}`);
      };
      speechSynthesis.speak(u);
    })
);
console.log(`a voice speaks here: ${speaks}`);
if (speaks !== 'ok') {
  await shortcut('v');
  const said = await until(async () => {
    const t = await page.evaluate(
      () => document.querySelector('#toasts')?.textContent ?? ''
    );
    return /voice didn.t start|voice stopped reading/.test(t) && t;
  }, 20000);
  check(
    !!said && !(await state()).active,
    'a voice that can’t speak here: the app says so and stops',
    String(said)
  );
  console.log('skip the rest: voices on this computer can’t speak');
  await app.close();
  rmSync(dir, { recursive: true, force: true });
  rmSync(profile, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
  console.log(
    failures ? `\n${failures} check(s) failed` : '\nall checks passed'
  );
  process.exit(failures ? 1 : 0);
}

// Where PDFium says a word is, on the screen
const expected = (pageIndex, from, to) =>
  page.evaluate(
    async (pageIndex, from, to) => {
      const v = window.__acro.viewer;
      const t = await v.pageText(v.current, pageIndex);
      const size = v.pageSizes(v.current)[pageIndex];
      const boxes = t.boxes.slice(from, to).filter((b) => b.w > 0);
      const x0 = Math.min(...boxes.map((b) => b.x));
      const y0 = Math.min(...boxes.map((b) => b.y));
      const x1 = Math.max(...boxes.map((b) => b.x + b.w));
      const y1 = Math.max(...boxes.map((b) => b.y + b.h));
      // The highlight's page box (the one holding it)
      const layer = v.shadow().querySelector('.pw-ra-layer');
      const r = layer.parentElement.getBoundingClientRect();
      const k = r.width / size.width;
      return {
        x: r.x + x0 * k,
        y: r.y + y0 * k,
        w: (x1 - x0) * k,
        h: (y1 - y0) * k,
      };
    },
    pageIndex,
    from,
    to
  );
const near = (a, b, d = 4) =>
  Math.abs(a.x - b.x) <= d &&
  Math.abs(a.y - b.y) <= d &&
  Math.abs(a.x + a.w - (b.x + b.w)) <= d &&
  Math.abs(a.y + a.h - (b.y + b.h)) <= d;
/** Pixels under the highlight: some dark (the text), most tinted (paused
 *  meanwhile, so the highlight stays on one word) */
// ok: what the pixels should show. Until they do, they are looked at again
// for a few seconds, still paused (a slow computer may not have drawn the
// page there yet: CI's Mac virtual machines)
const underHighlight = async (ok) => {
  await page.evaluate(() => window.__acro.readAloud.pause());
  // Until the highlight stays put (the page may still be moving there)
  let w = null;
  for (let i = 0; i < 30; i++) {
    await sleep(200);
    const now = (await state()).word;
    if (now && w && JSON.stringify(now) === JSON.stringify(w)) break;
    w = now;
  }
  // (in the document's scroll area: not under the panels or scroll bars)
  const inView = await page.evaluate((w) => {
    const area = window.__acro.viewer.shadow().querySelector('.bg-bg-app');
    const a = area.getBoundingClientRect();
    const left = a.left + area.clientLeft;
    const top = a.top + area.clientTop;
    return (
      !!w &&
      w.x >= left &&
      w.x + w.w <= left + area.clientWidth &&
      w.y >= top &&
      w.y + w.h <= top + area.clientHeight
    );
  }, w);
  if (!inView) console.log(`  (highlight not on screen: ${JSON.stringify(w)})`);
  let result = w && inView ? await pixelsAt(w) : null;
  for (let i = 0; result && ok && !ok(result) && i < 15; i++) {
    await sleep(300);
    result = await pixelsAt(w);
  }
  await page.evaluate(() => window.__acro.readAloud.resume());
  return result;
};
// (the whole window, then the highlight's part of it: on CI's Mac VMs a
// screenshot of just that part came back blank where a turned page is
// wider than the window, while the whole window showed it right)
const pixelsAt = async (w) => {
  const png = PNG.sync.read(await page.screenshot({ type: 'png' }));
  const k = png.width / (await page.evaluate(() => innerWidth));
  const x0 = Math.max(0, Math.round(w.x * k));
  const y0 = Math.max(0, Math.round(w.y * k));
  const x1 = Math.min(png.width, Math.round((w.x + w.w) * k));
  const y1 = Math.min(png.height, Math.round((w.y + w.h) * k));
  let dark = 0;
  let tinted = 0;
  let n = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const i = (y * png.width + x) * 4;
      const [r, g, b] = png.data.subarray(i, i + 3);
      n++;
      if (r + g + b < 200) dark++;
      else if (Math.max(r, g, b) - Math.min(r, g, b) > 60) tinted++;
    }
  return { dark: dark / (n || 1), tinted: tinted / (n || 1) };
};

// Read this page (⇧⌃V). CI's Mac virtual machines' speech service at times
// doesn't answer for a while (no events at all, from any voice; the app
// tries again, then says the voice didn't start): then stopped and asked
// again, as someone would, up to three times. A voice that never starts
// still fails
// What the app asks of the voice and what it answers, shown after the
// checks that depend on it (CI's speech services are at times unwell)
await page.evaluate(() => {
  const log = (window.__raVoiceLog = []);
  const t0 = performance.now();
  const at = () => Math.round(performance.now() - t0);
  const speak = speechSynthesis.speak.bind(speechSynthesis);
  const cancel = speechSynthesis.cancel.bind(speechSynthesis);
  speechSynthesis.cancel = () => {
    log.push(`${at()} cancel`);
    cancel();
  };
  speechSynthesis.speak = (u) => {
    log.push(`${at()} speak "${u.text.slice(0, 20)}"`);
    for (const ev of ['start', 'end', 'error', 'boundary'])
      u.addEventListener(ev, (e) =>
        log.push(`${at()} ${ev}${e.error ? `:${e.error}` : ''}`)
      );
    speak(u);
  };
});
await sleep(1500);
// (the page may still be zooming to fit after opening on a slow computer:
// wait until page 1 stays put, so the highlight is measured where it ends)
{
  let last = '';
  for (let i = 0; i < 30; i++) {
    const now = await page.evaluate(() => {
      const v = window.__acro.viewer;
      const r = window.__acro.pageBox(v.current, 0)?.getBoundingClientRect();
      return r ? [r.x, r.y, r.width, r.height].map(Math.round).join(',') : '';
    });
    if (now && now === last) break;
    last = now;
    await sleep(300);
  }
}
let started = null;
for (let attempt = 1; attempt <= 3 && !started; attempt++) {
  if (attempt > 1) {
    console.log(
      `note the voice didn't start (try ${attempt - 1}): stopped, asked again`
    );
    console.log(
      '   voice:',
      (await page.evaluate(() => window.__raVoiceLog.splice(0))).join(' | ')
    );
    await shortcut('e');
    await sleep(5000);
  }
  await shortcut('v');
  started = await until(async () => {
    const s = await state();
    return s.active && s.word && s;
  });
}
check(
  !!started?.bar && /Reading page 1 of 4/.test(started.status ?? ''),
  '⇧+Ctrl+V reads this page: the control bar shows',
  JSON.stringify(started ?? (await state()))
);
if (!started)
  // (what the voice chosen does here: which events it sends, if any)
  console.log(
    'voice events:',
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          const sel = document.querySelector('.ra-voice');
          const voice = speechSynthesis
            .getVoices()
            .find((x) => x.voiceURI === sel?.value);
          const seen = [];
          const u = new SpeechSynthesisUtterance('One two three four five.');
          if (voice) u.voice = voice;
          u.volume = 0;
          for (const ev of ['start', 'boundary', 'end', 'error'])
            u.addEventListener(ev, (e) =>
              seen.push(
                `${ev}${e.name ? `:${e.name}` : ''}${e.error ? `:${e.error}` : ''}`
              )
            );
          speechSynthesis.cancel();
          speechSynthesis.speak(u);
          setTimeout(
            () => resolve({ voice: voice?.name, lang: voice?.lang, seen }),
            8000
          );
        })
    )
  );
const bar = await page.evaluate(() => ({
  voices: document.querySelectorAll('.ra-voice option').length,
  speeds: [...document.querySelectorAll('.ra-speed option')].map(
    (o) => o.textContent
  ),
  buttons: [...document.querySelectorAll('.ra-bar button')].map(
    (b) => b.getAttribute('aria-label') ?? ''
  ),
}));
// (Linux: one voice per language, espeak-ng's variants left out)
const expectedVoices =
  process.platform === 'linux'
    ? await page.evaluate(
        () =>
          new Set(
            speechSynthesis
              .getVoices()
              .filter((v) => v.localService)
              .map((v) => `${v.lang}|${v.name.split('+')[0].trim()}`)
          ).size
      )
    : voices;
check(
  (process.platform === 'linux'
    ? bar.voices > 0 && bar.voices <= expectedVoices
    : bar.voices === expectedVoices) &&
    bar.speeds.includes('1×') &&
    bar.buttons.includes('Pause reading') &&
    bar.buttons.includes('Stop reading') &&
    bar.buttons.includes('Highlight colour'),
  process.platform === 'linux'
    ? 'the bar: one voice per language, speeds, pause, stop, colour'
    : 'the bar: every voice on this computer, speeds, pause, stop, colour',
  JSON.stringify(bar)
);
// (the highlight and PDFium's box measured together, while it's still on
// the first word: the page can't have moved in between)
let firstWord = await expected(0, 0, 'Paperwing'.length);
let firstSeen = started.word;
if (!near(firstSeen, firstWord)) {
  const s = await state();
  if (s.at === 0 && s.word) {
    firstSeen = s.word;
    firstWord = await expected(0, 0, 'Paperwing'.length);
  }
}
check(
  near(firstSeen, firstWord),
  'the first word is highlighted where it is on the page',
  `${JSON.stringify(firstSeen)} vs ${JSON.stringify(firstWord)}`
);
const pixels = await underHighlight();
check(
  pixels && pixels.dark > 0.08 && pixels.tinted > 0.3,
  'under the highlight: the word, in the highlight colour',
  JSON.stringify(pixels)
);

// The highlight moves on, word by word
const seen = new Set();
await until(async () => {
  const s = await state();
  if (s.at != null) seen.add(s.at);
  return seen.size >= 4;
}, 15000);
// (word by word: steps of a word, not only from sentence to sentence; on
// Linux, whose voices report no words, the app's word clock moves it)
const steps = [...seen]
  .sort((x, y) => x - y)
  .map((at, i, all) => (i ? at - all[i - 1] : 0))
  .slice(1);
check(
  seen.size >= 4 && steps.filter((d) => d > 0 && d < 15).length >= 2,
  'the highlight moves from word to word',
  [...seen].join(',')
);

// Colour: Green, from the bar's menu
await page.click('.ra-color');
await sleep(300);
await page.evaluate(() =>
  [...document.querySelectorAll('.menu .menu-item')]
    .find((b) => b.textContent.trim() === 'Green')
    ?.click()
);
await sleep(400);
const green = await until(async () => {
  const s = await state();
  return s.word?.color === 'rgb(74, 222, 128)' && s;
}, 4000);
check(
  !!green,
  'highlight colour: Green from the bar',
  JSON.stringify((await state()).word?.color)
);

// Pause (⇧⌃C): the voice stops, the word stays
await shortcut('c');
await sleep(500);
const paused = await state();
check(
  paused.paused &&
    !paused.speaking &&
    !!paused.word &&
    /Paused/.test(paused.status ?? ''),
  '⇧+Ctrl+C pauses: the voice stops, the word stays highlighted',
  JSON.stringify(paused)
);
await sleep(800);
check(
  (await state()).at === paused.at,
  'paused: the reading stays on that word'
);
// Going on: from that word
await shortcut('c');
const resumed = await until(async () => {
  const s = await state();
  return s.speaking && !s.paused && s;
}, 5000);
check(
  !!resumed && resumed.at === paused.at,
  'going on starts again from that word',
  `${paused.at} → ${resumed?.at}`
);

// Speed 2×, remembered; reading carries on
await page.select('.ra-speed', '2');
await sleep(300);
const moving = await until(async () => {
  const s = await state();
  return s.speaking && s.at !== resumed?.at && s;
}, 6000);
const prefs = () =>
  page.evaluate(
    () => JSON.parse(localStorage.getItem('paperwing:prefs') || '{}').readAloud
  );
check(
  !!moving && (await prefs())?.rate === 2,
  'speed 2×: remembered, and the reading goes on',
  JSON.stringify(await prefs())
);
// Another voice (if there is one)
if (voices > 1) {
  const other = await page.evaluate(() => {
    const s = document.querySelector('.ra-voice');
    return [...s.options].find((o) => o.value !== s.value)?.value;
  });
  await page.select('.ra-voice', other);
  await sleep(1500);
  const s = await state();
  check(
    (await prefs())?.voice === other && s.active,
    'another voice: remembered, and the reading goes on',
    other
  );
}

// Volume, from the bar: remembered, the reading goes on
await page.click('.ra-volume');
await sleep(300);
await page.evaluate(() => {
  const s = document.querySelector('.ra-volume-slider');
  s.value = '40';
  s.dispatchEvent(new Event('input', { bubbles: true }));
  s.dispatchEvent(new Event('change', { bubbles: true }));
});
await sleep(1200);
const vol = await page.evaluate(() => ({
  label: document.querySelector('.ra-volume')?.getAttribute('aria-label'),
  shown: document.querySelector('.ra-volume-pct')?.textContent,
}));
check(
  (await prefs())?.volume === 0.4 &&
    vol.label === 'Volume 40%' &&
    vol.shown === '40%' &&
    (await state()).active,
  'volume 40%: remembered, shown on the bar, the reading goes on',
  JSON.stringify(vol)
);
await press('Escape', 'Escape');
await sleep(200);
// Paused from here on: the colour checks don't need the voice, and a fast
// one (espeak-ng at 2×) reaches the end of the page, closing the bar
await page.evaluate(() => window.__acro.readAloud.pause());
await sleep(300);

// A custom colour, from the app's colour picker
const colourMenu = async (name) => {
  await page.click('.ra-color');
  await sleep(300);
  await page.evaluate(
    (name) =>
      [...document.querySelectorAll('.menu .menu-item')]
        .find((b) => b.textContent.trim() === name)
        ?.click(),
    name
  );
  await sleep(400);
};
await colourMenu('Custom colour…');
const picker = await page.evaluate(() => {
  const pop = document.querySelector('.popover .cp')?.closest('.popover');
  const sv = document.querySelector('.cp-sv');
  return pop
    ? {
        radius: getComputedStyle(pop).borderRadius,
        svRadius: getComputedStyle(sv).borderRadius,
        sliders: [...pop.querySelectorAll('[role="slider"]')].map((e) =>
          e.getAttribute('aria-label')
        ),
        hex: pop.querySelector('.cp-hex')?.value,
        native: !!document.querySelector('input[type="color"]'),
      }
    : null;
});
check(
  !!picker &&
    parseFloat(picker.radius) >= 6 &&
    parseFloat(picker.svRadius) >= 4 &&
    picker.sliders.length === 2 &&
    picker.hex === '#4ade80' &&
    !picker.native,
  'Custom colour…: the app’s own picker (rounded), not the system’s',
  JSON.stringify(picker)
);
await page.click('.cp-hex');
await sleep(100);
await page.keyboard.type('#e11d48');
await sleep(500);
const typed = await until(async () => {
  const s = await state();
  return s.word?.color === 'rgb(225, 29, 72)' && s;
}, 4000);
check(
  !!typed && (await prefs())?.color === '#e11d48',
  'a hex code typed in the picker: the highlight takes it, remembered',
  JSON.stringify((await state()).word?.color)
);
// A click in the square picks that colour
const sv = await page.evaluate(() => {
  const r = document.querySelector('.cp-sv').getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
});
await page.mouse.click(sv.x + sv.w * 0.9, sv.y + sv.h * 0.1);
await sleep(500);
const clicked = await prefs();
check(
  clicked?.color !== '#e11d48' && /^#[0-9a-f]{6}$/.test(clicked?.color ?? ''),
  'a click in the picker’s square picks that colour',
  JSON.stringify(clicked?.color)
);
await press('Escape', 'Escape');
await sleep(200);
// (back to Green: checked as remembered at the end)
await colourMenu('Green');

// Read previous / next paragraph (|< and >|)
const paras = await page.evaluate(
  async () =>
    (
      await window.__acro.readAloud.texts.get(
        `${window.__acro.viewer.current}:0`
      )
    )?.paragraphs ?? null
);
check(
  paras?.length === 3,
  'page 1’s paragraphs: the first line, the second, and the rest',
  JSON.stringify(paras)
);
const navButtons = await page.evaluate(() =>
  [...document.querySelectorAll('.ra-prev, .ra-next')].map((b) =>
    b.getAttribute('aria-label')
  )
);
check(
  navButtons.join() === 'Read previous paragraph,Read next paragraph',
  'the bar: Read previous paragraph, Read next paragraph',
  JSON.stringify(navButtons)
);
// Paused: the buttons move where it will go on from, and it stays paused.
// Back to the start: previous restarts the paragraph being read (if past
// its first sentence), then goes to the one before, and the one before that
// (paused for the colours wherever the voice was: it reads on into the
// third paragraph first, which a quick voice may not have reached)
if (!((await state()).at > paras[2])) {
  await page.evaluate(() => window.__acro.readAloud.resume());
  await until(async () => (await state()).at > paras[2], 30000);
}
await page.evaluate(() => window.__acro.readAloud.pause());
await sleep(300);
const fromAt = (await state()).at;
// (in its first sentence, previous goes straight to the one before)
const firstSentenceEnd =
  paras[2] + 'More sentences follow, so the page takes a while to read.'.length;
const backs = [];
for (let i = 0; i < 3; i++) {
  await page.click('.ra-prev');
  await sleep(300);
  backs.push((await state()).at);
}
const stillPaused = await state();
check(
  fromAt > paras[2] &&
    backs.join() ===
      (fromAt >= firstSentenceEnd
        ? [paras[2], paras[1], 0]
        : [paras[1], 0, 0]
      ).join() &&
    stillPaused.paused &&
    !stillPaused.speaking,
  'paused, Read previous paragraph: this one’s start, then the ones before, still paused',
  JSON.stringify({ from: fromAt, backs })
);
await page.click('.ra-next');
await sleep(300);
const one = (await state()).at;
await page.click('.ra-next');
await sleep(300);
const two = await state();
check(
  one === paras[1] && two.at === paras[2] && two.paused,
  'paused, Read next paragraph: the next one, and the next, still paused',
  JSON.stringify([one, two.at])
);
// Reading, past the paragraph's first sentence: previous starts it again
await page.evaluate(() => window.__acro.readAloud.resume());
const secondSentence =
  paras[2] + 'More sentences follow, so the page takes a while to read.'.length;
const intoIt = await until(async () => {
  const s = await state();
  return s.at > secondSentence && s;
}, 15000);
// (watched from inside the page: polling from here can miss the moment
// it's back at the start, on a slow machine with a fast voice)
await page.evaluate(() => {
  const ra = window.__acro.readAloud;
  const w = (window.__raWatch = { clicked: 0, seen: [] });
  document
    .querySelector('.ra-prev')
    .addEventListener('click', () => w.clicked++, { once: true });
  w.timer = setInterval(() => {
    const at = ra.session?.pos ?? null;
    if (at !== w.seen.at(-1)?.at)
      w.seen.push({ at, speaking: speechSynthesis.speaking });
  }, 10);
});
// (what the voice does from here, shown after the check)
await page.evaluate(() => window.__raVoiceLog.splice(0));
await page.click('.ra-prev');
// (a while: CI's speech services can be slow to start again)
await until(async () => {
  const s = await state();
  return s.speaking && s.at > paras[2] && s.at <= secondSentence;
}, 15000);
const watched = await page.evaluate(() => {
  const w = window.__raWatch;
  clearInterval(w.timer);
  // (where it is now, too: what was waited for above may have come since
  // the watch last looked, and the watch would miss it)
  const at = window.__acro.readAloud.session?.pos ?? null;
  if (at !== w.seen.at(-1)?.at)
    w.seen.push({ at, speaking: speechSynthesis.speaking });
  return {
    clicked: w.clicked,
    seen: w.seen.map((x) => x.at),
    // (why it stalls, when it does: speaking, paused, status)
    speaking: w.seen.map((x) => x.speaking),
    now: {
      speaking: speechSynthesis.speaking,
      pending: speechSynthesis.pending,
      paused: speechSynthesis.paused,
      status: document.querySelector('.ra-status')?.textContent ?? null,
    },
  };
});
// (the first step back lands on the paragraph's start, then reads on:
// word by word, or on Linux, whose voices report no words, to the next
// sentence)
const back = watched.seen.findIndex(
  (at, i) => i > 0 && at < watched.seen[i - 1]
);
check(
  !!intoIt &&
    watched.clicked === 1 &&
    watched.seen[back] === paras[2] &&
    watched.seen
      .slice(back + 1)
      .some((at) => at > paras[2] && at <= secondSentence),
  'reading, Read previous paragraph mid-paragraph: that paragraph again',
  JSON.stringify({ was: intoIt?.at, ...watched })
);
console.log(
  '   voice:',
  (await page.evaluate(() => window.__raVoiceLog.splice(0))).join(' | ')
);
// Next from the last paragraph of the page being read: reading ends
await page.click('.ra-next');
const ended = await until(async () => !(await state()).active, 4000);
check(!!ended, 'Read next paragraph from the last one: reading ends');
// (reading again, for what follows)
await shortcut('v');
await until(async () => (await state()).word, 6000);

// A piece the voice drops (as macOS sometimes does just after a cancel,
// with no event at all): spoken again, and the reading goes on
await page.evaluate(() => {
  const real = speechSynthesis.speak.bind(speechSynthesis);
  window.__raDropped = 0;
  speechSynthesis.speak = (u) => {
    if (window.__raDropped++ === 0) return;
    delete speechSynthesis.speak;
    real(u);
  };
});
await page.click('.ra-next');
const retried = await until(async () => {
  const s = await state();
  // (at the paragraph's start or in it: Linux reports no words)
  return s.speaking && s.at >= paras[1] && s.at < paras[2] && s;
}, 9000);
const dropped = await page.evaluate(() => {
  delete speechSynthesis.speak;
  return window.__raDropped;
});
check(
  !!retried && dropped === 2,
  'a piece the voice drops is spoken again: the reading goes on',
  JSON.stringify({ at: (await state()).at, dropped })
);

// Clicking a word reads on from it
const pageOne = await page.evaluate(async () => {
  const v = window.__acro.viewer;
  return (await v.pageText(v.current, 0)).text;
});
const lastWord = pageOne.lastIndexOf('first page');
// (paused, so the highlight's layer stays put to measure against)
await page.evaluate(() => window.__acro.readAloud.pause());
await sleep(300);
const clickAt = await expected(0, lastWord, lastWord + 'first'.length);
await page.evaluate((y) => {
  // (in view first)
  const area = window.__acro.viewer.shadow().querySelector('.bg-bg-app');
  const a = area.getBoundingClientRect();
  area.scrollTop += y - (a.top + a.height / 2);
}, clickAt.y);
await sleep(500);
const wordAt = await expected(0, lastWord, lastWord + 'first'.length);
await page.mouse.click(wordAt.x + wordAt.w / 2, wordAt.y + wordAt.h / 2);
const jumped = await until(async () => {
  const s = await state();
  return s.at === lastWord && !s.paused && s;
}, 6000);
check(
  !!jumped,
  'a click on a word (paused): reads on from that word',
  JSON.stringify({ want: lastWord, at: (await state()).at })
);

// Stop (⇧⌃E): everything goes
await shortcut('e');
await sleep(400);
const stopped = await state();
check(
  !stopped.active && !stopped.bar && !stopped.word && !stopped.speaking,
  '⇧+Ctrl+E stops: no voice, no bar, no highlight',
  JSON.stringify(stopped)
);

// "This page" stops at its end (not page 2)
let pages = new Set();
await shortcut('v');
await until(async () => {
  const s = await state();
  if (s.page) pages.add(s.page);
  return s.active;
}, 5000);
const endedPage = await until(async () => {
  const s = await state();
  if (s.page) pages.add(s.page);
  return !s.active;
}, 30000);
check(
  !!endedPage && [...pages].join() === '1' && !(await state()).bar,
  'read this page: it stops at the end of the page',
  `pages read: ${[...pages].join(',')}`
);

// To the end, from the rotated page 2: page 3 has no text, page 4 is read
await page.evaluate(() =>
  window.__acro.viewer.goToPage(window.__acro.viewer.current, 2)
);
await sleep(1200);
pages = new Set();
await shortcut('b');
const onRotated = await until(async () => {
  const s = await state();
  return s.page === 2 && s.word && s;
}, 8000);
const wordShown = (p) => p.dark > 0.08 && p.tinted > 0.3;
const rotatedPixels = await underHighlight(wordShown);
const rotatedOk = !!onRotated && !!rotatedPixels && wordShown(rotatedPixels);
check(
  rotatedOk,
  'a turned page: the highlight is on its words',
  JSON.stringify(rotatedPixels)
);
// What was on the screen, for a failure on another system (PW_SCREENS: CI
// keeps the folder)
if (!rotatedOk && process.env.PW_SCREENS) {
  mkdirSync(process.env.PW_SCREENS, { recursive: true });
  await page.evaluate(() => window.__acro.readAloud.pause());
  await sleep(400);
  await page.screenshot({
    path: join(process.env.PW_SCREENS, 'turned-page.png'),
  });
  console.log(
    '  ',
    JSON.stringify(
      await page.evaluate(() => {
        const root = window.__acro.viewer.shadow();
        const layer = root.querySelector('.pw-ra-layer');
        const word = root.querySelector('.pw-ra-word');
        const r = word?.getBoundingClientRect();
        return {
          dpr: devicePixelRatio,
          viewport: [innerWidth, innerHeight],
          word: r && [r.x, r.y, r.width, r.height],
          layer: layer && getComputedStyle(layer).cssText.length,
          children: layer?.parentElement
            ? [...layer.parentElement.children].map(
                (c) =>
                  `${c.tagName}:${getComputedStyle(c).position}:${getComputedStyle(c).zIndex}`
              )
            : null,
        };
      })
    )
  );
  await page.evaluate(() => window.__acro.readAloud.resume());
}
await until(async () => {
  const s = await state();
  if (s.page) pages.add(s.page);
  return !s.active;
}, 40000);
check(
  [...pages].join() === '2,4',
  'read to the end: on past the page without text, to the last page',
  `pages read: ${[...pages].join(',')}`
);

// A page with no text: offers to recognize it
await page.evaluate(() =>
  window.__acro.viewer.goToPage(window.__acro.viewer.current, 3)
);
await sleep(1200);
await shortcut('v');
await sleep(1500);
const hint = await page.evaluate(() => ({
  text: document.querySelector('#toasts')?.textContent ?? '',
  button: [...document.querySelectorAll('#toasts button')].map(
    (b) => b.textContent
  ),
}));
check(
  /no text to read/.test(hint.text) &&
    hint.button.includes('Recognize text') &&
    !(await state()).active,
  'a page without text (scanned): offers to recognize its text',
  JSON.stringify(hint)
);

// Its text recognized, the document opens in another tab: that is read
// (not what was found on the scanned one's page 3 before)
const tabsBefore = await page.evaluate(() => window.__acro.viewer.current);
await app.openFile(recognized);
await until(() =>
  page.evaluate((t) => window.__acro.viewer.current !== t, tabsBefore)
);
await sleep(1500);
await page.evaluate(() =>
  window.__acro.viewer.goToPage(window.__acro.viewer.current, 3)
);
await sleep(1200);
await shortcut('v');
const reading = await until(async () => {
  const s = await state();
  return s.active && s.word && s;
});
check(
  reading?.active && reading.page === 3,
  'then its recognized text, in another tab: read',
  JSON.stringify(reading)
);
// Each word highlighted where the font puts it (pdf-lib's widths, not the
// viewer's boxes), also past the character left out of the page's text
const placed = new Map();
await until(async () => {
  const w = await page.evaluate(() => {
    const ra = window.__acro.readAloud;
    const v = window.__acro.viewer;
    const d = v.shadow().querySelector('.pw-ra-word');
    if (!ra.word || !d) return null;
    const box = d.parentElement.parentElement.getBoundingClientRect();
    const r = d.getBoundingClientRect();
    const k = box.width / v.pageSizes(v.current)[ra.word.page].width;
    return {
      at: ra.word.at,
      x0: (r.left - box.left) / k,
      x1: (r.right - box.left) / k,
    };
  });
  if (w) placed.set(w.at, w);
  return [...placed.keys()].filter((at) => at > 12).length >= 3;
}, 20000);
const off = [...placed.values()].map((w) => {
  const word = SOFT.slice(w.at).split(' ')[0];
  const width = (t) => softFont.widthOfTextAtSize(t, SOFT_AT.size);
  const x0 = SOFT_AT.x + width(SOFT.slice(0, w.at));
  const x1 = x0 + width(word);
  return {
    word,
    left: +(w.x0 - x0).toFixed(1),
    right: +(w.x1 - x1).toFixed(1),
  };
});
check(
  off.filter((o) => o.word !== 'Hyphen­ated').length >= 3 &&
    // (within 3pt: the glyphs' side bearings and the padding; a word a
    // character off is 5pt or more)
    off.every((o) => Math.abs(o.left) <= 3 && Math.abs(o.right) <= 3),
  'words after a character left out of the text: highlighted where they are',
  JSON.stringify(off)
);
await shortcut('e');
await sleep(500);
// (back to the first document)
await page.evaluate(() => document.querySelector('#tabs .tab')?.click());
await sleep(1200);

// Selected text: its own menu reads just the selection
await page.evaluate(() =>
  window.__acro.viewer.goToPage(window.__acro.viewer.current, 1)
);
await sleep(1000);
/** Where characters [from, to) of page 1 are on the screen */
const onScreen = (from, to) =>
  page.evaluate(
    async (from, to) => {
      const v = window.__acro.viewer;
      const t = await v.pageText(v.current, 0);
      const size = v.pageSizes(v.current)[0];
      const box = window.__acro.pageBox(v.current, 0);
      const boxes = t.boxes.slice(from, to).filter((b) => b.w > 0);
      const r = box.getBoundingClientRect();
      const k = r.width / size.width;
      const first = boxes[0];
      const last = boxes[boxes.length - 1];
      return {
        x0: r.x + first.x * k + 1,
        x1: r.x + (last.x + last.w) * k - 1,
        y: r.y + (first.y + first.h / 2) * k,
      };
    },
    from,
    to
  );
const selFrom = FIRST.indexOf('reads');
const selTo = FIRST.indexOf('sentence') + 'sentence'.length;
const drag = async () => {
  const at = await onScreen(selFrom, selTo);
  await page.mouse.move(at.x0, at.y);
  await page.mouse.down();
  await page.mouse.move((at.x0 + at.x1) / 2, at.y, { steps: 5 });
  await page.mouse.move(at.x1, at.y, { steps: 5 });
  await page.mouse.up();
  await sleep(600);
  return page.evaluate(() =>
    window.__acro.viewer.textSelection(window.__acro.viewer.current)
  );
};
const sel = await drag();
check(
  sel?.from.page === 0 &&
    sel.from.index === selFrom &&
    sel.to.index === selTo - 1,
  'text selected by dragging: the viewer gives its range',
  JSON.stringify(sel)
);
const readBtn = await page.evaluate(() => {
  const b = [...window.__acro.viewer.shadow().querySelectorAll('button')].find(
    (b) =>
      /read aloud/i.test(
        `${b.getAttribute('aria-label') ?? ''} ${b.title ?? ''}`
      )
  );
  if (!b) return null;
  const r = b.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width };
});
check(!!readBtn?.w, 'the selection’s menu has Read aloud');
const said = new Set();
if (readBtn) await page.mouse.click(readBtn.x, readBtn.y);
const selStarted = await until(async () => {
  const s = await state();
  if (s.at != null) said.add(s.at);
  return s.active && s.word && s;
}, 6000);
await until(async () => {
  const s = await state();
  if (s.at != null) said.add(s.at);
  return !s.active;
}, 20000);
check(
  !!selStarted &&
    Math.min(...said) === selFrom &&
    Math.max(...said) < selTo &&
    !(await state()).active,
  'Read aloud on a selection: reads just the selection, then stops',
  `words at ${[...said].join(',')} (selection ${selFrom}–${selTo})`
);
// With a selection the main menu says so; ⇧⌃B reads from it to the end
await drag();
await page.click('#menu-btn');
await sleep(300);
const selMenu = await page.evaluate(() =>
  [...document.querySelectorAll('.menu .menu-item')]
    .map((b) => b.textContent.trim())
    .filter((t) => /read/i.test(t))
);
await press('Escape', 'Escape');
await sleep(200);
check(
  selMenu.some((t) => t.startsWith('Read the selection aloud')) &&
    selMenu.some((t) =>
      t.startsWith('Read aloud from the selection to the end')
    ),
  'text selected: the main menu offers the selection',
  JSON.stringify(selMenu)
);
await drag();
await shortcut('b');
const fromSel = await until(async () => {
  const s = await state();
  return s.active && s.at != null && s;
}, 6000);
check(
  fromSel?.at === selFrom,
  '⇧+Ctrl+B with text selected: starts at the selection',
  JSON.stringify({ at: fromSel?.at, want: selFrom })
);
await shortcut('e');
await sleep(400);

// Read mode keeps the bar
await page.evaluate(() =>
  window.__acro.viewer.goToPage(window.__acro.viewer.current, 1)
);
await sleep(1000);
if (mac) await press('H', 'KeyH', MOD | SHIFT);
else await press('h', 'KeyH', MOD);
await sleep(600);
await shortcut('b');
await until(async () => (await state()).word, 6000);
const inReadMode = await page.evaluate(() => {
  const bar = document.querySelector('.ra-bar');
  const r = bar?.getBoundingClientRect();
  return {
    reading: document.body.classList.contains('is-reading'),
    shown: !!r && r.height > 0 && r.bottom <= innerHeight,
  };
});
check(
  inReadMode.reading && inReadMode.shown,
  'read mode: the bar stays',
  JSON.stringify(inReadMode)
);
await press('Escape', 'Escape');
await sleep(500);

// Another tab (Home) stops it
await page.click('#home-btn');
await sleep(600);
check(!(await state()).active, 'going to another tab stops the reading');

// The colour is remembered
check(
  (await prefs())?.color === '#4ade80' && (await prefs())?.volume === 0.4,
  'the highlight colour is remembered',
  JSON.stringify(await prefs())
);

await app.close();
rmSync(dir, { recursive: true, force: true });
rmSync(profile, {
  recursive: true,
  force: true,
  maxRetries: 10,
  retryDelay: 200,
});
console.log(failures ? `\n${failures} check(s) failed` : '\nall checks passed');
process.exit(failures ? 1 : 0);
