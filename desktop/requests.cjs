'use strict';
/**
 * Request signature: a copy of each PDF sent to be signed, exactly as it was
 * attached to the email, so that what comes back can be checked against it.
 * They stay on this computer, in the profile (two files each: <id>.pdf, and
 * <id>.json with its name, who it went to, when, and where the sender's own
 * document is), for a year; Preferences lists them, to delete one or all.
 */
const { constants } = require('node:fs');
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
        // (half a character, where it was cut, can't go in a link)
        .replace(/\p{Cs}/gu, '')
    : '';

/** One plain address, or '' (as emailAddress in src/acro/sign-request):
 *  nothing in it can add a recipient, or an option to an email app */
function address(v) {
  // (nor anything in it that can't be seen)
  if (typeof v !== 'string' || /\p{C}/u.test(v.trim())) return '';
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
    body:
      typeof v?.body === 'string'
        ? v.body.slice(0, 5000).replace(/\p{Cs}/gu, '')
        : '',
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

  /** The sender's own documents a request went out from, the latest first */
  const PATHS = 5;
  const pathsOf = (v) =>
    (Array.isArray(v) ? v : [])
      .filter((p) => typeof p === 'string' && path.isAbsolute(p))
      .slice(0, PATHS);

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
  async function keep(id, { name, to, path: own }, data) {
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
          paths: pathsOf([own]),
        })
      );
    } catch (err) {
      await gone(id).catch(() => {});
      throw err;
    }
    void sweep().catch(() => {});
  }

  /** The copy's file, the name it was sent under and the sender's own
   *  documents, or null */
  async function find(id) {
    if (typeof id !== 'string' || !ID.test(id)) return null;
    const r = (await list()).find((x) => x.id === id);
    if (!r) return null;
    const { paths } = JSON.parse(await fsp.readFile(note(id), 'utf8'));
    return { file: pdf(id), name: r.name, paths: pathsOf(paths) };
  }

  /** The sender saved their document, with the request in it, here */
  async function savedAs(id, file) {
    const kept = await find(id);
    if (!kept || !pathsOf([file]).length) return false;
    const r = JSON.parse(await fsp.readFile(note(id), 'utf8'));
    const paths = pathsOf([file, ...kept.paths.filter((p) => p !== file)]);
    await write(note(id), JSON.stringify({ ...r, paths }));
    return true;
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

  return { list, sweep, keep, find, savedAs, remove, clear };
}

/** Puts a file in a folder under this name, or the first free one after it
 *  ("Agreement signed (2).pdf"): never over another. `data`: its bytes, or
 *  `{ file }` */
async function putBeside(dir, name, data) {
  const base = name.replace(/\.pdf$/i, '');
  for (let n = 1; n < 1000; n++) {
    const file = path.join(dir, n === 1 ? `${base}.pdf` : `${base} (${n}).pdf`);
    try {
      if (data.file)
        await fsp.copyFile(data.file, file, constants.COPYFILE_EXCL);
      else await fsp.writeFile(file, Buffer.from(data), { flag: 'wx' });
      return file;
    } catch (err) {
      if (err?.code !== 'EEXIST') throw err;
    }
  }
  throw new Error('no free name');
}

module.exports = { createRequests, address, mailOf, putBeside, KEEP_MS };
