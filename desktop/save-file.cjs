/**
 * Writing a file whole or not at all (main.cjs): to a temporary file of its
 * own beside it, flushed to disk, then renamed over the old one, so a crash
 * or a full disk can't leave a half-written PDF.
 *
 * Windows refuses the rename while another app has the file open (a viewer,
 * a sync client, an antivirus scan), and over a read-only file. A lock that
 * goes within a few seconds is waited for; otherwise the error says why
 * (SaveError.reason), and the old file is left as it was.
 *
 * The file is never rewritten in place instead: the app holding it open
 * would read a half-written PDF, and a crash part-way through would leave a
 * damaged one, which is what the temporary file is there to prevent.
 */
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const IS_WIN = process.platform === 'win32';

/** Waits between tries of the rename while the file is in use (about 3 s) */
const RETRY_DELAYS = [50, 100, 150, 200, 300, 400, 500, 600, 700];

/**
 * Why a save failed, in the error's message too, as "[save:<reason>]" (an
 * error sent to the page keeps only its message):
 * - in-use: another app has the file open
 * - read-only: the file is read-only
 * - no-access: the folder can't be written to
 * - disk-full: no space left
 * - missing: the folder isn't there (a drive removed, a folder renamed)
 * - failed: anything else
 * The message never names the file (it can go into a report).
 */
class SaveError extends Error {
  constructor(reason, cause) {
    super(`[save:${reason}] ${cause?.code ?? cause?.message ?? ''}`.trim());
    this.name = 'SaveError';
    this.reason = reason;
    this.code = cause?.code;
  }
}

/** Errors a rename gets while another app holds the file (Windows) */
const lockedCode = (code) =>
  code === 'EBUSY' || (IS_WIN && (code === 'EPERM' || code === 'EACCES'));

/** Whether the file there may be written (false: read-only) */
async function writable(filePath, fs) {
  try {
    await fs.access(filePath, fsp.constants.W_OK);
    return true;
  } catch (err) {
    return err.code === 'ENOENT';
  }
}

function reasonFor(err) {
  switch (err?.code) {
    case 'ENOSPC':
    case 'EDQUOT':
      return 'disk-full';
    case 'ENOENT':
    case 'ENOTDIR':
      return 'missing';
    case 'EACCES':
    case 'EPERM':
    case 'EROFS':
      return 'no-access';
    case 'EBUSY':
      return 'in-use';
    default:
      return 'failed';
  }
}

/** A temporary file's name, beside the file it's to replace */
const besideName = (filePath) =>
  `${filePath}.paperwing-${process.pid}-${crypto
    .randomBytes(4)
    .toString('hex')}.tmp`;

/** Whether a path is one of those (and nothing else) */
const isBesideName = (file) =>
  typeof file === 'string' &&
  path.isAbsolute(file) &&
  /\.paperwing-\d+-[0-9a-f]{8}\.tmp$/.test(file);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Writes to the same file one after another (two saves in a row) */
const writing = new Map();

/**
 * Writes `data` to `filePath` whole or not at all: bytes, or `{ file }` with
 * the same contents (a large document, pieces.cjs). That one is copied, or,
 * with `move`, takes the file's place itself. Rejects with a SaveError. `options.fs` and `options.delays` are for tests.
 */
function writeAtomic(filePath, data, options = {}) {
  const fs = options.fs ?? fsp;
  const delays = options.delays ?? RETRY_DELAYS;
  const key = IS_WIN
    ? path.resolve(filePath).toLowerCase()
    : path.resolve(filePath);
  const run = async () => {
    // A read-only file stays as it is (on macOS and Linux the rename would
    // replace it, as the folder allows it)
    if (!(await writable(filePath, fs))) throw new SaveError('read-only');
    const from = data instanceof Uint8Array ? null : data?.file;
    const move = !!from && data.move === true;
    const tmp = move ? from : besideName(filePath);
    let written = false;
    try {
      if (from && !move) await fs.copyFile(from, tmp);
      const handle = await fs.open(tmp, from ? 'r+' : 'w');
      try {
        if (!from)
          await handle.writeFile(
            data instanceof Uint8Array
              ? Buffer.from(data.buffer, data.byteOffset, data.byteLength)
              : Buffer.from(data)
          );
        await handle.sync();
      } finally {
        await handle.close();
      }
      written = true;
      for (let i = 0; ; i++) {
        try {
          await fs.rename(tmp, filePath);
          return;
        } catch (err) {
          if (!lockedCode(err.code)) throw err;
          // (read-only since: no use waiting)
          if (!(await writable(filePath, fs)))
            throw new SaveError('read-only', err);
          if (i >= delays.length) throw new SaveError('in-use', err);
          await sleep(delays[i]);
        }
      }
    } catch (err) {
      await fs.rm(tmp, { force: true }).catch(() => {});
      if (err instanceof SaveError) throw err;
      // (the rename of a written file failed: the old file is the problem)
      throw new SaveError(
        written && lockedCode(err.code) ? 'in-use' : reasonFor(err),
        err
      );
    }
  };
  const next = (writing.get(key) ?? Promise.resolve()).then(run, run);
  const settled = next.catch(() => {});
  writing.set(key, settled);
  void settled.then(() => {
    if (writing.get(key) === settled) writing.delete(key);
  });
  return next;
}

module.exports = {
  writeAtomic,
  besideName,
  isBesideName,
  writable,
  SaveError,
  reasonFor,
  RETRY_DELAYS,
};
