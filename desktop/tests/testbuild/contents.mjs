// Unpacks every package of the test build and of 2.2.2 and compares them
import { execFileSync as x, execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative, resolve } from 'node:path';
const W = resolve(process.argv[2]);
const asar = await import(createRequire(join(W, 't/x.js')).resolve('@electron/asar'));
const A = asar.default ?? asar;
let bad = 0;
const ok = (c, m, d = '') => { if (!c) bad++; console.log(`${c ? 'ok  ' : 'FAIL'} ${m}${d ? `: ${d}` : ''}`); };
const NEW = JSON.parse(readFileSync('desktop/package.json')).version;
const sha = (b, a = 'sha256', e = 'hex') => createHash(a).update(b).digest(e);
// (Windows checks files out with CRLF)
const lf = (b) => sha(b.toString('utf8').replace(/\r\n/g, '\n'));
const walk = (d, o = []) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) walk(p, o); else if (!/:com\.apple|^\._/.test(e.name)) o.push(p); } return o; };
const sz = '7z';
function unpack(file, to) {
  mkdirSync(to, { recursive: true });
  const q = { stdio: 'ignore', maxBuffer: 1e9 };
  if (file.endsWith('.exe')) { x(sz, ['x', '-y', `-o${to}/i`, file], q); const a = walk(join(to, 'i')).find((f) => /app-64\.7z$/.test(f)); x(sz, ['x', '-y', `-o${to}/a`, a], q); rmSync(join(to, 'i'), { recursive: true }); }
  else if (file.endsWith('.zip')) x('unzip', ['-q', file, '-d', to], q);
  else if (file.endsWith('.deb')) x('dpkg-deb', ['-x', file, to], q);
  else if (file.endsWith('.rpm')) execSync(`cd "${to}" && rpm2cpio "${file}" | cpio -idm --quiet`, q);
  else if (file.endsWith('.AppImage')) {
    const b = readFileSync(file); let at = -1;
    while ((at = b.indexOf('hsqs', at + 1)) >= 0) { try { x('unsquashfs', ['-q', '-n', '-f', '-o', String(at), '-d', join(to, 'r'), file], q); break; } catch {} }
  } else if (file.endsWith('.dmg')) { try { x(sz, ['x', '-y', `-o${to}`, file], q); } catch (e) { console.log('     (7z said', e.status, ')'); } }
  else if (file.endsWith('.pkg')) {
    x(sz, ['x', '-y', `-o${to}/p`, file], q);
    const pay = walk(join(to, 'p')).filter((f) => /Payload/.test(f));
    for (const p of pay) execSync(`mkdir -p "${to}/a" && cd "${to}/a" && (gzip -dc "${p}" 2>/dev/null || cat "${p}") | cpio -idm --quiet`, q);
    rmSync(join(to, 'p'), { recursive: true });
  }
}
const kind = (n) => n.replace(/2\.2\.\d(-test\.[\d.]+)?/, 'V');
const pk = (d) => readdirSync(join(W, d)).filter((f) => /\.(exe|zip|deb|rpm|AppImage|dmg|pkg)$/.test(f));
const olds = new Map(pk('old').map((f) => [kind(f), f]));
const news = new Map(pk('new').map((f) => [kind(f), f]));
ok([...olds.keys()].every((k) => news.has(k)) && olds.size === news.size, 'the same kinds of package as 2.2.2', [...news.values()].join(', '));
// (scan-test.cjs is the benches' stand-in scanner: left out on purpose)
const src = readdirSync('desktop').filter((f) => f !== 'scan-test.cjs' && /\.cjs$|^engines\.json$/.test(f));
let web0;
for (const [k, f] of news) {
  console.log(`== ${f} (${(statSync(join(W, 'new', f)).size / 1e6).toFixed(0)} MB; 2.2.2: ${olds.has(k) ? (statSync(join(W, 'old', olds.get(k))).size / 1e6).toFixed(0) : '-'} MB)`);
  const list = {};
  for (const [v, name] of [['new', f], ['old', olds.get(k)]]) {
    if (!name) continue;
    const to = join(W, 'u'); rmSync(to, { recursive: true, force: true });
    unpack(join(W, v, name), to);
    const all = walk(to); const as = all.find((p) => /[\\/]app\.asar$/.test(p));
    if (!as) { ok(false, `${v}: app.asar found`, `${all.length} files`); continue; }
    const res = join(as, '..');
    list[v] = new Set([...all.map((p) => relative(join(res, '..'), p).replace(/\\/g, '/').replace(/-[\w-]{8}\.(js|css|mjs|wasm|woff2?)$/, '-#.$1')), ...A.listPackage(as, {}).map((p) => 'asar' + p.replace(/\\/g, '/'))]);
    if (v === 'old') continue;
    const pj = JSON.parse(A.extractFile(as, 'package.json'));
    ok(pj.version === NEW, 'version', pj.version);
    const differ = src.filter((s) => { try { return lf(A.extractFile(as, s)) !== lf(execSync(`git show HEAD:desktop/${s}`, { maxBuffer: 1e8 })); } catch { return true; } });
    ok(!differ.length, `its ${src.length} program files are main's`, differ.join(', '));
    const pdf = join(res, 'web/manual/paperwing-manual.pdf');
    ok(existsSync(pdf) && readFileSync(pdf).subarray(0, 5).toString() === '%PDF-', "the manual's PDF", existsSync(pdf) ? `${(statSync(pdf).size / 1e6).toFixed(1)} MB` : 'missing');
    const m = walk(join(res, 'web/manual')); ok(m.filter((p) => p.endsWith('.html')).length > 20, "the manual's pages", `${m.length} files`);
    ok(existsSync(join(res, 'web/manual/tools/request-signature.html')) || m.some((p) => /request-signature/.test(p)), "Request signature's manual page");
    const says = (t) => walk(join(res, 'web')).some((p) => /\.js$/.test(p) && readFileSync(p, 'utf8').includes(t));
    ok(says('https://paperwingapp.com/sign') && says('Nothing else changed'), 'Request signature and its check are in the app');
    const web = walk(join(res, 'web')); const h = sha(web.map((p) => relative(res, p)).sort().map((p) => p + statSync(join(res, p)).size).join('\n'));
    console.log(`     web: ${web.length} files, ${(web.reduce((s, p) => s + statSync(p).size, 0) / 1e6).toFixed(0)} MB, ${h.slice(0, 10)}`);
    const zero = web.filter((p) => !statSync(p).size); if (zero.length) console.log('     empty:', zero.map((p) => relative(res, p)).join(', ').slice(0, 300));
    console.log('     beside web:', readdirSync(res).join(', '));
  }
  if (list.old && list.new) {
    const gone = [...list.old].filter((p) => !list.new.has(p)), added = [...list.new].filter((p) => !list.old.has(p));
    console.log(`     gone since 2.2.2 (${gone.length}): ${gone.slice(0, 60).join(' ')}`);
    console.log(`     new since 2.2.2 (${added.length}), not the manual: ${added.filter((p) => !/web\/manual\//.test(p)).slice(0, 60).join(' ')}`);
  }
}
for (const y of readdirSync(join(W, 'new')).filter((f) => /^latest.*\.yml$/.test(f))) {
  const t = readFileSync(join(W, 'new', y), 'utf8'); ok(t.includes(`version: ${NEW}`), `${y}: version`);
  for (const [, url, s] of t.matchAll(/- url: (\S+)\s+sha512: (\S+)/g)) { const p = join(W, 'new', url); ok(existsSync(p) && sha(readFileSync(p), 'sha512', 'base64') === s, `${y}: ${url} is the file it names`); }
}
console.log(bad ? `\n${bad} failed` : '\nall passed'); process.exit(bad ? 1 : 0);
