/**
 * Large files between the page and the main process, a piece at a time.
 *
 * A message holds its whole contents in memory several times over (in the
 * page, on the way, and here), so a PDF of several hundred MB sent as one
 * took gigabytes, and one over 2 GB can't be read into one buffer at all.
 *
 * To here: the page adds pieces to a file in a folder of our own, then names
 * that file ({ staged: id }) where a handler takes the bytes of a small one.
 * From here: the page opens a file and reads its pieces.
 */
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const {
  SaveError,
  besideName,
  isBesideName,
  reasonFor,
  writable,
} = require('./save-file.cjs');

/** The largest piece either way */
const MAX_PIECE = 64 * 1024 * 1024;

/** @param {{ dir: string }} options the folder for files on their way */
function createPieces({ dir }) {
  /** id -> { file, target, handle, hash, size, done } */
  const incoming = new Map();
  /** id -> { handle, size, hash, read: how much was read in order } */
  const outgoing = new Map();

  /** The files being made beside documents: a crash would leave them there */
  const besideList = path.join(dir, 'beside.txt');
  let clearing = Promise.resolve();

  /** Files left by a crash (at launch, before any are made) */
  function clear() {
    clearing = (async () => {
      const list = await fsp.readFile(besideList, 'utf8').catch(() => '');
      for (const line of list.split('\n').filter(Boolean)) {
        try {
          const file = JSON.parse(line);
          if (isBesideName(file)) await fsp.rm(file, { force: true });
        } catch {
          // (cut short, or still in use)
        }
      }
      await fsp.rm(dir, { recursive: true, force: true });
    })().catch(() => {});
    return clearing;
  }

  /**
   * A file for what's coming. One to be saved as `target` is made beside it
   * and then takes its place: written once, and with the permissions a new
   * file in that folder gets (a file moved there would keep its old ones).
   */
  async function begin(target) {
    const id = crypto.randomUUID();
    const file = target ? besideName(target) : path.join(dir, `${id}.part`);
    // (said now, not after hundreds of MB)
    if (target && !(await writable(target, fsp)))
      throw new SaveError('read-only');
    try {
      await clearing;
      const noted = fsp.mkdir(dir, { recursive: true });
      // (a note for after a crash: saving can do without)
      if (target)
        await noted
          .then(() => fsp.appendFile(besideList, `${JSON.stringify(file)}\n`))
          .catch(() => {});
      else await noted;
      const handle = await fsp.open(file, 'wx', target ? 0o666 : 0o600);
      incoming.set(id, {
        file,
        target,
        handle,
        hash: crypto.createHash('sha256'),
        size: 0,
        done: false,
      });
      return id;
    } catch (err) {
      throw new SaveError(reasonFor(err), err);
    }
  }

  async function add(id, piece) {
    const f = incoming.get(id);
    if (!f || f.done || !(piece instanceof Uint8Array)) return false;
    if (piece.byteLength > MAX_PIECE) return false;
    try {
      // (one write may take only a part of it)
      for (let at = 0; at < piece.byteLength; ) {
        const { bytesWritten } = await f.handle.write(
          piece,
          at,
          piece.byteLength - at
        );
        at += bytesWritten;
      }
    } catch (err) {
      await drop(id);
      throw new SaveError(reasonFor(err), err);
    }
    f.hash.update(piece);
    f.size += piece.byteLength;
    return true;
  }

  /** All of it is here: its SHA-256 and size (null: not one of ours) */
  async function end(id) {
    const f = incoming.get(id);
    if (!f || f.done) return null;
    f.done = true;
    try {
      await f.handle.close();
    } catch (err) {
      await drop(id);
      throw new SaveError(reasonFor(err), err);
    }
    return { hash: f.hash.digest('hex'), size: f.size };
  }

  async function drop(id) {
    const f = incoming.get(id);
    if (!f) return;
    incoming.delete(id);
    if (!f.done) await f.handle.close().catch(() => {});
    await fsp.rm(f.file, { force: true }).catch(() => {});
  }

  /** What a handler was given: bytes as they are, or the file they're in
   *  (as writeAtomic takes them; made for `target`, it's moved there); null
   *  if it's neither */
  function given(data, target) {
    if (data instanceof Uint8Array) return data;
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    const f = typeof data?.staged === 'string' && incoming.get(data.staged);
    if (!f || !f.done) return null;
    return { file: f.file, move: !!target && f.target === target };
  }

  async function openFile(file) {
    const handle = await fsp.open(file, 'r');
    try {
      const { size } = await handle.stat();
      const id = crypto.randomUUID();
      outgoing.set(id, {
        handle,
        size,
        hash: crypto.createHash('sha256'),
        read: 0,
      });
      return { id, size };
    } catch (err) {
      await handle.close().catch(() => {});
      throw err;
    }
  }

  /** `length` bytes from `at` (null: the file got shorter meanwhile) */
  async function read(id, at, length) {
    const f = outgoing.get(id);
    if (!f || !Number.isSafeInteger(at) || at < 0) return null;
    if (!Number.isSafeInteger(length) || length < 0 || length > MAX_PIECE)
      return null;
    const piece = Buffer.allocUnsafeSlow(length);
    for (let got = 0; got < length; ) {
      const { bytesRead } = await f.handle.read(
        piece,
        got,
        length - got,
        at + got
      );
      if (!bytesRead) return null;
      got += bytesRead;
    }
    if (at === f.read) {
      f.hash.update(piece);
      f.read += length;
    }
    return piece;
  }

  /** Done reading it: the SHA-256 of what was read, if that was the whole
   *  file in order, else null */
  async function closeFile(id) {
    const f = outgoing.get(id);
    if (!f) return null;
    outgoing.delete(id);
    await f.handle.close().catch(() => {});
    return f.read === f.size ? f.hash.digest('hex') : null;
  }

  /** The page went away (reloaded, crashed): nothing of its is wanted */
  async function abandon() {
    await Promise.all([
      ...[...incoming.keys()].map(drop),
      ...[...outgoing.keys()].map(closeFile),
    ]);
  }

  return {
    clear,
    begin,
    add,
    end,
    drop,
    given,
    openFile,
    read,
    closeFile,
    abandon,
  };
}

module.exports = { createPieces, MAX_PIECE };
