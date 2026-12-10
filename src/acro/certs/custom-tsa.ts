/**
 * Custom timestamp servers (Add a timestamp's and the Sign dialog's
 * "Custom server…"): a company's own server, perhaps with a username and
 * password. The login goes to the main process (desktop/tsa-logins.cjs),
 * which adds it to requests for exactly that address; the hidden tool
 * page and the signing code only ever see the address.
 */
import { desktop } from '../desktop';

export interface CustomServer {
  url: string;
  username: string;
  /** Blank: the one Paperwing remembered (or none) */
  password: string;
  remember: boolean;
  allowHttp: boolean;
}

export const CUSTOM_TSA = 'custom';

const hostOf = (url: string) => {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
};

/** The address as typed, made whole: "tsa.example.com/tsr" gets https:// */
export function customUrl(raw: unknown): string {
  const t = String(raw ?? '').trim();
  if (!t) return '';
  return /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
}

/**
 * Use this server for the next timestamp. Resolves with a message to show
 * instead (what's wrong with it), or null. `note` is said beside it (the
 * password couldn't be remembered).
 */
export async function useCustomServer(
  s: CustomServer
): Promise<{ error: string | null; note?: string }> {
  const bridge = desktop?.timestampServers;
  if (!bridge)
    return { error: 'A custom timestamp server needs the desktop app.' };
  const url = customUrl(s.url);
  const res = await bridge.set({
    url,
    username: s.username.trim(),
    password: s.password || null,
    remember: s.remember,
    allowHttp: s.allowHttp,
  });
  // (spelled out: the project's settings don't narrow on `ok`)
  if (!res.ok) return { error: (res as { error: string }).error };
  return {
    error: null,
    note: (res as { notRemembered?: boolean }).notRemembered
      ? 'This computer can’t keep the password safely, so Paperwing will forget it when it quits.'
      : undefined,
  };
}

/** Stop remembering this server's password (it's kept until Paperwing
 *  quits) */
export function forgetPassword(
  url: unknown,
  username: unknown,
  allowHttp: boolean
): void {
  const bridge = desktop?.timestampServers;
  const u = customUrl(url);
  const name = String(username ?? '').trim();
  if (!bridge || !u || !name) return;
  void bridge
    .set({ url: u, username: name, password: null, remember: false, allowHttp })
    .catch(() => {});
}

/**
 * Why a timestamp from a custom server failed, in plain words, from how
 * the server answered (null: nothing more to say than the error itself)
 */
export async function explainCustomFailure(
  url: unknown,
  /** A username was given */
  withLogin: boolean
): Promise<string | null> {
  const bridge = desktop?.timestampServers;
  const u = customUrl(url);
  if (!bridge || !u) return null;
  const status: number | 'redirect' | 'unreachable' | null = await bridge
    .status(u)
    .catch((): null => null);
  const host = hostOf(u);
  if (status === null) return null;
  if (status === 'redirect')
    return `The timestamp server (${host}) sent Paperwing to another address. Enter the address it moved to (often its https:// address).`;
  if (status === 'unreachable')
    return `Couldn’t reach the timestamp server (${host}). Check its address and your connection.`;
  if ((status === 401 || status === 407) && !withLogin)
    return `The timestamp server (${host}) asks for a username and password. Enter them and try again.`;
  if (status === 401 || status === 407)
    return `The timestamp server (${host}) didn’t accept the username or password. Check them and try again.`;
  if (status === 403)
    return `The timestamp server (${host}) refused access (403). Check the login, or ask whoever runs it.`;
  if (status === 404)
    return `The timestamp server (${host}) has nothing at that address (404). Check the address.`;
  if (status >= 300)
    return `The timestamp server (${host}) answered with an error (${status}).`;
  return null;
}
