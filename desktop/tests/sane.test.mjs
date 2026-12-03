// Linux scanning through SANE (sane.cjs): scanimage's device list and
// options as real drivers print them (SANE's test scanner, pixma, hpaio,
// epson2, brother), the scan command built from the dialog's options, and a
// scan run against a stand-in scanimage (pages, two-sided, cancel, errors)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  saneBackend,
  parseList,
  parseOptions,
  capsFrom,
  scanArgs,
  errorOf,
  systemEnv,
} = require('../sane.cjs');
const { createScanning } = require('../scan.cjs');

const TMP = process.env.BENCH_TMP || tmpdir();

const TEST_A = `All options specific to device \`test:0':
  Scan Mode:
    --mode Gray|Color [Gray]
        Selects the scan mode (e.g., lineart, monochrome, or color).
    --depth 1|8|16 [8]
        Number of bits per sample, typical values are 1 for "line-art" and 8
        for multibit scans.
    --hand-scanner[=(yes|no)] [no]
        Simulate a hand-scanner.
    --three-pass[=(yes|no)] [inactive]
        Simulate a three-pass scanner.
    --resolution 1..1200dpi (in steps of 1) [50]
        Sets the resolution of the scanned image.
    --source Flatbed|Automatic Document Feeder|Automatic Document Feeder Duplex [Flatbed]
        If Automatic Document Feeder is selected, the feeder will be 'empty'
        after 10 scans.
  Geometry:
    -l 0..200mm [0]
        Top-left x position of scan area.
    -t 0..200mm [0]
        Top-left y position of scan area.
    -x 0..200mm [80]
        Width of scan-area.
    -y 0..200mm [100]
        Height of scan-area.
`;

const PIXMA_A = `All options specific to device \`pixma:04A9176D_3EDF5C':
  Scan mode:
    --resolution auto||75|150|300|600|1200dpi [75]
        Sets the resolution of the scanned image.
    --mode auto|Color|Gray|Lineart [Color]
        Selects the scan mode (e.g., lineart, monochrome, or color).
    --source Flatbed|Automatic Document Feeder|ADF Duplex [Flatbed]
        Selects the scan source (such as a document-feeder).
  Geometry:
    -l auto|0..216.069mm [0]
    -t auto|0..297.011mm [0]
    -x auto|0..216.069mm [216.069]
    -y auto|0..297.011mm [297.011]
`;

const HPAIO_A = `All options specific to device \`hpaio:/usb/Deskjet_3050_J610_series?serial=CN0BI2C0JN05KR':
  Scan mode:
    --mode Lineart|Gray|Color [Lineart]
    --resolution 75|100|150|200|300|600|1200dpi [75]
    --source Flatbed|ADF|Duplex [Flatbed]
  Geometry:
    -l 0..215.9mm [0]
    -t 0..381mm [0]
    -x 0..215.9mm [215.9]
    -y 0..381mm [381]
`;

const BROTHER_A = `All options specific to device \`brother4:bus3;dev1':
  Mode:
    --mode "Black & White"|"Gray[Error Diffusion]"|"True Gray"|"24bit Color[Fast]" [24bit Color[Fast]]
    --resolution 100|150|200|300|400|600|1200|2400|4800|9600dpi [200]
    --source FlatBed|"Automatic Document Feeder(left aligned)"|"Automatic Document Feeder(centrally aligned)" [Automatic Document Feeder(left aligned)]
    --brightness -50..50% (in steps of 1) [inactive]
  Geometry:
    -l 0..215.9mm (in steps of 0.0999908) [0]
    -t 0..355.6mm (in steps of 0.0999908) [0]
    -x 0..215.9mm (in steps of 0.0999908) [215.88]
    -y 0..355.6mm (in steps of 0.0999908) [355.567]
`;

test('the device list: USB scanners kept; network (eSCL) entries, cameras and the test scanner left out', () => {
  const out = [
    'pixma:04A9176D_3EDF5C\tCANON\tCanon PIXMA MG3600 Series\tmultifunction peripheral',
    'hpaio:/usb/Deskjet_3050?serial=CN0B\tHewlett-Packard\tDeskjet_3050\tall-in-one',
    'airscan:e0:HP Smart Tank 610\teSCL\tHP Smart Tank 610\tip=192.168.1.20',
    'escl:http://192.168.1.20:8080\tHP\tSmart Tank\tflatbed scanner',
    'v4l:/dev/video0\tNoname\tIntegrated Camera\tvirtual device',
    'test:0\tNoname\tfrontend-tester\tvirtual device',
    'net:192.168.1.9:epson2:libusb:001:004\tEpson\tPerfection V39\tflatbed scanner',
    'pixma:04A9176D_3EDF5C\tCANON\tCanon PIXMA MG3600 Series\tmultifunction peripheral',
    '',
  ].join('\n');
  const list = parseList(out);
  assert.deepEqual(
    list.map((s) => [s.id, s.name, s.connection]),
    [
      ['pixma:04A9176D_3EDF5C', 'CANON Canon PIXMA MG3600 Series', 'usb'],
      [
        'hpaio:/usb/Deskjet_3050?serial=CN0B',
        'Hewlett-Packard Deskjet_3050',
        'usb',
      ],
      [
        'net:192.168.1.9:epson2:libusb:001:004',
        'Epson Perfection V39',
        'network',
      ],
    ]
  );
  assert.ok(
    parseList(out, { includeTest: true }).some((s) => s.id === 'test:0')
  );
});

test("options: values, ranges, inactive ones left out, booleans don't break it", () => {
  const o = parseOptions(TEST_A);
  assert.equal(o.resolution.spec, '1..1200dpi (in steps of 1)');
  assert.equal(o.resolution.current, '50');
  assert.equal(o['three-pass'], undefined);
  assert.equal(o['hand-scanner'].current, 'no');
  assert.equal(o.x.current, '80');
  assert.equal(parseOptions(BROTHER_A).brightness, undefined);
});

test("caps: SANE's test scanner (a range of resolutions, two-sided feeder)", () => {
  const c = capsFrom(TEST_A);
  assert.deepEqual(
    c.sources.map((s) => [s.id, s.duplex, s.canPreview]),
    [
      ['flatbed', false, true],
      ['feeder', true, false],
    ]
  );
  assert.deepEqual(c.sources[0].resolutions, {
    min: 1,
    max: 1200,
    step: 1,
    default: 50,
  });
  assert.deepEqual(c.sources[0].colors, ['gray', 'color']);
  assert.ok(Math.abs(c.sources[0].maxWidth - 200 / 25.4) < 1e-9);
  assert.deepEqual(c.sane.sources.feeder, [
    'Automatic Document Feeder',
    'Automatic Document Feeder Duplex',
  ]);
  assert.equal(c.sane.area, true);
});

test('caps: pixma ("auto|" in front), hpaio ("Duplex" alone), brother (quoted names)', () => {
  const p = capsFrom(PIXMA_A);
  assert.deepEqual(p.sources[0].resolutions, [75, 150, 300, 600, 1200]);
  assert.deepEqual(p.sources[0].colors, ['color', 'gray', 'bw']);
  assert.ok(Math.abs(p.sources[0].maxHeight - 297.011 / 25.4) < 1e-9);
  assert.equal(p.sources.find((s) => s.id === 'feeder').duplex, true);

  const h = capsFrom(HPAIO_A);
  assert.deepEqual(h.sane.sources, {
    flatbed: ['Flatbed'],
    feeder: ['ADF', 'Duplex'],
  });
  assert.equal(h.sources.find((s) => s.id === 'feeder').duplex, true);

  const b = capsFrom(BROTHER_A);
  assert.deepEqual(b.sane.modes, [
    'Black & White',
    'Gray[Error Diffusion]',
    'True Gray',
    '24bit Color[Fast]',
  ]);
  assert.deepEqual(b.sources[0].colors, ['bw', 'gray', 'color']);
  assert.deepEqual(b.sane.sources.feeder, [
    'Automatic Document Feeder(left aligned)',
    'Automatic Document Feeder(centrally aligned)',
  ]);
  assert.equal(b.sources.find((s) => s.id === 'feeder').duplex, false);
});

test('the scan command: SANE’s own names, the area in mm, a page per file', () => {
  const sane = capsFrom(PIXMA_A).sane;
  assert.deepEqual(
    scanArgs(
      'pixma:04A9176D_3EDF5C',
      sane,
      {
        source: 'flatbed',
        color: 'gray',
        dpi: 300,
        area: { x: 1, y: 0.5, width: 4, height: 6 },
      },
      '/tmp/s'
    ),
    [
      '-d',
      'pixma:04A9176D_3EDF5C',
      '--format=png',
      '--resolution=300',
      '--mode=Gray',
      '--source=Flatbed',
      '-l',
      '25.40',
      '-t',
      '12.70',
      '-x',
      '101.60',
      '-y',
      '152.40',
      `--batch=${join('/tmp/s', 'page-%04d.png')}`,
      '--batch-print',
      '--batch-count=1',
    ]
  );
  const duplex = scanArgs(
    'd',
    sane,
    { source: 'feeder', duplex: true, color: 'bw', dpi: 150 },
    '/o'
  );
  assert.ok(duplex.includes('--source=ADF Duplex'));
  assert.ok(duplex.includes('--mode=Lineart'));
  assert.ok(!duplex.includes('--batch-count=1'));
  const oneSided = scanArgs(
    'd',
    sane,
    { source: 'feeder', duplex: false, color: 'color', dpi: 150 },
    '/o'
  );
  assert.ok(oneSided.includes('--source=Automatic Document Feeder'));
  const preview = scanArgs(
    'd',
    sane,
    { source: 'feeder', color: 'gray', dpi: 600 },
    '/o',
    true
  );
  assert.ok(preview.includes('--resolution=75'));
  assert.ok(preview.includes('--source=Flatbed'));
  assert.ok(preview.includes('--mode=Color'));
  assert.ok(!preview.some((a) => a === '-l'));
});

test("what went wrong, from scanimage's words", () => {
  assert.equal(
    errorOf('scanimage: sane_start: Document feeder jammed'),
    'paper-jam'
  );
  assert.equal(
    errorOf('scanimage: sane_start: Document feeder out of documents'),
    'feeder-empty'
  );
  assert.equal(
    errorOf('scanimage: sane_start: Document feeder out of documents', 3),
    null
  );
  assert.equal(
    errorOf('scanimage: open of device pixma:x failed: Device busy'),
    'busy'
  );
  assert.equal(
    errorOf('scanimage: sane_start: Scanner cover is open'),
    'cover-open'
  );
  assert.equal(
    errorOf('scanimage: open of device x failed: Invalid argument'),
    'unsupported'
  );
  assert.equal(
    errorOf('scanimage: sane_read: Error during device I/O'),
    'offline'
  );
  assert.equal(errorOf('something else'), 'failed');
});

test("inside an AppImage, scanimage gets the system's libraries", () => {
  const env = systemEnv({
    APPDIR: '/tmp/.mount_PaperwXYZ',
    LD_LIBRARY_PATH: '/tmp/.mount_PaperwXYZ/usr/lib:/opt/x/lib',
    HOME: '/home/a',
  });
  assert.equal(env.LD_LIBRARY_PATH, '/opt/x/lib');
  assert.equal(env.HOME, '/home/a');
  assert.equal(env.LC_ALL, 'C');
  assert.equal(
    systemEnv({ APPDIR: '/a', LD_LIBRARY_PATH: '/a/lib' }).LD_LIBRARY_PATH,
    undefined
  );
  assert.equal(systemEnv({ LD_LIBRARY_PATH: '/x' }).LD_LIBRARY_PATH, '/x');
});

/** A PNG header of w×h (enough for its size to be read) */
function png(w, h) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'latin1');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
}

/**
 * A stand-in scanimage: -f lists `devices`, -A prints `options`, --batch
 * writes `pages` PNGs (printing each name) then exits with `code`, saying
 * `stderr`; SIGINT stops it between pages
 */
function fakeScanimage(
  { devices = '', options = TEST_A, pages = 1, code = 0, stderr = '', gap = 5 },
  calls
) {
  return (cmd, args) => {
    calls.push(args);
    const child = new EventEmitter();
    child.stdout = new PassThrough();
    child.stderr = new PassThrough();
    let stopped = false;
    child.kill = (sig) => {
      calls.push(['kill', sig]);
      stopped = true;
    };
    const finish = (c, err = '') => {
      if (err) child.stderr.write(err);
      child.stdout.end();
      child.stderr.end();
      setImmediate(() => child.emit('close', c));
    };
    setImmediate(async () => {
      if (args[0] === '-f') {
        child.stdout.write(devices);
        return finish(0);
      }
      if (args.includes('-A')) {
        child.stdout.write(options);
        return finish(0);
      }
      const batch = args.find((a) => a.startsWith('--batch='))?.slice(8);
      for (let i = 1; i <= pages; i++) {
        await new Promise((r) => setTimeout(r, gap));
        if (stopped) return finish(1, 'scanimage: received signal 2\n');
        const file = batch.replace('%04d', String(i).padStart(4, '0'));
        writeFileSync(file, png(850 + i, 1100));
        child.stdout.write(`${file}\n`);
      }
      finish(code, stderr);
    });
    return child;
  };
}

function scanning(t, fake) {
  const dir = mkdtempSync(join(TMP, 'pw-sane-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const calls = [];
  const s = createScanning({
    platform: 'linux',
    tempDir: dir,
    env: { PAPERWING_SANE_TEST: '1' },
    spawnProcess: fakeScanimage(fake, calls),
    cancelKillMs: 50,
  });
  return { s, calls };
}

test('through scan.cjs: listed as SANE, its caps, a two-sided feeder scan page by page', async (t) => {
  const { s, calls } = scanning(t, {
    devices: 'test:0\tNoname\tfrontend-tester\tvirtual device\n',
    pages: 4,
    code: 7,
    stderr: 'scanimage: sane_start: Document feeder out of documents\n',
  });
  const list = await s.list();
  assert.equal(list.ok, true);
  assert.deepEqual(
    list.scanners[0].devices.map((d) => [d.id, d.label]),
    [['sane:test:0', 'SANE']]
  );
  const caps = await s.capabilities('sane:test:0');
  assert.equal(caps.ok, true);
  assert.deepEqual(
    caps.caps.sources.map((x) => x.id),
    ['flatbed', 'feeder']
  );
  const got = [];
  const r = await s.scan(
    'sane:test:0',
    { source: 'feeder', duplex: true, color: 'gray', dpi: 200 },
    (data, info) => got.push(info)
  );
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.deepEqual(
    got.map((p) => [p.index, p.side, p.width, p.height, p.dpi, p.mime]),
    [
      [1, 'front', 851, 1100, 200, 'image/png'],
      [2, 'back', 852, 1100, 200, 'image/png'],
      [3, 'front', 853, 1100, 200, 'image/png'],
      [4, 'back', 854, 1100, 200, 'image/png'],
    ]
  );
  const scanCall = calls.find((c) => c.includes('--batch-print'));
  assert.ok(scanCall.includes('--source=Automatic Document Feeder Duplex'));
});

test('an empty feeder, a jam and a busy scanner are said as such', async (t) => {
  for (const [stderr, pages, code] of [
    [
      'scanimage: sane_start: Document feeder out of documents\n',
      0,
      'feeder-empty',
    ],
    ['scanimage: sane_start: Document feeder jammed\n', 1, 'paper-jam'],
    ['scanimage: open of device test:0 failed: Device busy\n', 0, 'busy'],
  ]) {
    const { s } = scanning(t, { pages, code: 1, stderr });
    const r = await s.scan(
      'sane:test:0',
      { source: 'feeder', color: 'gray', dpi: 150 },
      () => {}
    );
    assert.equal(r.ok, false, stderr);
    assert.equal(r.error, code, stderr);
  }
});

test('cancel: scanimage gets Ctrl+C (SIGINT), the pages so far are kept', async (t) => {
  const { s, calls } = scanning(t, { pages: 20, gap: 30 });
  const got = [];
  const job = s.scan(
    'sane:test:0',
    { source: 'feeder', color: 'gray', dpi: 150 },
    (d, i) => {
      got.push(i);
      if (got.length === 2) s.cancel();
    }
  );
  const r = await job;
  assert.equal(r.cancelled, true, JSON.stringify(r));
  assert.ok(got.length >= 2 && got.length < 20, String(got.length));
  assert.ok(calls.some((c) => c[0] === 'kill' && c[1] === 'SIGINT'));
});

test('no scanimage: said plainly (install sane-utils)', async () => {
  const b = saneBackend({
    spawnProcess: () => {
      const child = new EventEmitter();
      child.stdout = new PassThrough();
      child.stderr = new PassThrough();
      setImmediate(() =>
        child.emit(
          'error',
          Object.assign(new Error('spawn scanimage ENOENT'), { code: 'ENOENT' })
        )
      );
      return child;
    },
  });
  const r = await b.list();
  assert.equal(r.ok, false);
  assert.equal(r.error, 'unsupported');
  assert.match(r.message, /sane-utils/);
});
