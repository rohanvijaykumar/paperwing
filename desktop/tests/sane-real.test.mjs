// Scanning for real through the system's SANE, with SANE's own test scanner
// (test:0): what Linux CI runs (SANE_REAL=1, sane-utils installed and the
// test backend enabled in /etc/sane.d/dll.conf). Skipped anywhere else.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { createScanning } = require('../scan.cjs');
const real = process.env.SANE_REAL === '1';

test(
  'SANE’s test scanner: listed, its caps, a flatbed page and five feeder pages',
  { skip: !real },
  async (t) => {
    const dir = mkdtempSync(
      join(process.env.BENCH_TMP || tmpdir(), 'pw-sane-real-')
    );
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const s = createScanning({
      platform: 'linux',
      tempDir: dir,
      env: { ...process.env, PAPERWING_SANE_TEST: '1' },
    });
    const list = await s.list();
    assert.equal(list.ok, true, JSON.stringify(list));
    const dev = list.scanners
      .flatMap((x) => x.devices)
      .find((d) => d.id.startsWith('sane:test:'));
    assert.ok(dev, JSON.stringify(list));
    const caps = await s.capabilities(dev.id);
    assert.equal(caps.ok, true, JSON.stringify(caps));
    assert.ok(caps.caps.sources.some((x) => x.id === 'feeder'));

    const flat = [];
    const r1 = await s.scan(
      dev.id,
      { source: 'flatbed', color: 'color', dpi: 75 },
      (data, info) => flat.push({ bytes: data.length, ...info })
    );
    assert.equal(r1.ok, true, JSON.stringify(r1));
    assert.equal(flat.length, 1);
    assert.equal(flat[0].mime, 'image/png');
    assert.ok(flat[0].width > 0 && flat[0].height > 0, JSON.stringify(flat[0]));

    // (the test scanner's feeder holds 10 sheets; a scan stops at 5 here)
    const feed = [];
    let cancelled = false;
    const r2 = await s.scan(
      dev.id,
      { source: 'feeder', color: 'gray', dpi: 50 },
      (data, info) => {
        feed.push(info);
        if (feed.length === 5 && !cancelled) {
          cancelled = true;
          s.cancel();
        }
      }
    );
    assert.ok(r2.ok || r2.cancelled, JSON.stringify(r2));
    assert.ok(feed.length >= 5, String(feed.length));
    console.log(
      `flatbed ${flat[0].width}×${flat[0].height}; feeder ${feed.length} pages`
    );
  }
);
