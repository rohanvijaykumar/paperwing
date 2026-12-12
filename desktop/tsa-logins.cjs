'use strict';
/**
 * Custom timestamp servers and their logins (Add a timestamp and the Sign
 * dialog's "Custom server…"). A company's timestamp server may want a
 * username and password (HTTP Basic). The login never reaches a tool page:
 * the app page hands it here (paperwing:tsa-login-set), and the relay adds
 * it to requests whose address is exactly the server's.
 *
 *  - Matched by the whole address (scheme, host, port, path, query), so a
 *    login is never sent to another server, or another path on it.
 *  - Never followed through a redirect (the login could go elsewhere).
 *  - Over http:// only when the user agreed to (it isn't encrypted).
 *  - Remembered only when asked, and then encrypted by the system
 *    (Electron's safeStorage: DPAPI, the Keychain, the Secret Service);
 *    where the system can't encrypt it, it's kept until Paperwing quits.
 *  - Never logged; the page is only told whether one is saved.
 */
const MAX_URL = 2048;
const MAX_FIELD = 256;
const MAX_SERVERS = 20;

/** The address as the relay will compare it (or null if it isn't one) */
function serverKey(url) {
  if (typeof url !== 'string' || !url.trim() || url.length > MAX_URL)
    return null;
  let u;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || !u.hostname) return null;
  // (a login in the address itself would be sent as written: not allowed)
  if (u.username || u.password) return null;
  u.hash = '';
  return u.href;
}

/** What's wrong with these (or null) */
function loginProblem({ url, username, password, allowHttp }) {
  const key = serverKey(url);
  if (!key) {
    if (typeof url === 'string' && /^\s*https?:\/\/[^/]*@/i.test(url))
      return 'Put the username and password in their own boxes, not in the address.';
    return 'Enter the server’s address, starting with https:// or http://.';
  }
  if (typeof username !== 'string' || username.length > MAX_FIELD)
    return 'The username is too long.';
  if (username.includes(':')) return 'A username can’t contain a colon (:).';
  if (/[\r\n\0]/.test(username))
    return 'The username can’t contain line breaks.';
  if (
    password != null &&
    (typeof password !== 'string' || password.length > MAX_FIELD)
  )
    return 'The password is too long.';
  if (username && key.startsWith('http:') && !allowHttp)
    return 'This server’s address starts with http://, so the password would be sent unencrypted. Use its https:// address, or agree to send it over http://.';
  return null;
}

/**
 * @param {object} o
 * @param {() => Promise<string|null>} o.read   the saved list (JSON) or null
 * @param {(text: string) => Promise<void>} o.write
 * @param {{ isEncryptionAvailable(): boolean, encryptString(s: string): Buffer,
 *   decryptString(b: Buffer): string, getSelectedStorageBackend?(): string }} o.safeStorage
 */
function createTsaLogins({ read, write, safeStorage }) {
  /** key → { username, password (in memory), remembered, allowHttp,
   *  status (the server's last answer) } */
  const servers = new Map();
  let loaded = null;

  /** Can the system encrypt a password for this user? (Linux without a
   *  keyring falls back to a fixed key: that isn't encryption) */
  const canEncrypt = () => {
    try {
      if (!safeStorage.isEncryptionAvailable()) return false;
      const backend = safeStorage.getSelectedStorageBackend?.();
      return backend !== 'basic_text' && backend !== 'unknown';
    } catch {
      return false;
    }
  };

  const load = () =>
    (loaded ??= (async () => {
      let list;
      try {
        const text = await read();
        list = text ? JSON.parse(text) : [];
      } catch {
        list = [];
      }
      if (!Array.isArray(list)) return;
      for (const s of list.slice(0, MAX_SERVERS)) {
        const key = serverKey(s?.url);
        if (!key || typeof s.username !== 'string') continue;
        let password = null;
        if (typeof s.secret === 'string' && s.secret && canEncrypt()) {
          try {
            password = safeStorage.decryptString(
              Buffer.from(s.secret, 'base64')
            );
          } catch {
            password = null;
          }
        }
        servers.set(key, {
          username: s.username,
          password,
          remembered: password != null,
          allowHttp: s.allowHttp === true,
          status: null,
        });
      }
    })());

  const save = async () => {
    const list = [];
    for (const [url, s] of servers) {
      if (!s.username) continue;
      const entry = { url, username: s.username };
      if (s.allowHttp) entry.allowHttp = true;
      if (s.remembered && s.password != null && canEncrypt())
        entry.secret = safeStorage.encryptString(s.password).toString('base64');
      list.push(entry);
    }
    await write(JSON.stringify(list, null, 2));
  };

  /** What the page may know of a server's login */
  const view = (key, s) => ({
    url: key,
    username: s?.username ?? '',
    hasPassword: s?.password != null,
    remembered: !!s?.remembered,
  });

  return {
    canRemember: canEncrypt,

    /**
     * Use this server (and login) from now on. `password` null or '' keeps
     * the one already saved for the same username; `remember` false
     * forgets a saved one (it's kept until Paperwing quits).
     */
    async set(input) {
      await load();
      const problem = loginProblem(input ?? {});
      if (problem) return { ok: false, error: problem };
      const key = serverKey(input.url);
      const username = input.username;
      const old = servers.get(key);
      let password =
        typeof input.password === 'string' && input.password !== ''
          ? input.password
          : old && old.username === username
            ? old.password
            : null;
      if (!username) password = null;
      if (username && password == null)
        return {
          ok: false,
          error: 'Enter the password for this server.',
          needsPassword: true,
        };
      const wantRemember = !!input.remember && !!username;
      const remembered = wantRemember && canEncrypt();
      servers.delete(key);
      servers.set(key, {
        username,
        password,
        remembered,
        allowHttp: !!input.allowHttp,
        status: null,
      });
      // (the oldest go first)
      while (servers.size > MAX_SERVERS)
        servers.delete(servers.keys().next().value);
      try {
        await save();
      } catch {
        // (still used until Paperwing quits)
      }
      return {
        ok: true,
        ...view(key, servers.get(key)),
        // Asked to remember it, but the system can't encrypt it
        notRemembered: wantRemember && !remembered,
      };
    },

    /** The saved login for an address (no password) */
    async get(url) {
      await load();
      const key = serverKey(url);
      return key ? view(key, servers.get(key)) : null;
    },

    async forget(url) {
      await load();
      const key = serverKey(url);
      if (!key || !servers.delete(key)) return false;
      try {
        await save();
      } catch {
        /* (gone from memory anyway) */
      }
      return true;
    },

    /**
     * For the relay: whether this exact address is a custom server, and the
     * Authorization header to send it (null without a username). Over
     * http:// only when the user agreed.
     */
    async forRequest(href) {
      await load();
      const s = servers.get(href);
      if (!s) return null;
      if (!s.username || s.password == null) return { headers: null };
      if (href.startsWith('http:') && !s.allowHttp) return { headers: null };
      const token = Buffer.from(`${s.username}:${s.password}`, 'utf8').toString(
        'base64'
      );
      return { headers: { Authorization: `Basic ${token}` } };
    },

    /** The relay notes how a custom server answered ('redirect',
     *  'unreachable' or the HTTP status) */
    noteStatus(href, status) {
      const s = servers.get(href);
      if (s) s.status = status;
    },

    /** How a custom server last answered (null: not asked yet) */
    async lastStatus(url) {
      await load();
      const key = serverKey(url);
      return (key && servers.get(key)?.status) ?? null;
    },
  };
}

module.exports = { createTsaLogins, serverKey, loginProblem };
