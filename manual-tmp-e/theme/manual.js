/* Paperwing manual: search, the contents drawer in small windows, "On
   this page", and keys shown the reader's way (⌘ on a Mac). The same
   script runs in the app's Help window and on the website. */
(() => {
  const html = document.documentElement;
  const root = html.dataset.root || './';
  const params = new URLSearchParams(location.search);

  // Keys for this computer (the page shows both until it knows)
  const mac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  html.dataset.os = params.get('os') || (mac ? 'mac' : 'win');
  // (screenshots and the website's toggle: ?scheme=dark)
  if (params.get('scheme')) html.dataset.scheme = params.get('scheme');

  /* Contents drawer ------------------------------------------------- */
  const body = document.body;
  const openNav = (on) => {
    body.classList.toggle('m-nav-open', on);
    document.querySelector('.m-menu')?.setAttribute('aria-expanded', String(on));
    if (on) document.querySelector('.m-side a[aria-current="page"], .m-side a')?.focus({ preventScroll: true });
  };
  document.querySelector('.m-menu')?.addEventListener('click', () => openNav(!body.classList.contains('m-nav-open')));
  document.querySelector('.m-scrim')?.addEventListener('click', () => openNav(false));
  document.querySelector('.m-side-close')?.addEventListener('click', () => openNav(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && body.classList.contains('m-nav-open')) openNav(false);
  });
  // The current page's chapter is open, and its link in view
  const current = document.querySelector('.m-side a[aria-current="page"]');
  current?.closest('details')?.setAttribute('open', '');
  current?.scrollIntoView({ block: 'center' });

  /* On this page ---------------------------------------------------- */
  const tocLinks = [...document.querySelectorAll('.m-toc a')];
  if (tocLinks.length && 'IntersectionObserver' in window) {
    const byId = new Map(tocLinks.map((a) => [decodeURIComponent(a.hash.slice(1)), a]));
    const seen = new Map();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set(e.target.id, e.isIntersecting);
        const first = [...byId.keys()].find((id) => seen.get(id));
        if (!first) return;
        tocLinks.forEach((a) => a.classList.toggle('is-active', a === byId.get(first)));
      },
      { rootMargin: '-70px 0px -60% 0px' }
    );
    for (const id of byId.keys()) {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    }
  }

  /* Search ---------------------------------------------------------- */
  const input = document.querySelector('.m-search input');
  const results = document.querySelector('.m-results');
  if (!input || !results) return;
  let index = null;
  let docs = null;
  let loading = null;
  const pageUrl = (slug, anchor) => {
    const tpl = html.dataset.pageUrl || '{root}{slug}.html';
    return tpl.replace('{root}', root).replace('{slug}', slug) + (anchor ? `#${anchor}` : '');
  };
  function load() {
    loading ??= fetch(`${root}search.json`)
      .then((r) => r.json())
      .then((data) => {
        docs = new Map(data.map((d) => [d.id, d]));
        // MiniSearch (assets/minisearch.js): prefix and typo-tolerant
        index = new window.MiniSearch({
          fields: ['t', 'k', 'h', 'x'],
          storeFields: ['id'],
          searchOptions: { boost: { t: 4, k: 3, h: 2 }, prefix: true, fuzzy: 0.18, combineWith: 'AND' },
        });
        index.addAll(data);
      })
      .catch(() => {
        loading = null;
      });
    return loading;
  }
  const escHtml = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  function snippet(text, terms) {
    const lower = text.toLowerCase();
    let at = -1;
    for (const t of terms) {
      at = lower.indexOf(t.toLowerCase());
      if (at >= 0) break;
    }
    const start = Math.max(0, at - 50);
    let s = (start ? '…' : '') + text.slice(start, start + 150) + (text.length > start + 150 ? '…' : '');
    s = escHtml(s);
    for (const t of terms) {
      if (t.length < 2) continue;
      s = s.replace(new RegExp(`(${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'), '<mark>$1</mark>');
    }
    return s;
  }
  let active = -1;
  function render() {
    const q = input.value.trim();
    if (!q) {
      results.classList.remove('is-open');
      results.replaceChildren();
      return;
    }
    if (!index) {
      load().then(render);
      return;
    }
    let found = index.search(q);
    if (!found.length) found = index.search(q, { combineWith: 'OR' });
    found = found.slice(0, 12);
    active = found.length ? 0 : -1;
    results.innerHTML = found.length
      ? found
          .map((r, i) => {
            const d = docs.get(r.id);
            const [slug, anchor] = d.id.split('#');
            return `<a class="m-result${i === 0 ? ' is-active' : ''}" href="${pageUrl(slug, anchor)}"><span class="m-r-ch">${escHtml(d.c || '')}</span><b>${escHtml(d.t)}</b><small>${snippet(d.x || d.s || '', r.terms)}</small></a>`;
          })
          .join('')
      : `<div class="m-noresult">${escHtml(results.dataset.empty || 'No pages match.')}</div>`;
    results.classList.add('is-open');
  }
  input.addEventListener('focus', () => void load());
  input.addEventListener('input', render);
  input.addEventListener('keydown', (e) => {
    const items = [...results.querySelectorAll('.m-result')];
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
      items.forEach((a, i) => a.classList.toggle('is-active', i === active));
      items[active].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && items[active]) {
      e.preventDefault();
      location.href = items[active].href;
    } else if (e.key === 'Escape') {
      input.value = '';
      render();
    }
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('.m-search')) results.classList.remove('is-open');
  });
  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName ?? '');
    // (Ctrl+F searches the manual in the app's Help window; a website
    // keeps the browser's own find)
    const find = html.dataset.target === 'app' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f';
    if ((!typing && e.key === '/') || find) {
      e.preventDefault();
      input.focus();
      input.select();
    }
  });
  // (the app opens a page with ?q= to search)
  if (params.get('q')) {
    input.value = params.get('q');
    load().then(render);
  }
})();
