// Policies (policy.cjs): read from the registry (Windows), managed
// preferences (macOS) and /etc/paperwing/policies.json (Linux), with the
// system stood in for.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  POLICIES,
  readPolicies,
  parseRegQuery,
  parsePlistJson,
  parseJsonFile,
} = require('../policy.cjs');

// What reg.exe prints for a key Group Policy or Intune wrote
const REG_HKLM = [
  '',
  'HKEY_LOCAL_MACHINE\\SOFTWARE\\Policies\\Paperwing',
  '    DisableUpdateChecks    REG_DWORD    0x1',
  '    DisableReportProblem    REG_DWORD    0x0',
  '    SomethingElse    REG_SZ    hello world',
  '',
].join('\r\n');

test('reg query output: DWORDs and text, unknown names left out', () => {
  assert.deepEqual(parseRegQuery(REG_HKLM), {
    DisableUpdateChecks: true,
    DisableReportProblem: false,
  });
  assert.deepEqual(
    parseRegQuery(
      '\r\nHKEY_CURRENT_USER\\SOFTWARE\\Policies\\Paperwing\r\n    DisableReportProblem    REG_SZ    true\r\n'
    ),
    { DisableReportProblem: true }
  );
  // (a value that isn't 0 or 1 isn't a yes or a no: ignored)
  assert.deepEqual(
    parseRegQuery('    DisableUpdateChecks    REG_DWORD    0x2\r\n'),
    {}
  );
  assert.deepEqual(
    parseRegQuery('    DisableUpdateChecks    REG_BINARY    01\r\n'),
    {}
  );
  assert.deepEqual(parseRegQuery(''), {});
  assert.deepEqual(parseRegQuery(undefined), {});
});

test('plist and JSON: booleans (and 1/0), anything else ignored', () => {
  assert.deepEqual(
    parsePlistJson(
      JSON.stringify({
        DisableUpdateChecks: true,
        DisableReportProblem: 1,
        PayloadUUID: 'x',
      })
    ),
    { DisableUpdateChecks: true, DisableReportProblem: true }
  );
  assert.deepEqual(
    parseJsonFile(
      JSON.stringify({ DisableUpdateChecks: 'yes', DisableReportProblem: [] })
    ),
    {}
  );
  assert.deepEqual(parseJsonFile('{ not json'), {});
  assert.deepEqual(parseJsonFile('[true]'), {});
  assert.deepEqual(parseJsonFile('null'), {});
});

/** A stand-in for running programs: answers by command line */
function fakeRun(answers) {
  const calls = [];
  const run = async (cmd, args) => {
    const line = [cmd, ...args].join(' ');
    calls.push(line);
    for (const [match, answer] of answers)
      if (line.includes(match)) {
        if (answer instanceof Error) throw answer;
        return answer;
      }
    return { status: 1, stdout: '' };
  };
  return { run, calls };
}
const noFiles = {
  readFile: () => {
    throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
  },
  exists: () => false,
};

test('Windows: the computer (HKLM) wins over the user (HKCU); reg.exe from System32', async () => {
  const { run, calls } = fakeRun([
    ['HKLM\\SOFTWARE\\Policies\\Paperwing', { status: 0, stdout: REG_HKLM }],
    [
      'HKCU\\SOFTWARE\\Policies\\Paperwing',
      {
        status: 0,
        stdout:
          '    DisableUpdateChecks    REG_DWORD    0x0\r\n    DisableReportProblem    REG_DWORD    0x1\r\n',
      },
    ],
  ]);
  const p = await readPolicies({
    platform: 'win32',
    run,
    ...noFiles,
    env: { SystemRoot: 'C:\\Windows' },
  });
  assert.deepEqual(p, {
    DisableUpdateChecks: true,
    DisableReportProblem: false,
  });
  assert.ok(
    calls.every((c) => c.startsWith('C:\\Windows\\System32\\reg.exe query ')),
    calls.join('\n')
  );
  assert.equal(calls.length, 2);
});

test('Windows: only the user policy set', async () => {
  const { run } = fakeRun([
    [
      'HKCU\\',
      { status: 0, stdout: '    DisableReportProblem    REG_DWORD    0x1\r\n' },
    ],
  ]);
  assert.deepEqual(
    await readPolicies({ platform: 'win32', run, ...noFiles, env: {} }),
    { DisableReportProblem: true }
  );
});

test('Windows: no key, reg.exe failing or missing = no policies', async () => {
  for (const answer of [
    { status: 1, stdout: '' },
    // (whatever a failed run printed doesn't count)
    { status: 1, stdout: '    DisableUpdateChecks    REG_DWORD    0x1\r\n' },
    { status: null, stdout: '' },
    new Error('spawn ENOENT'),
  ]) {
    const { run } = fakeRun([['reg.exe', answer]]);
    assert.deepEqual(
      await readPolicies({ platform: 'win32', run, ...noFiles, env: {} }),
      {}
    );
  }
});

test('macOS: the computer profile wins over the user one', async () => {
  const machine = '/Library/Managed Preferences/app.paperwing.desktop.plist';
  const user = '/Library/Managed Preferences/sam/app.paperwing.desktop.plist';
  const { run, calls } = fakeRun([
    [
      `-convert json -o - ${user}`,
      {
        status: 0,
        stdout: JSON.stringify({
          DisableUpdateChecks: false,
          DisableReportProblem: true,
        }),
      },
    ],
    [
      `-convert json -o - ${machine}`,
      { status: 0, stdout: JSON.stringify({ DisableUpdateChecks: true }) },
    ],
  ]);
  const p = await readPolicies({
    platform: 'darwin',
    run,
    readFile: noFiles.readFile,
    exists: (f) => f === machine || f === user,
    env: {},
    user: 'sam',
  });
  assert.deepEqual(p, {
    DisableUpdateChecks: true,
    DisableReportProblem: true,
  });
  assert.ok(calls.every((c) => c.startsWith('/usr/bin/plutil ')));
});

test('macOS: a plist plutil cannot write as JSON is read one policy at a time', async () => {
  const machine = '/Library/Managed Preferences/app.paperwing.desktop.plist';
  const { run } = fakeRun([
    ['-convert json', { status: 1, stdout: '' }],
    ['-extract DisableUpdateChecks raw', { status: 0, stdout: 'true\n' }],
    ['-extract DisableReportProblem raw', { status: 1, stdout: '' }],
  ]);
  assert.deepEqual(
    await readPolicies({
      platform: 'darwin',
      run,
      readFile: noFiles.readFile,
      exists: (f) => f === machine,
      env: {},
      user: 'sam',
    }),
    { DisableUpdateChecks: true }
  );
});

test('macOS: no profile = no policies (plutil not even run); odd user names skipped', async () => {
  const { run, calls } = fakeRun([]);
  assert.deepEqual(
    await readPolicies({
      platform: 'darwin',
      run,
      ...noFiles,
      env: {},
      user: 'sam',
    }),
    {}
  );
  assert.equal(calls.length, 0);
  const seen = [];
  await readPolicies({
    platform: 'darwin',
    run,
    readFile: noFiles.readFile,
    exists: (f) => (seen.push(f), false),
    env: {},
    user: '../etc',
  });
  assert.deepEqual(seen, [
    '/Library/Managed Preferences/app.paperwing.desktop.plist',
  ]);
});

test('Linux: /etc/paperwing/policies.json', async () => {
  const file = '/etc/paperwing/policies.json';
  const files = {
    [file]: JSON.stringify({ DisableUpdateChecks: true, Other: 1 }),
  };
  const p = await readPolicies({
    platform: 'linux',
    run: async () => assert.fail('nothing to run on Linux'),
    readFile: (f) => {
      if (!(f in files)) throw new Error('ENOENT');
      return files[f];
    },
    exists: (f) => f in files,
    env: {},
  });
  assert.deepEqual(p, { DisableUpdateChecks: true });
  assert.deepEqual(
    await readPolicies({
      platform: 'linux',
      run: async () => ({}),
      ...noFiles,
      env: {},
    }),
    {}
  );
  // (a file that can't be read, even though it's there)
  assert.deepEqual(
    await readPolicies({
      platform: 'linux',
      run: async () => ({}),
      readFile: () => {
        throw new Error('EACCES');
      },
      exists: () => true,
      env: {},
    }),
    {}
  );
});

test('the development override replaces the system’s policies', async () => {
  const { run, calls } = fakeRun([]);
  const p = await readPolicies({
    platform: 'win32',
    run,
    readFile: (f) =>
      f === 'test.json' ? '{"DisableReportProblem": true}' : assert.fail(f),
    exists: () => true,
    env: {},
    testFile: 'test.json',
  });
  assert.deepEqual(p, { DisableReportProblem: true });
  assert.equal(calls.length, 0);
});

test('other systems: none', async () => {
  assert.deepEqual(
    await readPolicies({
      platform: 'freebsd',
      run: async () => ({}),
      ...noFiles,
      env: {},
    }),
    {}
  );
});

test('the policies the templates and docs describe are the ones read', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
  const admx = read('../policy/windows/Paperwing.admx');
  const adml = read('../policy/windows/en-US/Paperwing.adml');
  const mobileconfig = read(
    '../policy/macos/app.paperwing.desktop.mobileconfig'
  );
  const linux = JSON.parse(read('../policy/linux/policies.json'));
  const doc = read('../../docs/ADMIN.md');
  for (const name of Object.keys(POLICIES)) {
    assert.match(admx, new RegExp(`valueName="${name}"`), `ADMX: ${name}`);
    assert.match(adml, new RegExp(`id="${name}"`), `ADML: ${name}`);
    assert.match(
      mobileconfig,
      new RegExp(`<key>${name}</key>`),
      `profile: ${name}`
    );
    assert.ok(name in linux, `policies.json: ${name}`);
    assert.match(doc, new RegExp(name), `ADMIN.md: ${name}`);
  }
  assert.match(admx, /key="Software\\Policies\\Paperwing"/);
});
