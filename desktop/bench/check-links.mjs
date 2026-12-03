// Links in a PDF: a click on a link shows where it goes (a web link's site
// in bold, an email address, a phone number), with Open (Send email, Call)
// and Copy, in place of the viewer's own menu; a right click opens nothing;
// a link to a page goes there; a script link isn't followed.
//   node bench/check-links.mjs
import { createRequire } from 'node:module';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, sleep } from './harness.mjs';

const require = createRequire(import.meta.url);
const {
  PDFDocument,
  StandardFonts,
  PDFName,
  PDFString,
  rgb,
} = require('../../node_modules/pdf-lib');

let failures = 0;
const check = (ok, what, detail = '') => {
  if (!ok) failures++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}${detail ? `: ${detail}` : ''}`);
};

const WEB = 'https://www.example.com/docs/getting-started?ref=pdf';
const MAIL = 'mailto:hello@example.com?subject=Hi';
const TEL = 'tel:+1-555-0100';
const dir = mkdtempSync(join(process.env.BENCH_TMP || tmpdir(), 'pw-links-'));
const file = join(dir, 'links.pdf');
{
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const pages = [1, 2, 3].map(() => doc.addPage([612, 792]));
  const blue = rgb(0, 0, 0.8);
  const lines = [
    'Visit the website',
    'Write to us',
    'See page 3',
    'Run a script',
    'Call us',
  ];
  lines.forEach((t, i) =>
    pages[0].drawText(t, {
      x: 72,
      y: 700 - i * 50,
      size: 18,
      font,
      color: blue,
    })
  );
  pages[2].drawText('Page three', { x: 72, y: 700, size: 24, font });
  const link = (i, A) =>
    doc.context.register(
      doc.context.obj({
        Type: 'Annot',
        Subtype: 'Link',
        Rect: [70, 695 - i * 50, 230, 718 - i * 50],
        Border: [0, 0, 0],
        A,
      })
    );
  const uri = (u) =>
    doc.context.obj({ Type: 'Action', S: 'URI', URI: PDFString.of(u) });
  pages[0].node.set(
    PDFName.of('Annots'),
    doc.context.obj([
      link(0, uri(WEB)),
      link(1, uri(MAIL)),
      link(
        2,
        doc.context.obj({
          Type: 'Action',
          S: 'GoTo',
          D: [pages[2].ref, PDFName.of('XYZ'), null, null, null],
        })
      ),
      link(3, uri('javascript:alert(1)')),
      link(4, uri(TEL)),
    ])
  );
  writeFileSync(file, await doc.save());
}

const app = await launch({ args: [file] });
const { page } = app;
await page.setViewport({ width: 1100, height: 760 });
await page.waitForFunction(
  () => document.querySelector('#view-doc.is-active'),
  {
    timeout: 30000,
  }
);
await sleep(3000);
// What Open and Copy do, recorded here
await page.evaluate(() => {
  window.__opened = [];
  window.__copied = [];
  window.open = (u) => (window.__opened.push(String(u)), null);
  navigator.clipboard.writeText = async (t) => void window.__copied.push(t);
});

/** The links on the page, top to bottom (the viewer's link boxes) */
const links = () =>
  page.evaluate(() =>
    [...window.__acro.viewer.shadow().querySelectorAll('rect')]
      .filter((r) => getComputedStyle(r).cursor === 'pointer')
      .map((r) => {
        const b = r.getBoundingClientRect();
        return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
      })
      .sort((a, b) => a.y - b.y)
  );
const state = () =>
  page.evaluate(() => {
    const pop = document.querySelector('.popover.lk-popover');
    const r = pop?.getBoundingClientRect();
    const v = window.__acro.viewer;
    const tab = [...v.docIds.keys()][0];
    return {
      pop: !!pop,
      site: pop?.querySelector('.lk-site')?.textContent ?? null,
      rest: pop?.querySelector('.lk-rest')?.textContent ?? null,
      siteBold: pop
        ? Number(getComputedStyle(pop.querySelector('.lk-site')).fontWeight) >=
          700
        : null,
      buttons: pop
        ? [...pop.querySelectorAll('button')].map(
            (b) => b.textContent.trim() || b.getAttribute('aria-label')
          )
        : [],
      note: pop?.querySelector('.lk-note')
        ? pop.querySelector('.lk-pop').getAttribute('aria-description')
        : null,
      box: r && { top: r.top, bottom: r.bottom },
      viewerMenu: [...v.shadow().querySelectorAll('button, span, div')]
        .filter(
          (e) =>
            e.textContent.trim() === 'Go to Link' && e.getClientRects().length
        )
        .map((e) => {
          const r = e.getBoundingClientRect();
          return `${e.tagName}.${e.className} ${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.width)}x${Math.round(r.height)} vis=${getComputedStyle(e).visibility} op=${getComputedStyle(e).opacity}`;
        }),
      // The viewer's menu for a selected comment or link (Comment, Link,
      // Style, Delete)
      annotationMenu: [
        ...v.shadow().querySelectorAll("[data-epdf-i='annotation']"),
      ].some(
        (e) =>
          e.getClientRects().length && getComputedStyle(e).display !== 'none'
      ),
      selected: !!v
        .cap('annotation')
        .forDocument(v.docIds.get(tab))
        .getSelectedAnnotation(),
      page: v.pageInfo(tab)?.current,
      opened: [...window.__opened],
      copied: [...window.__copied],
    };
  });
const click = async (p) => {
  await page.mouse.click(p.x, p.y);
  await sleep(600);
};

let at = await links();
check(at.length === 5, 'the page has its five links', String(at.length));

// A web link: where it goes, before anything opens
await click(at[0]);
let s = await state();
check(
  s.pop &&
    s.site === 'example.com' &&
    s.rest === '/docs/getting-started?ref=pdf' &&
    s.siteBold,
  'a web link: its site in bold, then the rest of the address',
  JSON.stringify({ site: s.site, rest: s.rest, bold: s.siteBold })
);
check(
  s.buttons.join() === 'Open link,Copy link,Remove link',
  'Open link, Copy link, Remove link',
  JSON.stringify(s.buttons)
);
check(
  !s.viewerMenu.length,
  "the viewer's own menu (Go to Link) doesn't show",
  JSON.stringify(s.viewerMenu)
);
check(
  s.box && s.box.top >= at[0].y,
  'under the link',
  JSON.stringify({ link: at[0].y, popTop: s.box?.top })
);
check(s.opened.length === 0, 'nothing opened yet');
await page.evaluate(() => document.querySelector('.lk-pop .lk-copy').click());
await sleep(300);
s = await state();
check(
  s.copied.at(-1) === WEB && !s.pop && !s.selected,
  'Copy link: the address, and the popover goes (the link unselected)',
  JSON.stringify({ copied: s.copied, pop: s.pop, selected: s.selected })
);
await click(at[0]);
await page.keyboard.press('Enter');
await sleep(300);
s = await state();
check(
  s.opened.at(-1) === WEB && !s.pop,
  'Open link (Enter): opens it in the browser',
  JSON.stringify(s.opened)
);

// An email link: its address, and the mail app only on Send email
await click(at[1]);
s = await state();
check(
  s.pop &&
    s.site === 'hello@example.com' &&
    s.buttons.join() === 'Send email,Copy address,Remove link' &&
    s.opened.length === 1,
  'an email link: its address, Send email and Copy address; nothing opened yet',
  JSON.stringify({ site: s.site, buttons: s.buttons, opened: s.opened })
);
await page.evaluate(() => document.querySelector('.lk-pop .lk-copy').click());
await sleep(300);
s = await state();
check(
  s.copied.at(-1) === 'hello@example.com' && !s.pop,
  'Copy address: just the address',
  JSON.stringify(s.copied)
);
await click(at[1]);
await page.evaluate(() => document.querySelector('.lk-pop .lk-open').click());
await sleep(300);
s = await state();
check(
  s.opened.at(-1) === MAIL && !s.pop && !s.selected && !s.annotationMenu,
  'Send email: opens the mail app (no menu left)',
  JSON.stringify({ opened: s.opened, pop: s.pop, menu: s.annotationMenu })
);
// A right click shows it too, and opens nothing
const openedBefore = s.opened.length;
await page.mouse.click(at[1].x, at[1].y, { button: 'right' });
await sleep(600);
s = await state();
check(
  s.opened.length === openedBefore,
  'a right click on an email link opens nothing',
  JSON.stringify({ opened: s.opened, pop: s.pop })
);
await page.keyboard.press('Escape');
await sleep(300);
// (and a click elsewhere leaves nothing behind)
await click({ x: 900, y: 600 });
s = await state();
check(
  !s.annotationMenu && !s.pop,
  'then a click elsewhere: no menu, no popover'
);
await click(at[4]);
s = await state();
check(
  s.pop &&
    s.site === '+1-555-0100' &&
    s.buttons.join() === 'Call,Copy number,Remove link' &&
    s.opened.at(-1) !== TEL,
  'a phone link: its number, Call and Copy number',
  JSON.stringify({ site: s.site, buttons: s.buttons })
);
await page.keyboard.press('Enter');
await sleep(300);
s = await state();
check(
  s.opened.at(-1) === TEL && !s.pop,
  'Call (Enter): opens the app for calls',
  JSON.stringify(s.opened)
);

// Escape closes it
await click(at[0]);
await page.keyboard.press('Escape');
await sleep(300);
s = await state();
check(!s.pop && !s.selected, 'Escape closes it (and unselects the link)');

// Scrolling closes it
await click(at[0]);
await page.evaluate(() => (window.__acro.viewer.scrollArea().scrollTop += 60));
await sleep(400);
s = await state();
check(!s.pop, 'scrolling the page closes it');
await page.evaluate(() => (window.__acro.viewer.scrollArea().scrollTop = 0));
await sleep(500);
at = await links();

// A script link isn't followed
await click(at[3]);
s = await state();
check(
  s.pop &&
    !s.buttons.includes('Open link') &&
    /doesn’t open this kind/.test(s.note ?? ''),
  'a script link: shown, not opened (no Open)',
  JSON.stringify({ site: s.site, buttons: s.buttons, note: s.note })
);
await page.keyboard.press('Escape');
await sleep(300);

// Remove link
await click(at[3]);
await page.evaluate(() => document.querySelector('.lk-pop .lk-remove').click());
await sleep(800);
check(
  (await links()).length === 4,
  'Remove link removes it',
  String((await links()).length)
);

// A link to a page: straight there
at = await links();
await click(at[2]);
await sleep(600);
s = await state();
check(
  !s.pop && s.page === 3 && !s.selected && !s.annotationMenu,
  'a link to page 3: goes there at once, no popover, no menu left',
  JSON.stringify({
    pop: s.pop,
    page: s.page,
    selected: s.selected,
    menu: s.annotationMenu,
  })
);

if (process.env.LINK_SHOT) {
  await page.evaluate(() => (window.__acro.viewer.scrollArea().scrollTop = 0));
  await sleep(600);
  await click((await links())[0]);
  await page.screenshot({
    path: process.env.LINK_SHOT,
    captureBeyondViewport: false,
  });
}

await app.close();
console.log(
  failures ? `${failures} check(s) failed` : 'all link checks passed'
);
process.exitCode = failures ? 1 : 0;
