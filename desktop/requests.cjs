'use strict';
/**
 * Request signature: a copy of each PDF sent to be signed, exactly as it was
 * attached to the email, so that what comes back can be checked against it.
 * They stay on this computer, in the profile (two files each: <id>.pdf, and
 * <id>.json with its name, who it went to and when), for a year; Preferences
 * lists them, to delete one or all.
 */
const fsp = require('node:fs/promises');
const path = require('node:path');

/** Sent copies are kept this long */
const KEEP_MS = 365 * 24 * 60 * 60 * 1000;
/** A request's id, as the page makes it (also its files' name) */
const ID = /^[\w-]{8,64}$/;

const line = (v, max) =>
  typeof v === 'string'
    ? v
        .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ')
        .trim()
        .slice(0, max)
    : '';

/** One plain address, or '' (as emailAddress in src/acro/sign-request):
 *  nothing in it can add a recipient, or an option to an email app */
function address(v) {
  const t = line(v, 254);
  return /^[^\s@,;:<>()[\]\\"?&%-][^\s@,;:<>()[\]\\"?&%]*@[^\s@,;:<>()[\]\\"?&%]+$/.test(
    t
  )
    ? t
    : '';
}

/** The email, as the page wrote it */
function mailOf(v) {
  return {
    to: address(v?.to),
    subject: line(v?.subject, 300),
    body: typeof v?.body === 'string' ? v.body.slice(0, 5000) : '',
  };
}

/**
 * @param {{
 *   dir: string,
 *   write: (file: string, data: any) => Promise<unknown>,
 *   now?: () => number,
 * }} o  `write`: writes a file whole or not at all (save-file.cjs)
 */
function createRequests({ dir, write, now = Date.now }) {
  const pdf = (id) => path.join(dir, `${id}.pdf`);
  const note = (id) => path.join(dir, `${id}.json`);
  const gone = (id) =>
    Promise.all(
      [pdf(id), note(id)].map((f) => fsp.rm(f, { force: true, maxRetries: 3 }))
    );

  /** Each copy kept, latest first */
  async function list() {
    const names = await fsp.readdir(dir).catch(() => []);
    const all = await Promise.all(
      names
        .filter((n) => n.endsWith('.json'))
        .map(async (n) => {
          const id = n.slice(0, -5);
          if (!ID.test(id) || !names.includes(`${id}.pdf`)) return null;
          try {
            const r = JSON.parse(await fsp.readFile(note(id), 'utf8'));
            const sent = Date.parse(r.sent);
            if (Number.isNaN(sent)) return null;
            return {
              id,
              name: line(r.name, 255) || 'Document.pdf',
              to: line(r.to, 254),
              sent: new Date(sent).toISOString(),
            };
          } catch {
            return null;
          }
        })
    );
    return all.filter(Boolean).sort((a, b) => (a.sent < b.sent ? 1 : -1));
  }

  /** Removes the copies kept for a year */
  async function sweep() {
    for (const r of await list())
      if (now() - Date.parse(r.sent) > KEEP_MS)
        await gone(r.id).catch(() => {});
  }

  /** Keeps what's about to be sent: its bytes, or a large one's `{ file }`
   *  (pieces.cjs). Throws if it couldn't be */
  async function keep(id, { name, to }, data) {
    if (!ID.test(id)) throw new Error('bad request id');
    await fsp.mkdir(dir, { recursive: true, mode: 0o700 });
    try {
      await write(pdf(id), data);
      await write(
        note(id),
        JSON.stringify({
          name: line(name, 255),
          to: line(to, 254),
          sent: new Date(now()).toISOString(),
        })
      );
    } catch (err) {
      await gone(id).catch(() => {});
      throw err;
    }
    void sweep().catch(() => {});
  }

  /** The copy's file and the name it was sent under, or null */
  async function find(id) {
    if (typeof id !== 'string' || !ID.test(id)) return null;
    const r = (await list()).find((x) => x.id === id);
    return r ? { file: pdf(id), name: r.name } : null;
  }

  async function remove(id) {
    if (typeof id !== 'string' || !ID.test(id)) return false;
    await gone(id);
    return true;
  }

  async function clear() {
    for (const n of await fsp.readdir(dir).catch(() => []))
      if (ID.test(n.replace(/\.(pdf|json)$/, '')))
        await fsp.rm(path.join(dir, n), { force: true, maxRetries: 3 });
    return true;
  }

  return { list, sweep, keep, find, remove, clear };
}

module.exports = { createRequests, address, mailOf, KEEP_MS };
