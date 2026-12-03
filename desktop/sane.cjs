/**
 * Scanners on Linux through SANE (#66): the system's own scanimage (the
 * sane-utils package), as one more backend of scan.cjs. Every scanner SANE
 * has a driver for is offered: USB ones above all (network scanners are
 * reached through escl.cjs already, so SANE's eSCL/AirScan entries are left
 * out, and so are webcams).
 *
 * - list: scanimage -f (one line per device)
 * - caps: scanimage -d <device> -A (the device's options), read for its
 *   sources, colour modes, resolutions and scan area
 * - scan / preview: scanimage --batch, one PNG per page in our folder;
 *   --batch-print names each page as it's written. Cancel is what Ctrl+C
 *   does to scanimage (SIGINT: it stops the scanner cleanly)
 *
 * PAPERWING_SANE_TEST=1 also offers SANE's own test scanner ("test:0"; it
 * must be enabled in /etc/sane.d/dll.conf), so CI can scan for real.
 */
'use strict';

const fsp = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

const MM_PER_INCH = 25.4;
/** Listing can take a while: SANE's backends look on the network too */
const LIST_TIMEOUT_MS = 45000;
const CAPS_TIMEOUT_MS = 30000;
/** A page that doesn't come in this long: the scanner stopped answering */
const PAGE_TIMEOUT_MS = 180000;
const CANCEL_KILL_MS = 10000;

/** Devices left out: network scanners (escl.cjs has them) and cameras */
const SKIP = /^(airscan|escl|v4l|video|gphoto2|pnm):/i;

/**
 * scanimage run from inside an AppImage must use the system's libraries,
 * not ones the AppImage put first on the library path
 */
function systemEnv(env = process.env) {
  const out = { ...env, LC_ALL: 'C' };
  const appDir = env.APPDIR;
  if (appDir && env.LD_LIBRARY_PATH) {
    const kept = env.LD_LIBRARY_PATH.split(':').filter(
      (p) => p && !p.startsWith(appDir)
    );
    if (kept.length) out.LD_LIBRARY_PATH = kept.join(':');
    else delete out.LD_LIBRARY_PATH;
  }
  return out;
}

/** scanimage -f lines: device \t vendor \t model \t type */
function parseList(text, { includeTest = false } = {}) {
  const seen = new Set();
  const scanners = [];
  for (const line of String(text).split(/\r?\n/)) {
    const [id, vendor = '', model = '', type = ''] = line.split('\t');
    if (!id || !id.includes(':') || seen.has(id)) continue;
    if (SKIP.test(id)) continue;
    if (/^test:/i.test(id) && !includeTest) continue;
    seen.add(id);
    const backend = id.slice(0, id.indexOf(':')).toLowerCase();
    const connection =
      /^net:/i.test(id) || /\bnet(work)?\b/i.test(type)
        ? 'network'
        : /usb/i.test(id) || /^[a-z0-9_]+:libusb:/i.test(id)
          ? 'usb'
          : backend === 'test'
            ? 'unknown'
            : 'usb';
    const make = vendor.trim();
    const mdl = model.trim();
    scanners.push({
      id,
      name: [make, mdl].filter(Boolean).join(' ') || id,
      make,
      model: mdl,
      connection,
    });
  }
  return scanners;
}

/** "75|150|300dpi", "50..1200dpi (in steps of 1)", "auto||75|150dpi" */
function parseValues(raw) {
  // ("auto|0..216mm": the scanner can also choose for itself)
  const spec = String(raw)
    .trim()
    .replace(/^auto\|+/i, '');
  const range =
    /^(-?[\d.]+)\.\.(-?[\d.]+)\s*([a-z%]*)(?:\s*\(in steps of ([\d.]+)\))?/i.exec(
      spec
    );
  if (range)
    return {
      range: {
        min: Number(range[1]),
        max: Number(range[2]),
        step: range[4] ? Number(range[4]) : 1,
      },
      unit: range[3] ?? '',
    };
  const m = /^(.*?)(dpi|mm|%|)$/i.exec(spec.trim());
  const items = (m ? m[1] : spec)
    .split('|')
    .map((v) => v.trim().replace(/^"(.*)"$/, '$1'))
    .filter((v) => v && v !== 'auto');
  return { list: items, unit: m ? m[2] : '' };
}

/**
 * The options scanimage -A prints, as { name: { spec, current } }:
 *   "    --resolution 75|150|300dpi [300]" → resolution
 *   "    -x 0..215.9mm [215.9]" → x
 * Inactive options are left out.
 */
function parseOptions(text) {
  const options = {};
  for (const line of String(text).split(/\r?\n/)) {
    const m =
      /^\s+(?:--([a-z0-9-]+)|-([a-z]))(?:\[=\(([^)]*)\)\])?(?:\s+(.+?))?\s+\[(.*)\]\s*$/i.exec(
        line
      );
    if (!m) continue;
    const name = m[1] ?? m[2];
    const current = m[5];
    if (current === 'inactive') continue;
    options[name] = { spec: (m[3] ?? m[4] ?? '').trim(), current };
  }
  return options;
}

/** A SANE colour mode's name, as ours (null: one we don't offer) */
function colorOf(mode) {
  if (/colou?r|rgb/i.test(mode)) return 'color';
  if (/gr[ae]y/i.test(mode)) return 'gray';
  if (/lineart|binary|black|b&w|halftone|monochrome/i.test(mode)) return 'bw';
  return null;
}

/** A SANE source's name, as ours */
function sourceOf(name) {
  if (/adf|feeder|document|duplex/i.test(name)) return 'feeder';
  if (/flatbed|platen|normal/i.test(name)) return 'flatbed';
  return null;
}

/** The device's capabilities (the scanner contract's caps message) */
function capsFrom(text) {
  const o = parseOptions(text);
  const res = o.resolution ?? o['x-resolution'];
  let resolutions = [150, 200, 300, 600];
  if (res) {
    const v = parseValues(res.spec);
    if (v.range)
      resolutions = {
        min: v.range.min,
        max: v.range.max,
        step: v.range.step,
        default: Number(res.current) || undefined,
      };
    else {
      const list = v.list.map(Number).filter((n) => Number.isInteger(n));
      if (list.length) resolutions = list;
    }
  }
  const modes = o.mode ? (parseValues(o.mode.spec).list ?? []) : [];
  const colors = [...new Set(modes.map(colorOf).filter(Boolean))];
  const sourceNames = o.source ? (parseValues(o.source.spec).list ?? []) : [];
  const sources = new Map();
  for (const n of sourceNames) {
    const id = sourceOf(n);
    if (!id) continue;
    const s = sources.get(id) ?? { id, names: [], duplex: false };
    s.names.push(n);
    if (/duplex/i.test(n)) s.duplex = true;
    sources.set(id, s);
  }
  // (a device with no source option is a flatbed)
  if (!sources.size)
    sources.set('flatbed', { id: 'flatbed', names: [], duplex: false });
  const maxOf = (k) => {
    const v = o[k] ? parseValues(o[k].spec) : null;
    if (!v?.range || v.range.max <= 0) return undefined;
    return v.unit === 'mm' || !v.unit ? v.range.max / MM_PER_INCH : undefined;
  };
  const maxWidth = maxOf('x');
  const maxHeight = maxOf('y');
  return {
    type: 'caps',
    sources: [...sources.values()].map((s) => ({
      id: s.id,
      duplex: s.duplex,
      resolutions,
      colors: colors.length ? colors : ['color', 'gray', 'bw'],
      ...(maxWidth ? { maxWidth } : {}),
      ...(maxHeight ? { maxHeight } : {}),
      canPreview: s.id === 'flatbed',
    })),
    // Kept to build the scan command: SANE's own names for things
    sane: {
      modes,
      sources: Object.fromEntries(
        [...sources.values()].map((s) => [s.id, s.names])
      ),
      area: !!(o.l && o.t && o.x && o.y),
    },
  };
}

/** scanimage's arguments for a scan (or a preview) with our options */
function scanArgs(device, sane, options, outDir, preview = false) {
  const args = ['-d', device, '--format=png'];
  const dpi = preview ? Math.min(options.dpi ?? 75, 75) : options.dpi;
  if (dpi) args.push(`--resolution=${dpi}`);
  const mode =
    (sane.modes ?? []).find(
      (m) => colorOf(m) === (preview ? 'color' : options.color)
    ) ?? (sane.modes ?? []).find((m) => colorOf(m) === options.color);
  if (mode) args.push(`--mode=${mode}`);
  const source = preview ? 'flatbed' : options.source;
  const names = sane.sources?.[source] ?? [];
  const name =
    source === 'feeder'
      ? (names.find((n) => /duplex/i.test(n) === !!options.duplex) ?? names[0])
      : names[0];
  if (name) args.push(`--source=${name}`);
  const mm = (inch) => (inch * MM_PER_INCH).toFixed(2);
  const area =
    !preview && options.area
      ? options.area
      : !preview && options.paper && options.paper !== 'auto'
        ? {
            x: 0,
            y: 0,
            width: options.paper.width,
            height: options.paper.height,
          }
        : null;
  if (area && sane.area)
    args.push(
      '-l',
      mm(area.x),
      '-t',
      mm(area.y),
      '-x',
      mm(area.width),
      '-y',
      mm(area.height)
    );
  args.push(`--batch=${path.join(outDir, 'page-%04d.png')}`, '--batch-print');
  if (source !== 'feeder') args.push('--batch-count=1');
  return args;
}

/** What scanimage said went wrong, as one of the contract's codes */
function errorOf(stderr, pages = 0) {
  const s = String(stderr);
  if (/jam/i.test(s)) return 'paper-jam';
  if (/cover (is )?open/i.test(s)) return 'cover-open';
  if (/out of documents|no more documents|feeder (is )?empty/i.test(s))
    return pages ? null : 'feeder-empty';
  if (/device busy/i.test(s)) return 'busy';
  if (/invalid argument/i.test(s)) return 'unsupported';
  if (
    /open of device|error during device i\/o|no such device|not found/i.test(s)
  )
    return 'offline';
  return 'failed';
}

/** A PNG's size in pixels, from its header */
async function pngSize(file) {
  const fh = await fsp.open(file, 'r');
  try {
    const b = Buffer.alloc(24);
    await fh.read(b, 0, 24, 0);
    if (b.toString('latin1', 1, 4) !== 'PNG') return null;
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  } finally {
    await fh.close();
  }
}

function saneBackend({
  command = 'scanimage',
  spawnProcess = spawn,
  env = process.env,
  cancelKillMs = CANCEL_KILL_MS,
} = {}) {
  const includeTest = env.PAPERWING_SANE_TEST === '1';
  /** device -> the caps it last gave (SANE's names, for the scan) */
  const known = new Map();

  /** Runs scanimage to the end: { code, stdout, stderr } or spawnError */
  function run(args, timeoutMs) {
    return new Promise((resolve) => {
      let child;
      try {
        child = spawnProcess(command, args, {
          env: systemEnv(env),
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      } catch (err) {
        resolve({ spawnError: err });
        return;
      }
      let stdout = '';
      let stderr = '';
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        child.kill('SIGKILL');
      }, timeoutMs);
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', (d) => (stdout += d));
      child.stderr?.on('data', (d) => (stderr = (stderr + d).slice(-8000)));
      child.on('error', (err) => {
        clearTimeout(timer);
        resolve({ spawnError: err });
      });
      child.on('close', (code) => {
        clearTimeout(timer);
        resolve({ code, stdout, stderr, timedOut });
      });
    });
  }

  const missing = (r) =>
    r.spawnError?.code === 'ENOENT'
      ? {
          ok: false,
          error: 'unsupported',
          message:
            'Scanning on Linux needs SANE: install the sane-utils package (scanimage)',
        }
      : null;

  return {
    async list() {
      const r = await run(['-f', '%d\t%v\t%m\t%t%n'], LIST_TIMEOUT_MS);
      if (r.spawnError)
        return (
          missing(r) ?? {
            ok: false,
            error: 'blocked',
            message: String(r.spawnError?.message ?? r.spawnError),
          }
        );
      if (r.timedOut)
        return {
          ok: false,
          error: 'failed',
          message: 'Looking for scanners took too long',
        };
      return {
        ok: true,
        found: parseList(r.stdout, { includeTest }).map((s) => ({
          driver: 'sane',
          scanner: s,
        })),
      };
    },
    async caps(id) {
      const r = await run(['-d', id, '-A'], CAPS_TIMEOUT_MS);
      if (r.spawnError) return missing(r) ?? { ok: false, error: 'blocked' };
      if (r.code !== 0 && !/--/.test(r.stdout))
        return {
          ok: false,
          error: errorOf(r.stderr),
          message: r.stderr.trim().slice(-300),
        };
      const caps = capsFrom(r.stdout);
      known.set(id, caps.sane);
      return { ok: true, msg: caps };
    },
    start(cmd, id, outDir, options, onEvent) {
      const preview = cmd === 'preview';
      let child;
      let pages = 0;
      let stderr = '';
      let cancelled = false;
      let silent = false;
      let killTimer = null;
      let pageTimer = null;
      const done = (async () => {
        let sane = known.get(id);
        if (!sane) {
          const c = await this.caps(id);
          if (!c.ok) {
            onEvent({ type: 'error', code: c.error, message: c.message });
            return { exitCode: 1 };
          }
          sane = c.msg.sane;
        }
        if (cancelled) {
          onEvent({ type: 'done', pages: 0, cancelled: true });
          return { exitCode: 0 };
        }
        const duplex =
          !preview && options.source === 'feeder' && !!options.duplex;
        return new Promise((resolve) => {
          try {
            child = spawnProcess(
              command,
              scanArgs(id, sane, options, outDir, preview),
              {
                env: systemEnv(env),
                stdio: ['ignore', 'pipe', 'pipe'],
              }
            );
          } catch (err) {
            resolve({ error: 'blocked', message: String(err?.message ?? err) });
            return;
          }
          const arm = () => {
            clearTimeout(pageTimer);
            pageTimer = setTimeout(() => {
              silent = true;
              child.kill('SIGINT');
              killTimer = setTimeout(() => child.kill('SIGKILL'), cancelKillMs);
            }, PAGE_TIMEOUT_MS);
          };
          arm();
          onEvent({
            type: 'status',
            message: preview ? 'Previewing…' : 'Scanning…',
          });
          let buffer = '';
          let pending = Promise.resolve();
          child.stdout.setEncoding('utf8');
          child.stdout.on('data', (chunk) => {
            buffer += chunk;
            let nl;
            while ((nl = buffer.indexOf('\n')) >= 0) {
              const file = buffer.slice(0, nl).trim();
              buffer = buffer.slice(nl + 1);
              if (!file) continue;
              arm();
              const side = duplex && pages % 2 === 1 ? 'back' : 'front';
              pages++;
              pending = pending.then(async () => {
                const size = await pngSize(file).catch(() => null);
                onEvent({
                  type: 'page',
                  file: path.basename(file),
                  dpi: preview ? Math.min(options.dpi ?? 75, 75) : options.dpi,
                  ...(size ?? {}),
                  side,
                });
              });
            }
          });
          child.stderr.on('data', (d) => (stderr = (stderr + d).slice(-8000)));
          child.on('error', (err) => {
            clearTimeout(pageTimer);
            resolve({ error: 'blocked', message: String(err?.message ?? err) });
          });
          child.on('close', async (code) => {
            clearTimeout(pageTimer);
            clearTimeout(killTimer);
            await pending;
            if (silent) {
              resolve({
                error: 'offline',
                message: 'The scanner stopped responding',
              });
              return;
            }
            if (cancelled) {
              onEvent({ type: 'done', pages, cancelled: true });
              resolve({ exitCode: 0 });
              return;
            }
            const problem = code === 0 && pages ? null : errorOf(stderr, pages);
            if (problem)
              onEvent({
                type: 'error',
                code: problem,
                message:
                  stderr
                    .trim()
                    .split('\n')
                    .pop()
                    ?.replace(/^scanimage:\s*/, '') ?? '',
              });
            else onEvent({ type: 'done', pages });
            resolve({ exitCode: problem ? 1 : 0 });
          });
        });
      })();
      return {
        cancel() {
          cancelled = true;
          if (!child) return;
          try {
            child.kill('SIGINT');
          } catch {
            /* gone already */
          }
          clearTimeout(killTimer);
          killTimer = setTimeout(() => child.kill('SIGKILL'), cancelKillMs);
        },
        done,
      };
    },
  };
}

module.exports = {
  saneBackend,
  parseList,
  parseOptions,
  parseValues,
  capsFrom,
  scanArgs,
  errorOf,
  systemEnv,
};
