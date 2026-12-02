/**
 * GitHub, as a GitHub App: a signed JWT for the App, exchanged for an
 * installation token narrowed to one repository and one permission, kept
 * until shortly before it expires. Web Crypto only (runs in a Worker).
 */

export type FetchInit = NonNullable<Parameters<typeof fetch>[1]>;
export type FetchFn = (input: string, init?: FetchInit) => Promise<Response>;

export interface AppCredentials {
  appId: string;
  /** The App's private key as GitHub hands it out (PEM, "BEGIN RSA PRIVATE
   *  KEY"), or as PKCS#8 ("BEGIN PRIVATE KEY") */
  privateKey: string;
  installationId: string;
}

const API = 'https://api.github.com';

const b64url = (bytes: Uint8Array): string =>
  base64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Base64 of any size (btoa needs a binary string; built in pieces) */
export function base64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000)
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

function pemBytes(pem: string): Uint8Array<ArrayBuffer> {
  const body = pem
    .replace(/-----(BEGIN|END)[^-]+-----/g, '')
    .replace(/\\n/g, '')
    .replace(/\s+/g, '');
  const bin = atob(body);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const derLength = (n: number): number[] => {
  if (n < 0x80) return [n];
  const bytes: number[] = [];
  while (n) {
    bytes.unshift(n & 0xff);
    n >>= 8;
  }
  return [0x80 | bytes.length, ...bytes];
};

/** Wraps an RSA key in PKCS#1 (what GitHub gives) as PKCS#8 (what Web
 *  Crypto imports) */
export function pkcs1ToPkcs8(pkcs1: Uint8Array): Uint8Array<ArrayBuffer> {
  const version = [0x02, 0x01, 0x00];
  // AlgorithmIdentifier: rsaEncryption, NULL parameters
  const algorithm = [
    0x30, 0x0d, 0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01,
    0x01, 0x05, 0x00,
  ];
  const octet = [0x04, ...derLength(pkcs1.length)];
  const inner = version.length + algorithm.length + octet.length + pkcs1.length;
  const head = [0x30, ...derLength(inner), ...version, ...algorithm, ...octet];
  const out = new Uint8Array(head.length + pkcs1.length);
  out.set(head);
  out.set(pkcs1, head.length);
  return out;
}

const keys = new Map<string, Promise<CryptoKey>>();

function signingKey(pem: string): Promise<CryptoKey> {
  let key = keys.get(pem);
  if (!key) {
    const der = pemBytes(pem);
    const pkcs8 = /BEGIN RSA PRIVATE KEY/.test(pem) ? pkcs1ToPkcs8(der) : der;
    key = crypto.subtle.importKey(
      'pkcs8',
      pkcs8,
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
      false,
      ['sign']
    );
    keys.set(pem, key);
  }
  return key;
}

/** The App's own JWT (valid for 9 minutes, issued a minute back for clock
 *  drift, as GitHub recommends) */
export async function appJwt(
  appId: string,
  privateKey: string,
  nowSeconds: number
): Promise<string> {
  const enc = new TextEncoder();
  const header = b64url(
    enc.encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))
  );
  const payload = b64url(
    enc.encode(
      JSON.stringify({
        iat: nowSeconds - 60,
        exp: nowSeconds + 540,
        iss: appId,
      })
    )
  );
  const data = `${header}.${payload}`;
  const sig = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    await signingKey(privateKey),
    enc.encode(data)
  );
  return `${data}.${b64url(new Uint8Array(sig))}`;
}

export const githubHeaders = (token?: string): Record<string, string> => ({
  Accept: 'application/vnd.github+json',
  'X-GitHub-Api-Version': '2022-11-28',
  'User-Agent': 'paperwing-reports',
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
});

const tokens = new Map<string, { token: string; expires: number }>();

/** Forget cached tokens and keys (tests) */
export function resetGithubCache() {
  tokens.clear();
  keys.clear();
}

/**
 * An installation token for one repository with one permission (even if the
 * App had more, this token can't), reused until 5 minutes before it expires
 */
export async function installationToken(
  fetchFn: FetchFn,
  app: AppCredentials,
  repo: string,
  permissions: Record<string, 'read' | 'write'>,
  nowMs: number
): Promise<string> {
  const cacheKey = `${app.appId}/${app.installationId}/${repo}/${JSON.stringify(permissions)}`;
  const cached = tokens.get(cacheKey);
  if (cached && cached.expires - 5 * 60_000 > nowMs) return cached.token;
  const jwt = await appJwt(app.appId, app.privateKey, Math.floor(nowMs / 1000));
  const res = await fetchFn(
    `${API}/app/installations/${app.installationId}/access_tokens`,
    {
      method: 'POST',
      headers: { ...githubHeaders(jwt), 'Content-Type': 'application/json' },
      body: JSON.stringify({ repositories: [repo], permissions }),
    }
  );
  if (!res.ok)
    throw new GithubError(
      `GitHub refused the App's token request (${res.status})`,
      res.status
    );
  const json = (await res.json()) as { token: string; expires_at: string };
  tokens.set(cacheKey, {
    token: json.token,
    expires: Date.parse(json.expires_at) || nowMs + 50 * 60_000,
  });
  return json.token;
}

export class GithubError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

/** A GitHub REST call; throws GithubError unless it succeeded */
export async function github<T>(
  fetchFn: FetchFn,
  token: string | undefined,
  method: string,
  path: string,
  body?: unknown
): Promise<T> {
  const res = await fetchFn(`${API}${path}`, {
    method,
    headers: {
      ...githubHeaders(token),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok)
    throw new GithubError(
      `GitHub ${method} ${path}: ${res.status}`,
      res.status
    );
  return (res.status === 204 ? undefined : await res.json()) as T;
}
