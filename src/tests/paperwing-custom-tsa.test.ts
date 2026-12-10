// @vitest-environment node
// Custom timestamp servers (issue #81): the main process's store of their
// logins (desktop/tsa-logins.cjs). A login is only ever added to requests
// for exactly its server's address, over http:// only when agreed to, kept
// on disk only when asked and only encrypted by the system, and never told
// to the page.
import { describe, expect, it, vi } from 'vitest';
import { createRequire } from 'node:module';

// The app page's bridge to the main process, as preload.cjs gives it
const bridge = vi.hoisted(() => {
  const b = {
    asked: [] as unknown[],
    answer: { ok: true } as Record<string, unknown>,
    status: null as unknown,
    set: async (login: unknown) => {
      b.asked.push(login);
      return b.answer;
    },
    get: async (): Promise<null> => null,
    forget: async () => true,
    canRemember: async () => true,
  };
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the page's window
  (globalThis as any).window = {
    paperwing: { timestampServers: { ...b, status: async () => b.status } },
  };
  return b;
});

import { bentoSteps, defaults } from '../acro/tools/spec';
import {
  customUrl,
  explainCustomFailure,
  useCustomServer,
} from '../acro/certs/custom-tsa';
import spec from '../acro/tools/specs/timestamp-pdf';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- a CommonJS module
const { createTsaLogins, serverKey } =
  require('../../desktop/tsa-logins.cjs') as any;

const PASSWORD = 'pa:ss wörd';

/** safeStorage as the system gives it: "encryption" that tests can see */
function fakeSafeStorage(backend = 'dpapi', available = true) {
  return {
    isEncryptionAvailable: () => available,
    getSelectedStorageBackend: () => backend,
    encryptString: (s: string) =>
      Buffer.from(`enc:${Buffer.from(s).toString('hex')}`),
    decryptString: (b: Buffer) => {
      const t = b.toString();
      if (!t.startsWith('enc:')) throw new Error('not ours');
      return Buffer.from(t.slice(4), 'hex').toString();
    },
  };
}

function store(
  safeStorage = fakeSafeStorage(),
  disk = { text: null as string | null }
) {
  const logins = createTsaLogins({
    read: async () => disk.text,
    write: async (t: string) => {
      disk.text = t;
    },
    safeStorage,
  });
  return { logins, disk };
}

const basic = (user: string, pass: string) =>
  `Basic ${Buffer.from(`${user}:${pass}`, 'utf8').toString('base64')}`;

describe('custom timestamp servers: logins (main process)', () => {
  it('adds the login only to requests for exactly that address', async () => {
    const { logins } = store();
    const set = await logins.set({
      url: 'https://tsa.example.com/tsr',
      username: 'alice',
      password: PASSWORD,
    });
    expect(set).toMatchObject({
      ok: true,
      username: 'alice',
      hasPassword: true,
    });
    expect(set).not.toHaveProperty('password');
    expect(await logins.forRequest('https://tsa.example.com/tsr')).toEqual({
      headers: { Authorization: basic('alice', PASSWORD) },
    });
    // Anything else: not a custom server at all (no login, redirects followed)
    for (const other of [
      'https://tsa.example.com/tsr2',
      'https://tsa.example.com/',
      'https://tsa.example.com:8443/tsr',
      'http://tsa.example.com/tsr',
      'https://tsa.example.com.evil.test/tsr',
      'https://evil.test/?https://tsa.example.com/tsr',
      'http://timestamp.digicert.com/',
    ])
      expect(await logins.forRequest(other), other).toBeNull();
    // (an address as typed is compared as the relay sees it)
    expect(serverKey(' HTTPS://TSA.example.com/tsr#x ')).toBe(
      'https://tsa.example.com/tsr'
    );
  });

  it('a server without a login is known (its answers are noted) but gets no header', async () => {
    const { logins, disk } = store();
    expect(
      await logins.set({ url: 'http://tsa.intranet/tsr', username: '' })
    ).toMatchObject({ ok: true, hasPassword: false });
    expect(await logins.forRequest('http://tsa.intranet/tsr')).toEqual({
      headers: null,
    });
    logins.noteStatus('http://tsa.intranet/tsr', 401);
    expect(await logins.lastStatus('http://tsa.intranet/tsr')).toBe(401);
    // Setting it again (the next run) starts afresh
    await logins.set({ url: 'http://tsa.intranet/tsr', username: '' });
    expect(await logins.lastStatus('http://tsa.intranet/tsr')).toBeNull();
    // (nothing to keep on disk)
    expect(JSON.parse(disk.text!)).toEqual([]);
  });

  it('refuses what would be unsafe or can’t work, in plain words', async () => {
    const { logins } = store();
    const refused = async (input: object) => (await logins.set(input)).error;
    expect(await refused({ url: '', username: '' })).toMatch(/address/);
    expect(
      await refused({ url: 'ftp://tsa.example.com', username: '' })
    ).toMatch(/https:\/\//);
    expect(await refused({ url: 'file:///etc/passwd', username: '' })).toMatch(
      /address/
    );
    expect(
      await refused({ url: 'https://bob:pw@tsa.example.com/', username: '' })
    ).toMatch(/own boxes/);
    expect(
      await refused({
        url: 'https://tsa.example.com/',
        username: 'a:b',
        password: 'x',
      })
    ).toMatch(/colon/);
    expect(
      await refused({
        url: 'https://tsa.example.com/',
        username: 'a\nb',
        password: 'x',
      })
    ).toMatch(/line breaks/);
    expect(
      await refused({
        url: 'https://tsa.example.com/',
        username: 'x'.repeat(300),
        password: 'x',
      })
    ).toMatch(/too long/);
    // A login over http:// only when agreed to
    expect(
      await refused({
        url: 'http://tsa.example.com/',
        username: 'a',
        password: 'x',
      })
    ).toMatch(/unencrypted/);
    expect(
      await logins.set({
        url: 'http://tsa.example.com/',
        username: 'a',
        password: 'x',
        allowHttp: true,
      })
    ).toMatchObject({ ok: true });
    expect(await logins.forRequest('http://tsa.example.com/')).toEqual({
      headers: { Authorization: basic('a', 'x') },
    });
    // A username needs a password
    expect(
      await logins.set({ url: 'https://new.example.com/', username: 'a' })
    ).toMatchObject({ ok: false, needsPassword: true });
  });

  it('keeps the password only in memory unless asked; a blank one keeps the last for the same username', async () => {
    const { logins, disk } = store();
    await logins.set({
      url: 'https://tsa.example.com/',
      username: 'alice',
      password: PASSWORD,
    });
    expect(disk.text).not.toContain(PASSWORD);
    expect(disk.text).not.toContain('enc:');
    expect(JSON.parse(disk.text!)).toEqual([
      { url: 'https://tsa.example.com/', username: 'alice' },
    ]);
    // Next run, password left blank: the one given earlier
    expect(
      await logins.set({
        url: 'https://tsa.example.com/',
        username: 'alice',
        password: '',
      })
    ).toMatchObject({ ok: true, hasPassword: true });
    expect(
      (await logins.forRequest('https://tsa.example.com/')).headers
    ).toEqual({
      Authorization: basic('alice', PASSWORD),
    });
    // Another username: never the other's password
    expect(
      await logins.set({
        url: 'https://tsa.example.com/',
        username: 'bob',
        password: '',
      })
    ).toMatchObject({ ok: false, needsPassword: true });
  });

  it('remembers a password encrypted by the system, and reads it back after a restart', async () => {
    const disk = { text: null as string | null };
    const first = store(fakeSafeStorage(), disk).logins;
    expect(
      await first.set({
        url: 'https://tsa.example.com/',
        username: 'alice',
        password: PASSWORD,
        remember: true,
      })
    ).toMatchObject({ ok: true, remembered: true, notRemembered: false });
    const saved = JSON.parse(disk.text!);
    expect(saved[0].secret).toBeTruthy();
    expect(disk.text).not.toContain(PASSWORD);
    expect(disk.text).not.toContain(Buffer.from(PASSWORD).toString('base64'));
    // Paperwing starts again
    const again = store(fakeSafeStorage(), disk).logins;
    expect(await again.get('https://tsa.example.com/')).toEqual({
      url: 'https://tsa.example.com/',
      username: 'alice',
      hasPassword: true,
      remembered: true,
    });
    expect(
      (await again.forRequest('https://tsa.example.com/')).headers
    ).toEqual({
      Authorization: basic('alice', PASSWORD),
    });
    // Unticking Remember: gone from disk (kept until it quits)
    await again.set({
      url: 'https://tsa.example.com/',
      username: 'alice',
      password: null,
      remember: false,
    });
    expect(JSON.parse(disk.text!)[0].secret).toBeUndefined();
    expect(
      (await again.forRequest('https://tsa.example.com/')).headers
    ).toBeTruthy();
    const third = store(fakeSafeStorage(), disk).logins;
    expect(await third.get('https://tsa.example.com/')).toMatchObject({
      username: 'alice',
      hasPassword: false,
    });
    // Forget: the server and its login
    expect(await third.forget('https://tsa.example.com/')).toBe(true);
    expect(JSON.parse(disk.text!)).toEqual([]);
  });

  it('where the system can’t encrypt (Linux without a keyring), it says so and keeps nothing on disk', async () => {
    for (const ss of [
      fakeSafeStorage('basic_text'),
      fakeSafeStorage('dpapi', false),
    ]) {
      const { logins, disk } = store(ss);
      expect(
        await logins.set({
          url: 'https://tsa.example.com/',
          username: 'alice',
          password: PASSWORD,
          remember: true,
        })
      ).toMatchObject({ ok: true, remembered: false, notRemembered: true });
      expect(disk.text).not.toContain('secret');
      expect(disk.text).not.toContain(PASSWORD);
      expect(logins.canRemember()).toBe(false);
    }
  });

  it('a saved list that is damaged, or was encrypted by another user, is read safely', async () => {
    for (const text of [
      '{not json',
      '{"a":1}',
      '[{"url":"ftp://x","username":"a"}]',
    ]) {
      const { logins } = store(fakeSafeStorage(), { text });
      expect(await logins.get('https://tsa.example.com/')).toMatchObject({
        hasPassword: false,
      });
    }
    const { logins } = store(fakeSafeStorage(), {
      text: JSON.stringify([
        { url: 'https://tsa.example.com/', username: 'alice', secret: 'Zm9v' },
      ]),
    });
    expect(await logins.get('https://tsa.example.com/')).toMatchObject({
      username: 'alice',
      hasPassword: false,
    });
    expect(await logins.forRequest('https://tsa.example.com/')).toEqual({
      headers: null,
    });
  });
});

describe('Add a timestamp: a custom server', () => {
  it('gives the page only the address; a preset clears it', () => {
    const custom = {
      ...defaults(spec),
      server: 'custom',
      customUrl: 'tsa.example.com/tsr',
      username: 'alice',
      password: PASSWORD,
      rememberPassword: true,
    };
    const steps = bentoSteps(spec, custom);
    const all = Object.assign({}, ...steps);
    expect(all).toEqual({ '#tsa-custom-url': 'https://tsa.example.com/tsr' });
    expect(JSON.stringify(steps)).not.toContain(PASSWORD);
    expect(JSON.stringify(steps)).not.toContain('alice');
    const preset = Object.assign({}, ...bentoSteps(spec, defaults(spec)));
    expect(preset).toEqual({
      '#tsa-preset': 'http://timestamp.digicert.com',
      '#tsa-custom-url': '',
    });
  });
});

describe('custom timestamp servers: the page side', () => {
  it('an address without a scheme gets https://', () => {
    expect(customUrl(' tsa.example.com/tsr ')).toBe(
      'https://tsa.example.com/tsr'
    );
    expect(customUrl('http://tsa.example.com')).toBe('http://tsa.example.com');
    expect(customUrl('')).toBe('');
  });

  it('hands the login to the main process, and says what it refused', async () => {
    bridge.asked.length = 0;
    bridge.answer = { ok: true, notRemembered: true };
    const ok = await useCustomServer({
      url: 'tsa.example.com',
      username: ' alice ',
      password: PASSWORD,
      remember: true,
      allowHttp: false,
    });
    expect(ok.error).toBeNull();
    expect(ok.note).toMatch(/forget it when it quits/);
    expect(bridge.asked).toEqual([
      {
        url: 'https://tsa.example.com',
        username: 'alice',
        password: PASSWORD,
        remember: true,
        allowHttp: false,
      },
    ]);
    // A blank password: the remembered one (null to the main process)
    bridge.answer = { ok: false, error: 'Enter the password for this server.' };
    const refused = await useCustomServer({
      url: 'https://tsa.example.com',
      username: 'alice',
      password: '',
      remember: false,
      allowHttp: false,
    });
    expect(refused.error).toBe('Enter the password for this server.');
    expect((bridge.asked[1] as { password: unknown }).password).toBeNull();
  });

  it('explains a failure from how the server answered', async () => {
    const said = async (status: unknown, withLogin = true) => {
      bridge.status = status;
      return explainCustomFailure('https://tsa.example.com/tsr', withLogin);
    };
    expect(await said(401)).toMatch(/didn’t accept the username or password/);
    expect(await said(401, false)).toMatch(/asks for a username and password/);
    expect(await said(407)).toMatch(/username or password/);
    expect(await said(403)).toMatch(/refused access/);
    expect(await said(404)).toMatch(/nothing at that address/);
    expect(await said(500)).toMatch(/error \(500\)/);
    expect(await said('redirect')).toMatch(/another address/);
    expect(await said('unreachable')).toMatch(/Couldn’t reach/);
    // It answered fine (the token was wrong), or wasn't asked: as it is
    expect(await said(200)).toBeNull();
    expect(await said(null)).toBeNull();
  });
});
