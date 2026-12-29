/**
 * Pages dragged out of the window: a PDF of them goes to the desktop, a
 * folder, an email or another app, as a file dragged from File Explorer or
 * Finder does.
 *
 * The page hands over the PDF once the pointer leaves the thumbnails
 * (prepare), and asks for the system's drag once it leaves the window
 * (start). The file is a copy in a folder of its own, made as Share makes
 * its copies (share.cjs) and kept a day: what it's dropped on may read it
 * later. One that was never dragged out goes at once (discard).
 *
 * The page is only given the file's path to know it by, if it's dragged
 * back into the window; start takes the copy's id, never a path.
 *
 * Windows and Linux say when the drag is over (startDrag returns then); a
 * Mac doesn't (`ended`: false), so the page goes by the pointer there.
 *
 * With `logFile` (PAPERWING_DRAG_DRY_RUN: development builds, the benches)
 * what would be dragged is written there instead: a real drag takes the
 * computer's own pointer.
 */
'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');

/**
 * @param {{
 *   writeCopy: (name: string, data: any) => Promise<string>,
 *   picture: (png: Uint8Array | null, scale: number) => any,
 *   logFile?: string | null,
 *   platform?: string,
 * }} deps `picture` makes the image under the pointer (never an empty one:
 *   startDrag refuses it)
 */
function createDragOut({
  writeCopy,
  picture,
  logFile = null,
  platform = process.platform,
}) {
  /** The copy made last: { id, file, icon, started } */
  let copy = null;
  /** How many were asked for: one overtaken by a later one isn't kept */
  let asked = 0;

  /** Removes a copy that was never dragged out, with its folder */
  function forget(old) {
    if (!old || old.started) return Promise.resolve();
    const own = path.dirname(old.file);
    return (
      fsp
        .rm(own, { recursive: true, force: true })
        // (and the folder of all the copies, if that leaves it empty: on Linux
        // it's in Downloads)
        .then(() => fsp.rmdir(path.dirname(own)))
        .catch(() => {})
    );
  }

  /** The pages' PDF, ready to drag: its id, and its path to know it by
   *  (null: another was asked for meanwhile) */
  async function prepare(name, data, png, scale) {
    const turn = ++asked;
    const old = copy;
    copy = null;
    void forget(old);
    const file = await writeCopy(name, data);
    const made = {
      id: crypto.randomUUID(),
      file,
      icon: picture(png, scale),
      started: false,
    };
    if (turn !== asked) {
      void forget(made);
      return null;
    }
    copy = made;
    return { id: made.id, file };
  }

  /** The system's drag, from where the pointer is; the button is down */
  function start(id, contents) {
    if (!copy || copy.id !== id) return { ok: false, ended: true };
    copy.started = true;
    if (logFile) {
      fs.appendFileSync(logFile, `${JSON.stringify({ file: copy.file })}\n`);
      return { ok: true, ended: false };
    }
    try {
      contents.startDrag({ file: copy.file, icon: copy.icon });
      return { ok: true, ended: platform !== 'darwin' };
    } catch {
      return { ok: false, ended: true };
    }
  }

  /** The pages stayed in the window */
  async function discard(id) {
    if (!copy || copy.id !== id || copy.started) return;
    const old = copy;
    copy = null;
    await forget(old);
  }

  /** Paperwing quits: a copy never dragged out doesn't stay behind */
  function dispose() {
    if (!copy || copy.started) return;
    const own = path.dirname(copy.file);
    try {
      fs.rmSync(own, { recursive: true, force: true });
      fs.rmdirSync(path.dirname(own));
    } catch {
      /* (there are other copies; or it's swept with them) */
    }
    copy = null;
  }

  return { prepare, start, discard, dispose };
}

module.exports = { createDragOut };
