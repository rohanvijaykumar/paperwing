/**
 * Policies: settings an organization sets for every computer it manages,
 * which users can't change (docs/ADMIN.md). Read once at startup from where
 * management tools put them:
 *  - Windows: the registry, HKLM\SOFTWARE\Policies\Paperwing (computer) and
 *    HKCU\SOFTWARE\Policies\Paperwing (user); Group Policy, Intune
 *  - macOS: managed preferences for app.paperwing.desktop, in
 *    /Library/Managed Preferences (computer) and
 *    /Library/Managed Preferences/<user> (user); a configuration profile
 *    from an MDM (Jamf, Iru, Intune…)
 *  - Linux: /etc/paperwing/policies.json
 * Where both set a policy, the computer's wins. Only the policies below are
 * read; anything else, or a value of the wrong type, is ignored. Nothing
 * here can stop Paperwing from starting: a source that can't be read
 * counts as no policies. (Read in the background while Electron starts:
 * the registry takes tens of milliseconds.)
 */
const path = require('node:path');

/** Every policy and its type. A new policy is one line here, plus its use,
 *  the templates in policy/ and docs/ADMIN.md */
const POLICIES = {
  // No update checks at all (the organization deploys updates itself)
  DisableUpdateChecks: 'boolean',
  // No Report a problem / Suggest a feature: nothing is sent from the app
  DisableReportProblem: 'boolean',
};

const KEY = 'SOFTWARE\\Policies\\Paperwing';
const DOMAIN = 'app.paperwing.desktop';

/** A value as the policy's type, or undefined when it isn't one. Booleans
 *  also come as 1/0 (a registry DWORD) or "true"/"1" text */
function typed(type, value) {
  if (type !== 'boolean') return undefined;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number' && (value === 0 || value === 1))
    return value === 1;
  if (typeof value === 'string') {
    const v = value.trim().toLowerCase();
    if (v === '1' || v === 'true') return true;
    if (v === '0' || v === 'false') return false;
  }
  return undefined;
}

/** The known policies in a plain object of name → value */
function pick(values) {
  const out = {};
  if (!values || typeof values !== 'object' || Array.isArray(values))
    return out;
  for (const [name, type] of Object.entries(POLICIES)) {
    if (!Object.prototype.hasOwnProperty.call(values, name)) continue;
    const value = typed(type, values[name]);
    if (value !== undefined) out[name] = value;
  }
  return out;
}

/** `reg query <key>` output → name → value (DWORDs as numbers, text as is) */
function parseRegQuery(text) {
  const values = {};
  for (const line of String(text ?? '').split(/\r?\n/)) {
    // "    DisableUpdateChecks    REG_DWORD    0x1"
    const m = /^\s+(.+?)\s+(REG_[A-Z0-9_]+)\s+(.*?)\s*$/.exec(line);
    if (!m) continue;
    const [, name, type, raw] = m;
    if (type === 'REG_DWORD' || type === 'REG_QWORD') {
      const n = Number(raw);
      if (Number.isFinite(n)) values[name] = n;
    } else if (type === 'REG_SZ' || type === 'REG_EXPAND_SZ') {
      values[name] = raw;
    }
  }
  return pick(values);
}

/** A managed-preferences plist, as `plutil -convert json` writes it */
function parsePlistJson(text) {
  try {
    return pick(JSON.parse(String(text)));
  } catch {
    return {};
  }
}

/** /etc/paperwing/policies.json (and the development override) */
function parseJsonFile(text) {
  try {
    return pick(JSON.parse(String(text)));
  } catch {
    return {};
  }
}

/**
 * The policies in force. Everything the outside world provides comes in
 * as an option, so tests can stand in for it.
 * @param {object} o
 * @param {string} o.platform process.platform
 * @param {(cmd: string, args: string[], opts: object) => Promise<{status: number|null, stdout: string}>} o.run
 *   runs a program: its exit code and what it printed
 * @param {(file: string) => string} o.readFile throws when there's no file
 * @param {(file: string) => boolean} o.exists
 * @param {Record<string, string|undefined>} o.env
 * @param {string} [o.user] the user's login name (macOS per-user profiles)
 * @param {string} [o.testFile] development only: policies from this JSON
 *   file instead of the system's
 */
async function readPolicies({
  platform,
  run,
  readFile,
  exists,
  env,
  user,
  testFile,
}) {
  const safe = async (fn) => {
    try {
      return (await fn()) ?? {};
    } catch {
      return {};
    }
  };
  if (testFile) return safe(() => parseJsonFile(readFile(testFile)));

  if (platform === 'win32') {
    const reg = path.win32.join(
      env.SystemRoot || env.windir || 'C:\\Windows',
      'System32',
      'reg.exe'
    );
    const query = (hive) =>
      safe(async () => {
        const r = await run(reg, ['query', `${hive}\\${KEY}`], {
          encoding: 'utf8',
          windowsHide: true,
          timeout: 5000,
        });
        // (exit code 1: the key isn't there)
        return r && r.status === 0 ? parseRegQuery(r.stdout) : {};
      });
    const [forUser, forComputer] = await Promise.all([
      query('HKCU'),
      query('HKLM'),
    ]);
    return { ...forUser, ...forComputer };
  }

  if (platform === 'darwin') {
    const plist = (file) =>
      safe(async () => {
        if (!exists(file)) return {};
        const r = await run(
          '/usr/bin/plutil',
          ['-convert', 'json', '-o', '-', file],
          {
            encoding: 'utf8',
            timeout: 5000,
          }
        );
        if (r && r.status === 0) return parsePlistJson(r.stdout);
        // (plutil can't write some plists as JSON, such as ones holding a
        // date: then each policy on its own)
        const values = {};
        for (const name of Object.keys(POLICIES)) {
          const one = await run(
            '/usr/bin/plutil',
            ['-extract', name, 'raw', '-o', '-', file],
            { encoding: 'utf8', timeout: 5000 }
          );
          if (one && one.status === 0) values[name] = one.stdout.trim();
        }
        return pick(values);
      });
    const dir = '/Library/Managed Preferences';
    const [forUser, forComputer] = await Promise.all([
      user && !/[/\0]/.test(user) && user !== '.' && user !== '..'
        ? plist(path.posix.join(dir, user, `${DOMAIN}.plist`))
        : {},
      plist(path.posix.join(dir, `${DOMAIN}.plist`)),
    ]);
    return { ...forUser, ...forComputer };
  }

  if (platform === 'linux')
    return safe(() => {
      const file = '/etc/paperwing/policies.json';
      return exists(file) ? parseJsonFile(readFile(file)) : {};
    });

  return {};
}

module.exports = {
  POLICIES,
  readPolicies,
  parseRegQuery,
  parsePlistJson,
  parseJsonFile,
  pick,
};
