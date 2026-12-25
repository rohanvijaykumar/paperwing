/**
 * Runs the checks that go with a change, and says what passed, what failed
 * and what couldn't be checked here. From the repository's root:
 *   node .claude/skills/verify/run.mjs [options]
 *     --plan             only say what would run
 *     --base <ref>       what to compare with (default origin/main)
 *     --range <a>..<b>   a change already committed (the checkout must have it)
 *     --also a,b         more app checks (desktop/bench/check-<a>.mjs)
 *     --only a,b         just these app checks, nothing else
 *     --quick            code checks and end-to-end tests, no app checks
 *     --all              every app check (hours)
 *     --lanes <n>        app checks at a time (default 2; 1 on a busy computer)
 *     --no-build         dist/ is already built from this code
 *     --out <dir>        where the logs go (default: paperwing-verify in BENCH_TMP)
 *     --self-check       is every bench in rules.mjs?
 * Without BENCH_TMP, logs and temporary files go to node_modules/.cache.
 */
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import { join, resolve } from 'node:path';
import {
  ALONE,
  BIG,
  FILES,
  LONG,
  NEEDS,
  SKIPPED_TESTS,
  SMOKE,
  WORDS,
} from './rules.mjs';

const ROOT = resolve(import.meta.dirname, '..', '..', '..');
const DESKTOP = join(ROOT, 'desktop');
// (git-ignored; shared by checkouts that share node_modules)
const CACHE = join(ROOT, 'node_modules', '.cache', 'paperwing-verify');
const args = process.argv.slice(2);
const has = (name) => args.includes(`--${name}`);
const value = (name) => {
  const at = args.indexOf(`--${name}`);
  return at < 0 ? '' : (args[at + 1] ?? '');
};
const names = (name) => value(name).split(',').filter(Boolean);
const git = (...a) =>
  execFileSync('git', a, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });

const benches = readdirSync(join(DESKTOP, 'bench'))
  .map((f) => /^check-(.+)\.mjs$/.exec(f)?.[1])
  .filter(Boolean);

if (has('self-check')) {
  const known = new Set([
    ...SMOKE,
    ...Object.keys(NEEDS),
    ...FILES.flatMap(([, list]) => list),
    ...WORDS.flatMap(([, list]) => list),
  ]);
  const missing = benches.filter((b) => !known.has(b));
  const gone = [...known].filter((b) => !benches.includes(b));
  if (missing.length) console.log(`In no rule: ${missing.join(', ')}`);
  if (gone.length) console.log(`No such bench here: ${gone.join(', ')}`);
  if (!missing.length && !gone.length)
    console.log(`All ${benches.length} benches have a rule.`);
  process.exit(missing.length ? 1 : 0);
}

// What changed
const range = value('range');
const from = range
  ? range.split('..')[0]
  : git('merge-base', value('base') || 'origin/main', 'HEAD').trim();
const to = range ? [range.split('..')[1] || 'HEAD'] : [];
const files = git('diff', '--name-only', from, ...to)
  .split('\n')
  .concat(
    range ? [] : git('ls-files', '--others', '--exclude-standard').split('\n')
  )
  .filter(Boolean);
if (!files.length && !has('only') && !has('all')) {
  console.log('Nothing changed.');
  process.exit(0);
}
const is = (re) => files.some((f) => re.test(f));
const web = is(
  /^(src\/(?!tests)|reskin|public|vendor|manual|app\.html|vite\.config|package(-lock)?\.json)/
);
const shell = is(/^desktop\/(?!bench|tests|scripts)/);

// Which app checks, and why
const why = new Map();
const add = (list, reason) => {
  for (const b of list) if (!why.has(b)) why.set(b, reason);
};
const only = names('only');
if (only.length) add(only, 'asked for');
else if (has('all')) add(benches, 'every check');
else {
  add(names('also'), 'asked for');
  for (const f of files) {
    const own = /^desktop\/bench\/check-(.+)\.mjs$/.exec(f)?.[1];
    if (own) add([own], 'the check itself changed');
    for (const [re, list] of FILES) if (re.test(f)) add(list, f);
    if (!BIG.test(f)) continue;
    const lines = git('diff', '-U0', from, ...to, '--', f)
      .split('\n')
      .filter((l) => /^[-+@](?![-+])/.test(l))
      .join('\n');
    for (const [re, list] of WORDS) {
      const m = re.exec(lines);
      if (m) add(list, `${f} ("${m[0]}")`);
    }
  }
  if (web || shell || is(/^desktop\/bench\/harness/))
    add(SMOKE, 'the app changed');
}
// (tools whose own files changed; none: every tool)
const toolFiles = files
  .map(
    (f) =>
      /^src\/acro\/tools\/(?:specs|custom)\/([\w-]+)\.ts$/.exec(f)?.[1] ??
      /^src\/(?:pages|js\/logic)\/([\w-]+?)(?:-page)?\.(?:html|ts)$/.exec(
        f
      )?.[1]
  )
  .filter((n) => n && existsSync(join(ROOT, 'src', 'pages', `${n}.html`)));
const allTools =
  is(/^src\/acro\/tools\/[\w-]+\.ts$|^src\/js\/utils|^src\/reskin\/engine/) ||
  !toolFiles.length;

const out = resolve(
  value('out') ||
    (process.env.BENCH_TMP
      ? join(process.env.BENCH_TMP, 'paperwing-verify')
      : CACHE)
);
const temp = join(process.env.BENCH_TMP || out, 'verify-tmp');
const SAMPLE = join(ROOT, 'src', 'tests', 'fixtures', 'sample.pdf');
const LONG_PDF = join(temp, 'long.pdf');
const benchArgs = {
  view: [LONG_PDF],
  engine: [SAMPLE],
  signatures: [SAMPLE],
  results: [SAMPLE],
  tools: [join(out, 'tools'), ...(allTools ? [] : [...new Set(toolFiles)])],
  'ui-sweep': ['--ci'],
};

const unchecked = [];
const run = [];
for (const [b, reason] of why) {
  if (!benches.includes(b)) unchecked.push(`${b}: no such check in this code`);
  else if (NEEDS[b] && !process.env[NEEDS[b]])
    unchecked.push(`${b}: needs ${NEEDS[b]}`);
  else if (!has('quick')) run.push([b, reason]);
}
if (!only.length) {
  if (is(/^desktop\/(electron-builder|package|native|build|[\w-]+\.cjs)/))
    unchecked.push('the packaged app and its installer (only a test build is)');
  if (is(/^relay\//)) unchecked.push('the live relay (nothing is deployed)');
  if (is(/print/)) unchecked.push('a page coming out of a real printer');
  if (is(/update/i)) unchecked.push('installing a real update');
}
if (!only.length)
  for (const [f, reason] of Object.entries(SKIPPED_TESTS))
    unchecked.push(`${f}: ${reason}`);
const others = { win32: 'macOS and Linux', darwin: 'Windows and Linux' };
unchecked.push(
  `${others[process.platform] ?? 'Windows and macOS'}: this ran on ` +
    `${process.platform} only, the pull request's CI covers the others`
);

// Code checks, all at once
const lintable = files.filter(
  (f) => /\.(ts|js|mjs|cjs)$/.test(f) && existsSync(join(ROOT, f))
);
const pretty = files.filter(
  (f) =>
    /\.(ts|js|mjs|cjs|css|json|md|html)$/.test(f) && existsSync(join(ROOT, f))
);
const bin = (...p) => join(ROOT, 'node_modules', ...p);
const node = process.execPath;
const code = only.length
  ? []
  : [
      ['types', ROOT, node, bin('typescript', 'bin', 'tsc'), '--noEmit'],
      [
        'unit tests',
        ROOT,
        node,
        bin('vitest', 'vitest.mjs'),
        'run',
        '--testTimeout=40000',
        ...Object.keys(SKIPPED_TESTS).flatMap((f) => ['--exclude', f]),
      ],
      [
        'desktop tests',
        DESKTOP,
        node,
        '--test',
        ...readdirSync(join(DESKTOP, 'tests'))
          .filter((f) => f.endsWith('.test.mjs') && !/^e2e|real/.test(f))
          .map((f) => `tests/${f}`),
      ],
      ...(lintable.length
        ? [['lint', ROOT, node, bin('eslint', 'bin', 'eslint.js'), ...lintable]]
        : []),
      ...(pretty.length
        ? [
            [
              'format',
              ROOT,
              node,
              bin('prettier', 'bin', 'prettier.cjs'),
              '--check',
              // (Windows checkouts have CRLF line ends)
              '--end-of-line',
              'auto',
              ...pretty,
            ],
          ]
        : []),
    ];
// (the interface in a browser, served from dist)
const e2e = web && !only.length;
const build = !has('no-build') && (run.length > 0 || e2e);

console.log(
  `${files.length} files changed since ${range ? from : from.slice(0, 12)}`
);
console.log(`Code: ${code.map(([n]) => n).join(', ') || '(none)'}`);
console.log(`End-to-end tests: ${e2e ? 'yes' : 'no'}`);
console.log(`Build: ${build ? 'yes' : 'no'}`);
console.log(`App checks (${run.length}):`);
for (const [b, reason] of run)
  console.log(
    `  ${b}${b === 'tools' && !allTools ? ` ${toolFiles.join(' ')}` : ''}  ← ${reason}`
  );
if (has('plan')) {
  console.log("Can't be checked here:");
  for (const u of unchecked) console.log(`  ${u}`);
  process.exit(0);
}

// One run at a time in a checkout: a second one would build dist/ again under
// the first one's app checks
const lock = join(
  CACHE,
  `${createHash('sha256').update(ROOT).digest('hex').slice(0, 12)}.lock`
);
mkdirSync(CACHE, { recursive: true });
try {
  const pid = Number(readFileSync(lock, 'utf8'));
  process.kill(pid, 0); // (throws when it isn't running anymore)
  console.error(`Already verifying this checkout (process ${pid}).`);
  process.exit(2);
} catch {
  // none running
}
writeFileSync(lock, String(process.pid));
process.on('exit', () => rmSync(lock, { force: true }));

mkdirSync(out, { recursive: true });
mkdirSync(temp, { recursive: true });
const env = { ...process.env, TEMP: temp, TMP: temp, TMPDIR: temp };
const results = [];
const slug = (s) => s.replace(/\W+/g, '-');

/** Runs one command, its output in a file; true when it passed */
function step(name, cwd, command, list, lane = 0, again = false) {
  const log = join(out, `${slug(name)}${again ? '-again' : ''}.txt`);
  const fd = openSync(log, 'w');
  const own = join(temp, `lane${lane}`);
  mkdirSync(own, { recursive: true });
  const t = Date.now();
  return new Promise((done) => {
    const child = spawn(command, list, {
      cwd,
      env: { ...env, BENCH_TMP: own },
      stdio: ['ignore', fd, fd],
    });
    const timer = setTimeout(() => child.kill(), 45 * 60000);
    child.on('exit', (status) => {
      clearTimeout(timer);
      closeSync(fd);
      const text = readFileSync(log, 'utf8');
      const failed = text
        .split('\n')
        .filter((l) =>
          /^\s*(FAIL\b|✗|✖|×|not ok\b)|error TS\d|^\[warn\]/.test(l)
        );
      const ok = status === 0;
      results.push({ name, ok, again, failed: failed.slice(0, 8), log });
      console.log(
        `${ok ? 'ok  ' : 'FAIL'} ${name}${again ? ' (again, alone)' : ''} ` +
          `(${Math.round((Date.now() - t) / 1000)} s)`
      );
      done(ok);
    });
  });
}
const bench = (b, lane, again) =>
  step(
    b,
    DESKTOP,
    node,
    [`bench/check-${b}.mjs`, ...(benchArgs[b] ?? [])],
    lane,
    again
  );

// (the build first: the type check and the tests read what it makes)
let built = true;
if (build)
  built = await step('build', DESKTOP, node, ['scripts/build-web.mjs']);
await Promise.all(code.map(([n, cwd, c, ...a]) => step(n, cwd, c, a)));
// (some unit tests time out while everything else runs beside them)
const unit = code.find(([n]) => n === 'unit tests');
if (unit && !results.find((r) => r.name === 'unit tests')?.ok) {
  const text = readFileSync(join(out, 'unit-tests.txt'), 'utf8');
  const failed = [...text.matchAll(/FAIL\S*\s+\S*?(src\/\S+\.test\.ts)/g)];
  const [name, cwd, c, ...a] = unit;
  if (failed.length)
    await step(
      name,
      cwd,
      c,
      [...a, ...new Set(failed.map((m) => m[1]))],
      0,
      true
    );
}
if (built && e2e) {
  const port = await new Promise((done) => {
    const s = createServer().listen(0, () => {
      const { port } = s.address();
      s.close(() => done(port));
    });
  });
  const vite = bin('vite', 'bin', 'vite.js');
  const server = spawn(
    node,
    [vite, 'preview', '--port', String(port), '--strictPort'],
    { cwd: ROOT, env, stdio: 'ignore' }
  );
  env.PAPERWING_URL = `http://localhost:${port}`;
  for (let i = 0; i < 60; i++) {
    if (
      await fetch(env.PAPERWING_URL).then(
        () => true,
        () => false
      )
    )
      break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const list = ['--test', '--test-concurrency=1', 'tests/e2e.test.mjs'];
  if (!(await step('end-to-end tests', DESKTOP, node, list)))
    await step('end-to-end tests', DESKTOP, node, list, 0, true);
  server.kill();
}
if (!built) unchecked.push('the app: it was not built, so no app check ran');
else if (run.length) {
  if (run.some(([b]) => b === 'view') && !existsSync(LONG_PDF))
    execFileSync(node, ['bench/make-fixture.mjs', LONG_PDF, '60'], {
      cwd: DESKTOP,
      stdio: 'ignore',
    });
  const rank = (b) => (LONG.includes(b) ? LONG.indexOf(b) : LONG.length);
  const list = run.map(([b]) => b);
  const queue = list
    .filter((b) => !ALONE.has(b))
    .sort((a, b) => rank(a) - rank(b));
  const failed = [];
  await Promise.all(
    Array.from({ length: Number(value('lanes')) || 2 }, async (_, lane) => {
      while (queue.length) {
        const b = queue.shift();
        if (!(await bench(b, lane))) failed.push(b);
      }
    })
  );
  for (const b of list.filter((x) => ALONE.has(x)))
    if (!(await bench(b, 1))) failed.push(b);
  for (const b of failed) await bench(b, 1, true);
}

// The report
const last = new Map(results.map((r) => [r.name, r]));
const passed = [...last.values()].filter((r) => r.ok);
const bad = [...last.values()].filter((r) => !r.ok);
const flaky = passed.filter((r) => r.again).map((r) => r.name);
const report = [
  `PASSED (${passed.length}): ${passed.map((r) => r.name).join(', ')}`,
  ...(flaky.length
    ? [`PASSED ONLY WHEN RUN AGAIN, ALONE: ${flaky.join(', ')}`]
    : []),
  `FAILED (${bad.length})${bad.length ? ':' : ''}`,
  ...bad.flatMap((r) => [
    `  ${r.name} (${r.log})`,
    ...r.failed.map((l) => `    ${l.trim().slice(0, 240)}`),
  ]),
  `NOT CHECKED (${unchecked.length}):`,
  ...unchecked.map((u) => `  ${u}`),
].join('\n');
writeFileSync(join(out, 'summary.txt'), report + '\n');
console.log(`\n${report}`);
process.exit(bad.length ? 1 : 0);
