/**
 * Report a problem, main-process side (PLAN-BUG-REPORTS.md):
 * - screenshots of the window (webContents.capturePage: no OS permission)
 * - screen recordings of the window: the page's frames (beginFrameSubscription,
 *   no OS permission either), with the cursor and clicks, streamed to the
 *   page, which encodes them (src/acro/report/recorder.ts). A small Stop
 *   window floats over the app and isn't part of the recording.
 * - sending to the relay (relay/), with upload progress; reports that can't
 *   be sent wait in an outbox and go when the connection is back
 * - My reports (what was sent, its issue, and the maintainer's replies),
 *   and the last crash
 * - a fallback: the report's pictures saved to a folder, for GitHub
 */
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');

const RELAY = 'https://report.paperwingapp.com';
/** The relay checks these too (relay/src/report.ts LIMITS) */
const MAX_TOTAL = 45 * 1024 * 1024;
const FILE_NAME = /^(image-[1-5]|video|poster)$/;
/** Recording: frames sent to the page, and the longest recording */
const FPS = 12;
const MAX_WIDTH = 1600;
const MAX_SECONDS = 60;
/** Give up on an upload that hasn't moved for this long */
const STALL_MS = 60_000;
const RETRY_EVERY_MS = 10 * 60_000;
/** Crashes worth asking about (not a normal exit, not the user killing it) */
const CRASH_REASONS = new Set([
  'crashed',
  'oom',
  'abnormal-exit',
  'launch-failed',
  'integrity-failure',
]);

const TYPES = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  mp4: 'video/mp4',
  webm: 'video/webm',
};
const EXT = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
  gif: 'gif',
  mp4: 'mp4',
  webm: 'webm',
};

/** What a file is, by its first bytes (as the relay checks it) */
function sniff(b) {
  if (b.length < 12) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47)
    return 'png';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg';
  if (
    b.toString('latin1', 0, 4) === 'RIFF' &&
    b.toString('latin1', 8, 12) === 'WEBP'
  )
    return 'webp';
  if (b.toString('latin1', 0, 4) === 'GIF8') return 'gif';
  if (b.toString('latin1', 4, 8) === 'ftyp') return 'mp4';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3)
    return 'webm';
  return null;
}

/** Linux's own name for itself ("Ubuntu 24.04.1 LTS"), from os-release */
function linuxName(read = (f) => fs.readFileSync(f, 'utf8')) {
  for (const file of ['/etc/os-release', '/usr/lib/os-release']) {
    try {
      const m = /^PRETTY_NAME=(["']?)(.*?)\1\s*$/m.exec(read(file));
      if (m?.[2]) return m[2].slice(0, 80);
    } catch {
      // (the next one)
    }
  }
  return 'Linux';
}

/** The operating system, as people know it ("Windows 11", "macOS 15.2",
 *  "Ubuntu 24.04 LTS … GNOME, Wayland") */
function systemName(
  process_ = process,
  release = os.release(),
  readFile = undefined
) {
  const arch = process_.arch;
  if (process_.platform === 'win32') {
    const build = Number(release.split('.')[2]) || 0;
    return `Windows ${build >= 22000 ? '11' : '10'} (${release}), ${arch}`;
  }
  if (process_.platform === 'darwin') {
    const v =
      typeof process_.getSystemVersion === 'function'
        ? process_.getSystemVersion()
        : release;
    return `macOS ${v}, ${arch}`;
  }
  if (process_.platform === 'linux') {
    // The desktop and display server: where Linux differs most
    const env = process_.env ?? {};
    const desktop = [env.XDG_CURRENT_DESKTOP, env.XDG_SESSION_TYPE]
      .filter(Boolean)
      .map((v) => String(v).slice(0, 40))
      .join(', ');
    return `${linuxName(readFile)} (${release}), ${arch}${desktop ? `, ${desktop}` : ''}`;
  }
  return `${process_.platform} ${release}, ${arch}`;
}

/** A multipart/form-data body, built whole (reports are at most 45 MB) */
function multipart(fields, files) {
  const boundary = `----paperwing${crypto.randomBytes(12).toString('hex')}`;
  const parts = [];
  for (const [name, value] of Object.entries(fields))
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n` +
          `Content-Type: application/json; charset=utf-8\r\n\r\n`
      ),
      Buffer.from(value, 'utf8'),
      Buffer.from('\r\n')
    );
  for (const f of files)
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${f.name}"; ` +
          `filename="${f.name}.${EXT[f.kind]}"\r\nContent-Type: ${TYPES[f.kind]}\r\n\r\n`
      ),
      f.data,
      Buffer.from('\r\n')
    );
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    body: Buffer.concat(parts),
    type: `multipart/form-data; boundary=${boundary}`,
  };
}

/* The maintainer's replies (My reports) ---------------------------------- */

/** Replies kept per report, and the most of one reply's text kept (the
 *  relay sends at most 10 of 1,500 characters: relay/src/replies.ts) */
const MAX_REPLIES = 10;
const MAX_REPLY_CHARS = 2000;
/** A "Same problem" report is a comment on someone else's issue: replies
 *  from before it aren't to its reporter. Known from the comment itself;
 *  only for one sent before 2.2 without either, the computer's clock, with
 *  an hour's grace */
const COMMENT_GRACE_MS = 3_600_000;
/** Seen and told-about reply ids kept per report (a reply that drops out
 *  of the relay's newest ten and comes back isn't new again) */
const MAX_MARKS = 500;
/** The reporter's own replies (relay/src/reply.ts): characters of one, and
 *  how many are kept per report */
const MAX_MINE_CHARS = 2000;
const MAX_MINE = 20;
/** A report's reply token, as the relay makes it */
const REPLY_TOKEN = /^[A-Za-z0-9_-]{32}$/;

/** A report as the page sees it: its reply token stays here (the page only
 *  learns whether the report can be replied to) */
function forPage(r) {
  if (!r || typeof r !== 'object') return r;
  const { replyToken, ...rest } = r;
  return { ...rest, canReply: REPLY_TOKEN.test(String(replyToken ?? '')) };
}

/** A relay answer to a report, for the page: no reply token */
function withoutToken(result) {
  if (!result || typeof result !== 'object') return result;
  const { replyToken: _token, ...rest } = result;
  return rest;
}

/** Where a "Same problem" report starts: replies after it are to its
 *  reporter. GitHub's comment ids only grow, so the comment's id (in its
 *  link) is exact; else when GitHub says it was posted */
function commentStart(r) {
  const id = /#issuecomment-(\d+)$/.exec(String(r.url ?? ''))?.[1];
  if (id && Number.isSafeInteger(Number(id))) return (x) => x.id > Number(id);
  const at = Date.parse(r.commentedAt);
  if (Number.isFinite(at)) return (x) => Date.parse(x.createdAt) > at;
  const since = (Number(r.sentAt) || 0) - COMMENT_GRACE_MS;
  return (x) => Date.parse(x.createdAt) >= since;
}

/** Text as text: no control characters, no direction overrides, not too
 *  long (the page shows it with textContent, never as markup) */
function plainText(value, max) {
  return Array.from(
    String(value ?? '')
      .replace(/\r\n?/g, '\n')
      .replace(
        // eslint-disable-next-line no-control-regex
        /[\u0000-\u0008\u000b-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g,
        ''
      )
  )
    .slice(0, max)
    .join('')
    .trim();
}

/** A reply from the relay, checked: only the fields expected, as text, a
 *  link only to GitHub; null if it isn't one */
function cleanReply(r) {
  if (!r || typeof r !== 'object') return null;
  const id = Number(r.id);
  const created = Date.parse(r.createdAt);
  if (!Number.isSafeInteger(id) || id <= 0 || !Number.isFinite(created))
    return null;
  const text = plainText(r.text, MAX_REPLY_CHARS);
  if (!text) return null;
  const updated = Date.parse(r.updatedAt);
  const url =
    typeof r.url === 'string' && /^https:\/\/github\.com\/[^\s]*$/.test(r.url)
      ? r.url.slice(0, 300)
      : null;
  return {
    id,
    author: plainText(r.author, 60).replace(/\s+/g, ' ') || 'Maintainer',
    createdAt: new Date(created).toISOString(),
    updatedAt: new Date(
      Number.isFinite(updated) && updated > created ? updated : created
    ).toISOString(),
    text,
    ...(r.truncated === true ? { truncated: true } : {}),
    url,
  };
}

/**
 * Puts what the relay said about replies into My reports' list (changes
 * `list`; true if anything changed). An issue's replies replace those kept
 * (an edited reply is updated, a deleted one goes); an issue the relay
 * said nothing about keeps its own (offline, GitHub down, an older relay).
 * `gone`: issues no longer on GitHub (deleted): their reports are marked,
 * their replies kept, until the issue is back.
 */
function mergeReplies(list, issues, gone = []) {
  if (!issues || typeof issues !== 'object') return false;
  const goneSet = new Set(Array.isArray(gone) ? gone.map(Number) : []);
  let changed = false;
  for (const r of list) {
    const s = issues[r.issue];
    if (goneSet.has(Number(r.issue))) {
      if (!r.gone) changed = r.gone = true;
      continue;
    }
    if (s && typeof s === 'object' && r.gone) {
      delete r.gone;
      changed = true;
    }
    if (!s || typeof s !== 'object' || !Array.isArray(s.replies)) continue;
    const after = r.comment ? commentStart(r) : () => true;
    const replies = s.replies
      .slice(-MAX_REPLIES * 2)
      .map(cleanReply)
      .filter((x) => x && after(x))
      .sort(
        (a, b) =>
          Date.parse(a.createdAt) - Date.parse(b.createdAt) || a.id - b.id
      )
      .slice(-MAX_REPLIES);
    const older = Math.min(
      1000,
      Math.max(0, Math.floor(Number(s.olderReplies) || 0))
    );
    // (a "Same problem" report's earlier replies were to someone else)
    const earlier = !r.comment && s.earlierOnGithub === true;
    // Seen and told-about marks stay (the newest), even for replies not
    // in this answer: one that comes back isn't new again
    const marks = (a) =>
      Array.isArray(a)
        ? [...new Set(a.filter((id) => Number.isSafeInteger(id)))].slice(
            -MAX_MARKS
          )
        : [];
    const next = {
      replies,
      olderReplies: r.comment ? 0 : older,
      ...(earlier ? { earlierOnGithub: true } : {}),
      seen: marks(r.seen),
      notified: marks(r.notified),
    };
    const before = JSON.stringify({
      replies: r.replies ?? null,
      olderReplies: r.olderReplies ?? 0,
      ...(r.earlierOnGithub ? { earlierOnGithub: true } : {}),
      seen: r.seen ?? [],
      notified: r.notified ?? [],
    });
    if (before !== JSON.stringify(next)) {
      delete r.earlierOnGithub;
      Object.assign(r, next);
      changed = true;
    }
  }
  return changed;
}

/** Marks a report's replies (all it has now) in `field` ("seen", or
 *  "notified": the app told about them once); true if anything changed */
function markReplies(list, reportIds, field) {
  const wanted = new Set(
    (Array.isArray(reportIds) ? reportIds : [reportIds]).map(String)
  );
  let changed = false;
  for (const r of list) {
    if (!wanted.has(String(r.reportId)) || !Array.isArray(r.replies)) continue;
    const had = new Set(Array.isArray(r[field]) ? r[field] : []);
    const all = r.replies.map((x) => x.id);
    if (all.every((id) => had.has(id))) continue;
    r[field] = [...new Set([...had, ...all])].slice(-MAX_MARKS);
    changed = true;
  }
  return changed;
}

/**
 * @param {{
 *   app: Electron.App, BrowserWindow: typeof Electron.BrowserWindow,
 *   net: Electron.Net, screen: Electron.Screen, shell: Electron.Shell,
 *   window: () => Electron.BrowserWindow | null,
 *   version: string, install: string, trace: (what: string) => void,
 *   relayUrl?: string,
 * }} o
 */
function createReporting(o) {
  const relay = (o.relayUrl || RELAY).replace(/\/+$/, '');
  const dataDir = () => o.app.getPath('userData');
  const outboxDir = () => path.join(dataDir(), 'report-outbox');
  const historyFile = () => path.join(dataDir(), 'reports.json');
  const crashFile = () => path.join(dataDir(), 'last-crash.json');
  const send = (channel, ...args) => {
    const w = o.window();
    if (w && !w.isDestroyed()) w.webContents.send(channel, ...args);
  };

  /* Details ------------------------------------------------------------ */

  function details() {
    const w = o.window();
    const display = w
      ? o.screen.getDisplayMatching(w.getBounds())
      : o.screen.getPrimaryDisplay();
    return {
      version: o.version,
      install: o.install,
      system: systemName(),
      display: `${display.size.width}×${display.size.height} at ${Math.round(display.scaleFactor * 100)}%`,
    };
  }

  /* Screenshots ------------------------------------------------------- */

  async function capture() {
    const w = o.window();
    if (!w || w.isDestroyed()) throw new Error('No window');
    const image = await w.webContents.capturePage();
    return image.toPNG();
  }

  /* Recording --------------------------------------------------------- */

  let rec = null;

  function pillHtml() {
    const style = `
      html,body{margin:0;height:100%;background:transparent;overflow:hidden;
        font:13px system-ui,-apple-system,"Segoe UI",sans-serif;user-select:none}
      .pill{box-sizing:border-box;height:100%;display:flex;align-items:center;gap:10px;
        padding:0 6px 0 14px;border-radius:999px;background:rgba(28,28,30,.92);color:#fff;
        -webkit-app-region:drag}
      .dot{width:10px;height:10px;border-radius:50%;background:#ff453a;
        animation:b 1.2s ease-in-out infinite}
      @keyframes b{50%{opacity:.35}}
      #t{font-variant-numeric:tabular-nums;min-width:36px}
      button{-webkit-app-region:no-drag;box-sizing:border-box;display:inline-flex;
        align-items:center;justify-content:center;height:28px;margin:0;padding:0 14px;
        border:0;border-radius:999px;background:#fff;color:#111;font:inherit;
        font-weight:600;line-height:1;cursor:pointer}
      button:hover{background:#e5e5ea}
      button:focus{outline:none}
      button:focus-visible{outline:2px solid rgba(255,255,255,.7);outline-offset:2px}`;
    return `<!doctype html><meta charset="utf-8"><title>Recording</title>
      <style>${style}</style>
      <div class="pill" role="toolbar" aria-label="Screen recording">
        <span class="dot" aria-hidden="true"></span>
        <span id="t" aria-live="off">0:00</span>
        <button id="stop" autofocus>Stop recording</button>
      </div>
      <script>document.getElementById('stop').onclick=()=>window.close()</script>`;
  }

  function startRecording() {
    const w = o.window();
    if (!w || w.isDestroyed()) return { ok: false, error: 'No window' };
    if (rec) return { ok: false, error: 'Already recording' };
    const wc = w.webContents;
    const state = {
      latest: null,
      fresh: false,
      clicks: [],
      started: Date.now(),
      timer: null,
      clock: null,
      pill: null,
      stopping: false,
    };
    rec = state;

    wc.beginFrameSubscription(false, (image) => {
      state.latest = image;
      state.fresh = true;
    });
    const onInput = (_e, input) => {
      if (input.type === 'mouseDown')
        state.clicks.push({ x: input.x, y: input.y });
    };
    wc.on('input-event', onInput);
    state.offInput = () => wc.removeListener('input-event', onInput);

    // Frames go to the page 12 times a second: the newest one if the page
    // repainted, or just the cursor if it didn't
    state.timer = setInterval(
      () => {
        if (w.isDestroyed()) return stopRecording('closed');
        const bounds = w.getContentBounds();
        const p = o.screen.getCursorScreenPoint();
        const cursor =
          p.x >= bounds.x &&
          p.y >= bounds.y &&
          p.x < bounds.x + bounds.width &&
          p.y < bounds.y + bounds.height
            ? { x: p.x - bounds.x, y: p.y - bounds.y }
            : null;
        let jpeg = null;
        let size = null;
        if (state.fresh && state.latest) {
          state.fresh = false;
          let img = state.latest;
          const s = img.getSize();
          if (s.width > MAX_WIDTH)
            img = img.resize({ width: MAX_WIDTH, quality: 'good' });
          size = img.getSize();
          jpeg = img.toJPEG(82);
        }
        send('paperwing:report-frame', {
          t: Date.now() - state.started,
          jpeg,
          width: size?.width ?? null,
          height: size?.height ?? null,
          viewWidth: bounds.width,
          viewHeight: bounds.height,
          cursor,
          clicks: state.clicks.splice(0),
        });
        if (Date.now() - state.started >= MAX_SECONDS * 1000)
          stopRecording('limit');
      },
      Math.round(1000 / FPS)
    );

    // The Stop button floats over the top of the window; closing it stops
    const b = w.getContentBounds();
    const pill = new o.BrowserWindow({
      parent: w,
      width: 236,
      height: 44,
      x: Math.round(b.x + b.width / 2 - 118),
      y: b.y + 12,
      frame: false,
      transparent: true,
      resizable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: true,
      focusable: true,
      show: false,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
        javascript: true,
        devTools: false,
      },
    });
    state.pill = pill;
    pill.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    pill.webContents.on('will-navigate', (e) => e.preventDefault());
    pill.once('ready-to-show', () => pill.showInactive());
    pill.on('closed', () => {
      state.pill = null;
      stopRecording('stopped');
    });
    void pill.loadURL(
      `data:text/html;charset=utf-8,${encodeURIComponent(pillHtml())}`
    );
    state.clock = setInterval(() => {
      if (!state.pill || state.pill.isDestroyed()) return;
      const s = Math.floor((Date.now() - state.started) / 1000);
      void state.pill.webContents
        .executeJavaScript(
          `document.getElementById('t').textContent=${JSON.stringify(
            `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
          )}`
        )
        .catch(() => {});
    }, 500);
    const onClosed = () => stopRecording('closed');
    w.once('closed', onClosed);
    state.offClosed = () => w.removeListener('closed', onClosed);
    o.trace('report: recording started');
    return { ok: true, fps: FPS, maxSeconds: MAX_SECONDS };
  }

  /** Stops recording (from the page, the Stop button, the time limit or the
   *  window closing) and tells the page why */
  function stopRecording(reason = 'stopped') {
    const state = rec;
    if (!state || state.stopping) return;
    state.stopping = true;
    rec = null;
    clearInterval(state.timer);
    clearInterval(state.clock);
    state.offInput?.();
    state.offClosed?.();
    const w = o.window();
    try {
      if (w && !w.isDestroyed()) w.webContents.endFrameSubscription();
    } catch {
      // the page is gone
    }
    if (state.pill && !state.pill.isDestroyed()) state.pill.destroy();
    o.trace(`report: recording ${reason}`);
    send('paperwing:report-recording-stopped', {
      reason,
      seconds: (Date.now() - state.started) / 1000,
    });
  }

  /* Sending ----------------------------------------------------------- */

  /** Checks the files the page hands over, and finds out what they are */
  function prepareFiles(files) {
    if (!Array.isArray(files)) throw new Error('Bad files');
    let total = 0;
    return files.map((f) => {
      if (!f || !FILE_NAME.test(f.name)) throw new Error('Bad file name');
      const data = Buffer.from(f.data);
      const kind = sniff(data);
      if (!kind) throw new Error(`${f.name} isn't a picture or video`);
      total += data.length;
      if (total > MAX_TOTAL) throw new Error('The report is too large');
      return { name: f.name, kind, data };
    });
  }

  let current = null;

  /** POSTs a report; resolves with { status, json, retryAfter } */
  function post(input, files, onProgress) {
    const { body, type } = multipart({ report: JSON.stringify(input) }, files);
    return new Promise((resolve, reject) => {
      const req = o.net.request({
        method: 'POST',
        url: `${relay}/v1/reports`,
        redirect: 'error',
      });
      req.setHeader('Content-Type', type);
      req.setHeader('User-Agent', `Paperwing/${o.version}`);
      let moved = Date.now();
      let last = -1;
      let done = false;
      const finish = (fn) => {
        if (done) return;
        done = true;
        clearInterval(tick);
        if (current?.req === req) current = null;
        fn();
      };
      const tick = setInterval(() => {
        const p = req.getUploadProgress();
        if (p.current !== last) {
          last = p.current;
          moved = Date.now();
          if (p.total) onProgress?.(Math.min(1, p.current / p.total));
        }
        if (Date.now() - moved > STALL_MS) {
          req.abort();
          finish(() => reject(new Error('The connection stalled')));
        }
      }, 250);
      req.on('response', (res) => {
        const chunks = [];
        let size = 0;
        res.on('data', (c) => {
          size += c.length;
          if (size <= 64 * 1024) chunks.push(c);
        });
        res.on('end', () =>
          finish(() => {
            let json = {};
            try {
              json = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            } catch {
              // not JSON (a proxy's page, say)
            }
            const ra = res.headers['retry-after'];
            resolve({
              status: res.statusCode,
              json,
              retryAfter: Number(Array.isArray(ra) ? ra[0] : ra) || null,
            });
          })
        );
        res.on('error', (err) => finish(() => reject(err)));
      });
      req.on('abort', () =>
        finish(() =>
          reject(Object.assign(new Error('Cancelled'), { cancelled: true }))
        )
      );
      req.on('error', (err) => finish(() => reject(err)));
      current = { req };
      req.end(body);
    });
  }

  /** What a relay answer means for the page */
  function outcome(r) {
    if (r.status === 201) return { ok: true, ...r.json };
    if (r.status === 429)
      return {
        ok: false,
        kind: 'limit',
        retryAfter: r.retryAfter,
        error: r.json.error,
      };
    if (r.status === 503 && r.json.paused)
      return { ok: false, kind: 'paused', error: r.json.error };
    if (
      r.status === 422 ||
      r.status === 413 ||
      r.status === 400 ||
      r.status === 403
    )
      return {
        ok: false,
        kind: 'rejected',
        error: r.json.error || `Error ${r.status}`,
      };
    return {
      ok: false,
      kind: 'offline',
      error: r.json.error || `Error ${r.status}`,
    };
  }

  async function sendReport(input, rawFiles) {
    const files = prepareFiles(rawFiles);
    let result;
    try {
      const r = await post(input, files, (f) =>
        send('paperwing:report-progress', f)
      );
      result = outcome(r);
    } catch (err) {
      if (err?.cancelled) return { ok: false, kind: 'cancelled' };
      o.trace(`report: send failed: ${err?.message ?? err}`);
      result = {
        ok: false,
        kind: 'offline',
        error: String(err?.message ?? err),
      };
    }
    if (result.ok) await remember(input, result);
    // No connection, GitHub or the relay down: keep it for later
    else if (result.kind === 'offline') {
      await saveToOutbox(input, files);
      result.queued = true;
    }
    return withoutToken(result);
  }

  function cancelSend() {
    current?.req.abort();
  }

  /* Outbox ------------------------------------------------------------ */

  async function saveToOutbox(input, files) {
    const id = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const dir = path.join(outboxDir(), id);
    await fsp.mkdir(dir, { recursive: true });
    for (const f of files)
      await fsp.writeFile(path.join(dir, `${f.name}.${EXT[f.kind]}`), f.data);
    await fsp.writeFile(
      path.join(dir, 'report.json'),
      JSON.stringify({
        input,
        files: files.map((f) => ({
          name: f.name,
          file: `${f.name}.${EXT[f.kind]}`,
        })),
        savedAt: Date.now(),
      })
    );
    return id;
  }

  async function readOutboxItem(id) {
    const dir = path.join(outboxDir(), id);
    const meta = JSON.parse(
      await fsp.readFile(path.join(dir, 'report.json'), 'utf8')
    );
    return { id, dir, ...meta };
  }

  async function outbox() {
    const names = await fsp.readdir(outboxDir()).catch(() => []);
    const items = [];
    for (const id of names.filter((n) => /^\d+-[0-9a-f]{6}$/.test(n)).sort()) {
      try {
        const m = await readOutboxItem(id);
        items.push({
          id,
          summary: m.input.summary,
          category: m.input.category,
          savedAt: m.savedAt,
          failed: m.failed ?? null,
        });
      } catch {
        // half-written: skip
      }
    }
    return items;
  }

  async function discardOutbox(id) {
    if (!/^\d+-[0-9a-f]{6}$/.test(String(id))) return;
    await fsp.rm(path.join(outboxDir(), id), { recursive: true, force: true });
  }

  let flushing = null;

  /** Sends what's waiting, oldest first; stops at the first that can't go */
  function flushOutbox() {
    return (flushing ??= (async () => {
      let sent = 0;
      try {
        for (const item of await outbox()) {
          if (item.failed) continue;
          const m = await readOutboxItem(item.id);
          const files = await Promise.all(
            m.files.map(async (f) => {
              const data = await fsp.readFile(path.join(m.dir, f.file));
              return { name: f.name, kind: sniff(data), data };
            })
          );
          let r;
          try {
            r = outcome(await post(m.input, files));
          } catch {
            break; // still offline
          }
          if (r.ok) {
            await remember(m.input, r);
            await discardOutbox(item.id);
            send('paperwing:report-sent', {
              ...withoutToken(r),
              summary: m.input.summary,
            });
            sent++;
          } else if (r.kind === 'rejected') {
            // It won't ever go as it is: keep it, marked, for the page
            await fsp.writeFile(
              path.join(m.dir, 'report.json'),
              JSON.stringify({
                ...m,
                dir: undefined,
                id: undefined,
                failed: r.error,
              })
            );
          } else break; // limit, paused or offline: later
        }
      } finally {
        flushing = null;
      }
      return { sent };
    })());
  }

  let retryTimer = null;
  function startOutbox() {
    setTimeout(() => void flushOutbox(), 30_000);
    retryTimer = setInterval(() => void flushOutbox(), RETRY_EVERY_MS);
  }

  /* My reports -------------------------------------------------------- */

  async function history() {
    try {
      const list = JSON.parse(await fsp.readFile(historyFile(), 'utf8'));
      return Array.isArray(list) ? list : [];
    } catch {
      return [];
    }
  }

  async function writeHistory(list) {
    await fsp.mkdir(dataDir(), { recursive: true });
    const tmp = `${historyFile()}.tmp`;
    await fsp.writeFile(tmp, JSON.stringify(list, null, 1));
    await fsp.rename(tmp, historyFile());
  }

  let historyQueue = Promise.resolve();
  /** Changes the list one change at a time (a report sent while replies
   *  are being saved mustn't lose either). `change` edits the list, or
   *  returns a new one; false: nothing to write */
  function changeHistory(change) {
    const run = historyQueue.then(async () => {
      const list = await history();
      const out = await change(list);
      if (out === false) return false;
      await writeHistory(Array.isArray(out) ? out : list);
      return true;
    });
    historyQueue = run.catch(() => {});
    return run;
  }

  function remember(input, result) {
    return changeHistory((list) => {
      list.unshift({
        issue: result.issue,
        url: result.url,
        reportId: result.reportId,
        comment: !!result.comment,
        // (when GitHub says the "Same problem" comment went up)
        ...(result.comment && Number.isFinite(Date.parse(result.commentedAt))
          ? { commentedAt: new Date(result.commentedAt).toISOString() }
          : {}),
        // (lets the reporter reply from My reports: kept here, never shown)
        ...(REPLY_TOKEN.test(String(result.replyToken ?? ''))
          ? { replyToken: result.replyToken }
          : {}),
        summary: input.summary,
        category: input.category,
        sentAt: Date.now(),
      });
      return list.slice(0, 200);
    });
  }

  /** My reports' list, for the page (no reply tokens) */
  async function historyForPage() {
    return (await history()).map(forPage);
  }

  /**
   * The reporter's reply to the maintainer (relay/src/reply.ts): posted on
   * the report's issue by the relay, and kept with the report so My reports
   * shows it in the conversation. Not kept for later when offline: the page
   * keeps the words and says so.
   */
  async function sendReply(reportId, rawText) {
    const text = plainText(rawText, MAX_MINE_CHARS + 1);
    if (!text)
      return { ok: false, kind: 'rejected', error: 'Write a reply first.' };
    if (Array.from(text).length > MAX_MINE_CHARS)
      return {
        ok: false,
        kind: 'rejected',
        error: `A reply can be at most ${MAX_MINE_CHARS.toLocaleString('en-US')} characters.`,
      };
    const r = (await history()).find((x) => x.reportId === reportId);
    if (!r || !REPLY_TOKEN.test(String(r.replyToken ?? '')))
      return {
        ok: false,
        kind: 'rejected',
        error: 'This report can’t be replied to from the app.',
      };
    let res;
    let json;
    try {
      res = await o.net.fetch(`${relay}/v1/replies`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'User-Agent': `Paperwing/${o.version}`,
        },
        body: JSON.stringify({
          issue: r.issue,
          reportId: r.reportId,
          token: r.replyToken,
          text,
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(30_000),
      });
      json = await res.json().catch(() => ({}));
    } catch (err) {
      o.trace(`report: reply failed: ${err?.message ?? err}`);
      return { ok: false, kind: 'offline' };
    }
    if (res.status === 201) {
      const created = Date.parse(json.createdAt);
      const id = Number(json.id);
      const mine = {
        id: Number.isSafeInteger(id) && id > 0 ? id : Date.now(),
        createdAt: new Date(
          Number.isFinite(created) ? created : Date.now()
        ).toISOString(),
        text,
        url:
          typeof json.url === 'string' &&
          /^https:\/\/github\.com\/[^\s]*$/.test(json.url)
            ? json.url.slice(0, 300)
            : null,
      };
      await changeHistory((list) => {
        const x = list.find((y) => y.reportId === reportId);
        if (!x) return false;
        x.mine = [...(Array.isArray(x.mine) ? x.mine : []), mine].slice(
          -MAX_MINE
        );
        return list;
      });
      return { ok: true, reply: mine };
    }
    const error =
      typeof json.error === 'string' ? plainText(json.error, 300) : '';
    if (res.status === 422 && json.gone === true)
      await changeHistory((list) => {
        const x = list.find((y) => y.reportId === reportId);
        if (!x || x.gone) return false;
        x.gone = true;
        return list;
      });
    if (res.status === 429)
      return {
        ok: false,
        kind: 'limit',
        error,
        retryAfter: Number(res.headers.get('Retry-After')) || null,
      };
    if (res.status === 503 && json.paused)
      return { ok: false, kind: 'paused', error };
    if ([400, 403, 413, 422].includes(res.status))
      return {
        ok: false,
        kind: 'rejected',
        error: error || `Error ${res.status}`,
        ...(json.closed === true ? { closed: true } : {}),
        ...(json.gone === true ? { gone: true } : {}),
      };
    return { ok: false, kind: 'offline', error };
  }

  async function forget(reportId) {
    await changeHistory((list) => list.filter((r) => r.reportId !== reportId));
  }

  /** The user opened a report in My reports: its replies are seen */
  async function markSeen(reportId) {
    await changeHistory((list) =>
      markReplies(list, [reportId], 'seen') ? list : false
    );
  }

  /** The app told the user about these reports' replies (once) */
  async function markNotified(reportIds) {
    await changeHistory((list) =>
      markReplies(list, reportIds, 'notified') ? list : false
    );
  }

  async function getJson(pathAndQuery) {
    try {
      const res = await o.net.fetch(`${relay}${pathAndQuery}`, {
        headers: { 'User-Agent': `Paperwing/${o.version}` },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  async function status(numbers) {
    const list = (Array.isArray(numbers) ? numbers : [])
      .map(Number)
      .filter((n) => Number.isInteger(n) && n > 0)
      .slice(0, 20);
    if (!list.length) return {};
    // (and the maintainer's replies, kept in My reports' list: offline,
    // the ones known last time stay)
    const body = await getJson(`/v1/status?issues=${list.join(',')}&replies=1`);
    const issues =
      body?.issues && typeof body.issues === 'object' ? body.issues : null;
    if (!issues) return null;
    // Issues no longer on GitHub (only those asked about)
    const gone = (Array.isArray(body.gone) ? body.gone : [])
      .map(Number)
      .filter((n) => list.includes(n) && !issues[n]);
    await changeHistory((all) => mergeReplies(all, issues, gone)).catch((err) =>
      o.trace(`report: replies not saved: ${err?.message ?? err}`)
    );
    for (const n of gone) issues[n] = { gone: true };
    return issues;
  }

  async function search(q) {
    const text = String(q ?? '')
      .slice(0, 120)
      .trim();
    if (text.length < 4) return [];
    return (
      (await getJson(`/v1/search?q=${encodeURIComponent(text)}`))?.issues ?? []
    );
  }

  /* GitHub fallback --------------------------------------------------- */

  /** Saves the report's pictures to a new folder in Downloads, shows it */
  async function saveForGithub(rawFiles) {
    const files = prepareFiles(rawFiles);
    const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
    const dir = path.join(
      o.app.getPath('downloads'),
      `Paperwing report ${stamp}`
    );
    await fsp.mkdir(dir, { recursive: true });
    for (const f of files) {
      const base = f.name
        .replace(/^image-/, 'screenshot-')
        .replace(/^video$/, 'recording');
      await fsp.writeFile(path.join(dir, `${base}.${EXT[f.kind]}`), f.data);
    }
    o.shell.showItemInFolder(path.join(dir, fs.readdirSync(dir)[0] ?? ''));
    return dir;
  }

  /* Crashes ------------------------------------------------------------ */

  function noteCrash(details_) {
    if (!CRASH_REASONS.has(details_?.reason)) return;
    try {
      fs.mkdirSync(dataDir(), { recursive: true });
      fs.writeFileSync(
        crashFile(),
        JSON.stringify({
          reason: details_.reason,
          exitCode: details_.exitCode ?? null,
          at: Date.now(),
          version: o.version,
        })
      );
    } catch {
      // nothing to do
    }
  }

  /** The crash from last time, once (then it's forgotten) */
  async function takeLastCrash() {
    try {
      const c = JSON.parse(await fsp.readFile(crashFile(), 'utf8'));
      await fsp.rm(crashFile(), { force: true });
      // Only this version's, and only recent ones
      if (c.version !== o.version || Date.now() - c.at > 7 * 86_400_000)
        return null;
      return c;
    } catch {
      return null;
    }
  }

  function dispose() {
    stopRecording('closed');
    clearInterval(retryTimer);
  }

  return {
    details,
    capture,
    startRecording,
    stopRecording,
    sendReport,
    cancelSend,
    outbox,
    discardOutbox,
    flushOutbox,
    startOutbox,
    history,
    historyForPage,
    sendReply,
    forget,
    markSeen,
    markNotified,
    status,
    search,
    saveForGithub,
    noteCrash,
    takeLastCrash,
    dispose,
    get recording() {
      return !!rec;
    },
  };
}

module.exports = {
  createReporting,
  sniff,
  systemName,
  multipart,
  cleanReply,
  mergeReplies,
  forPage,
  markReplies,
  RELAY,
};
