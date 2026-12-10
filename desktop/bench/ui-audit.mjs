/**
 * Layout and look checks for a part of the workspace (a tool's panel, a
 * dialog, the viewer's chrome), measured in the page: what a screenshot
 * review finds by eye, as numbers a test can hold on to.
 *
 *   const issues = await page.evaluate(uiAudit, { roots: ['#left-panel'] });
 *
 * Each issue: { kind, where, detail }. Kinds:
 *  - overflow: an element sticks out of its part sideways (nothing clips it)
 *  - hscroll: a part scrolls sideways (its contents are too wide)
 *  - clipped: a control or its text is cut off by its box's edge
 *  - cut-text: text cut off with no "…" (scrollWidth over its width)
 *  - row-height: controls side by side in one row of different heights
 *  - native-select: a dropdown drawing the system's list (not base-select)
 *  - native-control: a checkbox, radio or slider not in the app's accent;
 *    a button or field in the browser's own look (grey face, inset border)
 *  - font: text not in the app's font (a page's default serif leaking)
 *  - contrast: text under 3:1 on what's behind it
 *  - light-patch: a near-white surface in the dark theme
 *  - untitled-ellipsis: text cut short with "…" and no tooltip with all of
 *    it (a warning: some say it elsewhere)
 * Self-contained (it's serialized into the page).
 */
export function uiAudit({ roots, ignore = [] }) {
  const out = [];
  const seen = new Set();
  const describe = (el) => {
    const parts = [];
    let n = el;
    for (let i = 0; n && n.nodeType === 1 && i < 3; i++) {
      let s = n.tagName.toLowerCase();
      if (n.id) s += `#${n.id}`;
      const cls = [...n.classList].filter((c) => !/^is-/.test(c)).slice(0, 2);
      if (cls.length) s += `.${cls.join('.')}`;
      parts.unshift(s);
      n = n.parentElement ?? n.getRootNode()?.host;
    }
    const text = (el.getAttribute('aria-label') || el.textContent || '')
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 40);
    return `${parts.join(' > ')}${text ? ` "${text}"` : ''}`;
  };
  const add = (kind, el, detail = '') => {
    const where = describe(el);
    const key = `${kind}|${where}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ kind, where, detail });
  };
  const parentOf = (el) =>
    el.parentElement ??
    (el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host : null);
  function* walk(node) {
    for (const c of node.children) {
      yield c;
      if (c.shadowRoot) yield* walk(c.shadowRoot);
      yield* walk(c);
    }
  }
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    const st = getComputedStyle(el);
    if (st.visibility === 'hidden' || st.display === 'contents') return false;
    // (visually hidden labels: 1px, clipped)
    if (st.clipPath === 'inset(50%)' || (r.width <= 1 && r.height <= 1))
      return false;
    return true;
  };
  /** Inside an element matching sel, across shadow roots */
  const within = (el, sel) => {
    for (let n = el; n; n = parentOf(n)) if (n.matches?.(sel)) return true;
    return false;
  };
  const ignored = (el) => ignore.some((s) => within(el, s));
  const rgba = (c) => {
    const m = c.match(/[\d.]+/g);
    if (!m) return null;
    const [r, g, b, a = 1] = m.map(Number);
    return [r, g, b, c.startsWith('rgba') || m.length > 3 ? a : 1];
  };
  const lum = ([r, g, b]) => {
    const f = (v) =>
      (v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const blend = (top, under) => {
    const a = top[3];
    return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1);
  };
  /** What's painted behind an element: null when a picture or gradient is */
  const backdrop = (el) => {
    const layers = [];
    for (let n = el; n; n = parentOf(n)) {
      const st = getComputedStyle(n);
      if (st.backgroundImage !== 'none') return null;
      const c = rgba(st.backgroundColor);
      if (c && c[3] > 0) {
        layers.push(c);
        if (c[3] >= 1) break;
      }
    }
    let base = [255, 255, 255, 1];
    const root = getComputedStyle(document.body).backgroundColor;
    if (rgba(root)?.[3] >= 1) base = rgba(root);
    for (const l of layers.reverse()) base = blend(l, base);
    return base;
  };
  const faded = (el) => {
    for (let n = el; n; n = parentOf(n)) {
      if (Number(getComputedStyle(n).opacity) < 0.95) return true;
      if (n.matches?.(':disabled, [aria-disabled="true"]')) return true;
    }
    return false;
  };
  const bodyFont = getComputedStyle(document.body).fontFamily;
  const accentProbe = document.createElement('i');
  accentProbe.style.color = 'var(--accent)';
  document.body.append(accentProbe);
  const accent = getComputedStyle(accentProbe).color;
  // (the strong button, Save a copy, is light in the dark theme by design)
  accentProbe.style.color = 'var(--strong-bg)';
  const strongBg = getComputedStyle(accentProbe).color;
  accentProbe.remove();
  const dark = lum(rgba(getComputedStyle(document.body).backgroundColor)) < 0.2;
  const isControl = (el) =>
    el.matches(
      'button, select, input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=hidden]), [role=button], [role=combobox]'
    );
  const hasText = (el) =>
    [...el.childNodes].some(
      (n) => n.nodeType === 3 && n.textContent.trim().length > 0
    );

  for (const sel of roots) {
    for (const root of document.querySelectorAll(sel)) {
      if (!visible(root)) continue;
      const rr = root.getBoundingClientRect();
      const all = [...walk(root)].filter((e) => !ignored(e) && visible(e));
      for (const el of all) {
        const st = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const tag = el.tagName;
        // Sideways overflow: clipped by a box inside the part, or sticking
        // out of the part
        let clip = null;
        for (
          let n = parentOf(el);
          n && n !== root.parentElement;
          n = parentOf(n)
        ) {
          const s = getComputedStyle(n);
          if (s.overflowX !== 'visible') {
            clip = n;
            break;
          }
          if (n === root) break;
        }
        const position = st.position;
        if (!clip) {
          if (
            position !== 'fixed' &&
            (r.right > rr.right + 1 || r.left < rr.left - 1)
          )
            add(
              'overflow',
              el,
              `${Math.round(r.left - rr.left)}..${Math.round(r.right - rr.left)} of ${Math.round(rr.width)}`
            );
        } else if (isControl(el) || hasText(el)) {
          const cs = getComputedStyle(clip);
          const cr = clip.getBoundingClientRect();
          const scrolls = /auto|scroll/.test(cs.overflowX);
          if (
            !scrolls &&
            position !== 'absolute' &&
            (r.right > cr.right + 1.5 || r.left < cr.left - 1.5) &&
            // (a box scrolled up and down only: cut, not scrolled)
            true
          )
            add(
              'clipped',
              el,
              `${Math.round(r.right - cr.right)}px past ${describe(clip)}`
            );
        }
        // Sideways scrolling inside the part
        if (
          /auto|scroll/.test(st.overflowX) &&
          el.scrollWidth > el.clientWidth + 1 &&
          !/^(TEXTAREA|PRE|CANVAS)$/.test(tag) &&
          !el.matches('table, .tp-info-body, [data-hscroll]') &&
          // (the viewer's pages, zoomed in past its width)
          !(within(el, '#viewer-host') && el.querySelector('canvas, img'))
        )
          add('hscroll', el, `${el.scrollWidth} > ${el.clientWidth}`);
        // Text cut off without "…"
        if (
          hasText(el) &&
          st.overflowX !== 'visible' &&
          !/auto|scroll/.test(st.overflowX) &&
          el.scrollWidth > el.clientWidth + 1 &&
          st.textOverflow !== 'ellipsis' &&
          !/^(INPUT|TEXTAREA|SELECT)$/.test(tag)
        )
          add('cut-text', el, `${el.scrollWidth} > ${el.clientWidth}`);
        // Text cut with "…": its whole text in a tooltip (or a label)
        if (
          hasText(el) &&
          st.textOverflow === 'ellipsis' &&
          el.scrollWidth > el.clientWidth + 1 &&
          !/^(INPUT|TEXTAREA|SELECT)$/.test(tag)
        ) {
          let titled = false;
          for (let n = el, i = 0; n && i < 4; n = parentOf(n), i++)
            if (n.getAttribute?.('title') || n.getAttribute?.('data-tip'))
              titled = true;
          if (!titled)
            add('untitled-ellipsis', el, el.textContent.trim().slice(0, 60));
        }
        // Rows of controls: one height
        if (
          /flex|grid/.test(st.display) &&
          !(st.display.includes('flex') && /column/.test(st.flexDirection))
        ) {
          const kids = [...el.children].filter(
            (c) =>
              visible(c) &&
              !ignored(c) &&
              isControl(c) &&
              (c.matches('select, input') || c.textContent.trim().length > 0) &&
              getComputedStyle(c).position !== 'absolute'
          );
          const rows = [];
          for (const c of kids) {
            const b = c.getBoundingClientRect();
            const mid = b.top + b.height / 2;
            const row = rows.find((x) => Math.abs(x.mid - mid) < 6);
            if (row) row.items.push([c, b]);
            else rows.push({ mid, items: [[c, b]] });
          }
          for (const row of rows) {
            if (row.items.length < 2) continue;
            const hs = row.items.map(([, b]) => Math.round(b.height));
            if (Math.max(...hs) - Math.min(...hs) > 2)
              add(
                'row-height',
                el,
                row.items
                  .map(
                    ([c, b]) =>
                      `${describe(c).split(' > ').pop()}=${Math.round(b.height)}`
                  )
                  .join(', ')
              );
          }
        }
        // The app's own controls
        if (tag === 'SELECT' && st.appearance !== 'base-select')
          add('native-select', el, st.appearance);
        if (
          tag === 'INPUT' &&
          /^(checkbox|radio|range)$/.test(el.type) &&
          st.appearance !== 'none' &&
          st.accentColor !== accent
        )
          add('native-control', el, `${el.type} accent ${st.accentColor}`);
        if (
          (tag === 'INPUT' &&
            /^(text|number|search|email|url|password|date|time|datetime-local|)$/.test(
              el.type
            )) ||
          tag === 'TEXTAREA'
        ) {
          if (/inset|outset/.test(st.borderTopStyle))
            add('native-control', el, `field border ${st.borderTopStyle}`);
        }
        if (
          tag === 'BUTTON' ||
          (tag === 'INPUT' && /^(button|submit)$/.test(el.type))
        ) {
          const bg = st.backgroundColor;
          if (
            (bg !== strongBg &&
              /^rgb\((239|240), (239|240), (239|240)\)$/.test(bg)) ||
            /outset/.test(st.borderTopStyle)
          )
            add('native-control', el, `button face ${bg} ${st.borderTopStyle}`);
        }
        // The app's font
        if (
          hasText(el) &&
          st.fontFamily !== bodyFont &&
          !/mono|consol|courier|menlo/i.test(st.fontFamily) &&
          !el.closest(
            '[data-font-preview], .font-preview, [style*="font-family"], svg'
          )
        )
          add('font', el, st.fontFamily.slice(0, 60));
        // Contrast of text on what's behind it
        if (hasText(el) && !faded(el) && st.color) {
          const fg = rgba(st.color);
          const bg = backdrop(el);
          if (fg && bg && fg[3] > 0.5) {
            const c = ratio(blend(fg, bg), bg);
            if (c < 3)
              add(
                'contrast',
                el,
                `${c.toFixed(2)} ${st.color} on rgb(${bg.slice(0, 3).map(Math.round)})`
              );
          }
        }
        // A light patch in the dark theme
        if (
          dark &&
          r.width > 24 &&
          r.height > 16 &&
          !/^(IMG|CANVAS|SVG|VIDEO)$/.test(tag)
        ) {
          const bg = rgba(st.backgroundColor);
          if (
            bg &&
            bg[3] > 0.9 &&
            lum(bg) > 0.6 &&
            st.backgroundImage === 'none' &&
            st.backgroundColor !== strongBg &&
            // (paper: a page, a stamp or ink on white, as printed)
            !el.querySelector('canvas, img, svg')
          )
            add('light-patch', el, st.backgroundColor);
        }
      }
    }
  }
  return out;
}

/**
 * Tabs through the focusable things inside a part with the keyboard and
 * returns those that show no focus ring (outline, ring shadow or border
 * change) while focused.
 */
export async function focusRings(page, rootSel, max = 40) {
  const start = await page.evaluate((sel) => {
    const root = document.querySelector(sel);
    const first = [
      ...(root?.querySelectorAll(
        'button, select, input, textarea, [tabindex="0"], a[href]'
      ) ?? []),
    ].find(
      (e) =>
        e.getClientRects().length &&
        !e.disabled &&
        getComputedStyle(e).visibility !== 'hidden'
    );
    if (!first) return false;
    first.focus();
    return true;
  }, rootSel);
  if (!start) return [];
  // (focus() from script doesn't show :focus-visible; a Tab and Shift+Tab
  // put it back with the keyboard's look)
  await page.keyboard.press('Tab');
  await page.keyboard.down('Shift');
  await page.keyboard.press('Tab');
  await page.keyboard.up('Shift');
  const missing = [];
  const seen = new Set();
  for (let i = 0; i < max; i++) {
    const r = await page.evaluate((sel) => {
      let a = document.activeElement;
      while (a?.shadowRoot?.activeElement) a = a.shadowRoot.activeElement;
      const root = document.querySelector(sel);
      if (!a || !root?.contains(a)) return { out: true };
      const st = getComputedStyle(a);
      const ring =
        (st.outlineStyle !== 'none' && parseFloat(st.outlineWidth) > 0) ||
        /rgb/.test(st.boxShadow);
      let where = a.tagName.toLowerCase();
      if (a.className && typeof a.className === 'string')
        where += `.${a.className.split(/\s+/).slice(0, 2).join('.')}`;
      const text = (a.getAttribute('aria-label') || a.textContent || '')
        .trim()
        .slice(0, 30);
      return {
        where: `${where} "${text}"`,
        ring,
        matches: a.matches(':focus-visible'),
      };
    }, rootSel);
    if (r.out) break;
    if (seen.has(r.where)) break;
    seen.add(r.where);
    if (!r.ring) missing.push(r.where);
    await page.keyboard.press('Tab');
  }
  return missing;
}
