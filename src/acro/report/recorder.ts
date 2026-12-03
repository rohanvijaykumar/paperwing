/**
 * Screen recording for a report, without asking the system for permission:
 * the desktop shell sends the page's own frames (12 a second, as JPEGs, with
 * the pointer and clicks; desktop/report.cjs), they're drawn onto a canvas
 * with the pointer and a ring on each click, and MediaRecorder records the
 * canvas: MP4 (H.264) where it can, otherwise WebM. No sound.
 *
 * The frames are kept until the report is sent or closed, so the recording
 * can be trimmed (played again into a new recording, in real time).
 */
import { LIMITS } from '../../../relay/src/report';
import type { ReportBridge, ReportFrame } from '../desktop';
import { canvasToBlob, fitCanvas } from './images';

/** A frame as kept: its picture is the newest one so far */
export interface StoredFrame {
  t: number;
  jpeg: Uint8Array;
  viewWidth: number;
  cursor: { x: number; y: number } | null;
  clicks: { x: number; y: number }[];
}

export interface Recording {
  video: Blob;
  poster: Blob;
  seconds: number;
  mime: string;
  frames: StoredFrame[];
  width: number;
  height: number;
}

const FPS = 12;
/** 2 Mbit/s: a minute stays well under the 20 MB limit */
const BITRATE = 2_000_000;
const RING_MS = 650;

/** The best format MediaRecorder offers here: MP4 plays in more places */
export function pickMime(
  supported: (type: string) => boolean = (t) =>
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(t)
): string {
  for (const type of [
    'video/mp4;codecs=avc1.42E01F',
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ])
    if (supported(type)) return type;
  return '';
}

const decode = (jpeg: Uint8Array) =>
  createImageBitmap(new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }));

/** Draws the pointer (an arrow) and click rings over a frame */
function drawPointer(
  g: CanvasRenderingContext2D,
  scale: number,
  cursor: { x: number; y: number } | null,
  rings: { x: number; y: number; t: number }[],
  now: number
) {
  for (const r of rings) {
    const age = (now - r.t) / RING_MS;
    if (age < 0 || age > 1) continue;
    g.beginPath();
    g.arc(r.x * scale, r.y * scale, (10 + 18 * age) * scale, 0, Math.PI * 2);
    g.lineWidth = 3 * scale;
    g.strokeStyle = `rgb(255 45 85 / ${1 - age})`;
    g.stroke();
  }
  if (!cursor) return;
  const x = cursor.x * scale;
  const y = cursor.y * scale;
  const s = scale * 1.1;
  g.beginPath();
  g.moveTo(x, y);
  g.lineTo(x, y + 17 * s);
  g.lineTo(x + 4.5 * s, y + 13 * s);
  g.lineTo(x + 8 * s, y + 20 * s);
  g.lineTo(x + 11 * s, y + 18.5 * s);
  g.lineTo(x + 7.5 * s, y + 12 * s);
  g.lineTo(x + 13 * s, y + 12 * s);
  g.closePath();
  g.fillStyle = '#000';
  g.strokeStyle = '#fff';
  g.lineWidth = 1.5 * s;
  g.lineJoin = 'round';
  g.fill();
  g.stroke();
}

/** A canvas recorded by MediaRecorder; frames are drawn onto it */
class Encoder {
  readonly canvas = document.createElement('canvas');
  private g: CanvasRenderingContext2D;
  private rec: MediaRecorder;
  private chunks: Blob[] = [];
  private rings: { x: number; y: number; t: number }[] = [];

  constructor(
    width: number,
    height: number,
    readonly mime: string
  ) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.g = this.canvas.getContext('2d')!;
    this.g.fillStyle = '#000';
    this.g.fillRect(0, 0, width, height);
    const stream = this.canvas.captureStream(FPS);
    this.rec = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: BITRATE,
    });
    this.rec.ondataavailable = (e) => e.data.size && this.chunks.push(e.data);
    this.rec.start(1000);
  }

  /** Draws a frame: the page's picture, then the pointer over it (the
   *  picture is drawn whole each time, so the pointer leaves no trail) */
  draw(bitmap: ImageBitmap, frame: StoredFrame) {
    const { canvas, g } = this;
    // The window may have been resized: fit, keeping the shape
    const s = Math.min(
      canvas.width / bitmap.width,
      canvas.height / bitmap.height
    );
    const w = bitmap.width * s;
    const h = bitmap.height * s;
    const x = (canvas.width - w) / 2;
    const y = (canvas.height - h) / 2;
    g.fillStyle = '#000';
    g.fillRect(0, 0, canvas.width, canvas.height);
    g.drawImage(bitmap, x, y, w, h);
    for (const c of frame.clicks) this.rings.push({ ...c, t: frame.t });
    this.rings = this.rings.filter((r) => frame.t - r.t <= RING_MS);
    // The pointer and clicks are in CSS pixels of the page
    g.save();
    g.translate(x, y);
    drawPointer(g, w / frame.viewWidth, frame.cursor, this.rings, frame.t);
    g.restore();
  }

  stop(): Promise<Blob> {
    return new Promise((resolve) => {
      this.rec.onstop = () =>
        resolve(new Blob(this.chunks, { type: this.mime.split(';')[0] }));
      this.rec.stop();
      this.rec.stream.getTracks().forEach((t) => t.stop());
    });
  }
}

/** Plays frames into an encoder, in order, decoding as needed */
class Player {
  private last: Uint8Array | null = null;
  private bitmap: ImageBitmap | null = null;
  constructor(private encoder: Encoder) {}
  async draw(frame: StoredFrame) {
    if (frame.jpeg !== this.last) {
      this.last = frame.jpeg;
      const next = await decode(frame.jpeg);
      this.bitmap?.close();
      this.bitmap = next;
    }
    if (this.bitmap) this.encoder.draw(this.bitmap, frame);
  }
  close() {
    this.bitmap?.close();
  }
}

async function posterFrom(frame: StoredFrame): Promise<Blob> {
  const bitmap = await decode(frame.jpeg);
  try {
    let blob = await canvasToBlob(fitCanvas(bitmap, 1280), 'image/jpeg', 0.8);
    if (blob.size > LIMITS.posterBytes)
      blob = await canvasToBlob(fitCanvas(bitmap, 800), 'image/jpeg', 0.7);
    return blob;
  } finally {
    bitmap.close();
  }
}

/** "0:06" */
function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * The recording's picture as the issue shows it: a play button in the
 * middle and "▶ Recording 0:06" in a corner, so it can't be taken for a
 * screenshot (GitHub shows it as a picture that links to the video)
 */
export async function issuePoster(
  poster: Blob,
  seconds: number
): Promise<Blob> {
  const bitmap = await createImageBitmap(poster);
  try {
    const c = fitCanvas(bitmap, 1280);
    const g = c.getContext('2d')!;
    const unit = Math.max(c.width, c.height) / 100;
    // A light veil, so the button stands out on any picture
    g.fillStyle = 'rgba(0, 0, 0, 0.18)';
    g.fillRect(0, 0, c.width, c.height);
    // The play button
    const r = Math.max(28, unit * 7);
    const cx = c.width / 2;
    const cy = c.height / 2;
    g.beginPath();
    g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fillStyle = 'rgba(0, 0, 0, 0.62)';
    g.fill();
    g.lineWidth = Math.max(2, r / 14);
    g.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    g.stroke();
    g.beginPath();
    g.moveTo(cx - r * 0.3, cy - r * 0.45);
    g.lineTo(cx + r * 0.5, cy);
    g.lineTo(cx - r * 0.3, cy + r * 0.45);
    g.closePath();
    g.fillStyle = '#fff';
    g.fill();
    // The label
    const size = Math.max(14, Math.round(unit * 2.4));
    g.font = `700 ${size}px "Segoe UI", system-ui, sans-serif`;
    const text = `▶  Recording ${clock(seconds)}`;
    const pad = size * 0.6;
    const w = g.measureText(text).width + pad * 2;
    const h = size * 1.8;
    const x = pad;
    const y = c.height - h - pad;
    g.fillStyle = 'rgba(0, 0, 0, 0.72)';
    g.beginPath();
    g.roundRect(x, y, w, h, h / 2);
    g.fill();
    g.fillStyle = '#fff';
    g.textBaseline = 'middle';
    g.fillText(text, x + pad, y + h / 2 + 1);
    let blob = await canvasToBlob(c, 'image/jpeg', 0.82);
    if (blob.size > LIMITS.posterBytes)
      blob = await canvasToBlob(c, 'image/jpeg', 0.6);
    return blob.size > LIMITS.posterBytes ? poster : blob;
  } finally {
    bitmap.close();
  }
}

export interface RecordingSession {
  /** Resolves once recording has stopped and the video is ready */
  done: Promise<Recording>;
  stop(): void;
}

/**
 * Starts recording the window. The returned session's `done` resolves with
 * the recording once it's stopped (Stop button, `stop()`, the 60-second
 * limit or the window closing).
 */
export async function startRecording(
  bridge: ReportBridge
): Promise<RecordingSession> {
  const mime = pickMime();
  if (!mime) throw new Error('Recording isn’t available on this computer.');
  const frames: StoredFrame[] = [];
  let encoder: Encoder | null = null;
  let player: Player | null = null;
  let latest: Uint8Array | null = null;
  let size = { width: 0, height: 0 };
  // Frames are drawn one after another (decoding is asynchronous)
  let chain = Promise.resolve();

  let finish!: (r: Recording) => void;
  let fail!: (e: Error) => void;
  const done = new Promise<Recording>((res, rej) => {
    finish = res;
    fail = rej;
  });

  const offFrame = bridge.onFrame((f: ReportFrame) => {
    if (f.jpeg) {
      latest = f.jpeg;
      if (!encoder && f.width && f.height) {
        // Even sizes (H.264 needs them)
        size = { width: f.width & ~1, height: f.height & ~1 };
        encoder = new Encoder(size.width, size.height, mime);
        player = new Player(encoder);
      }
    }
    if (!latest || !player) return;
    const frame: StoredFrame = {
      t: f.t,
      jpeg: latest,
      viewWidth: f.viewWidth,
      cursor: f.cursor,
      clicks: f.clicks,
    };
    frames.push(frame);
    const p = player;
    chain = chain.then(() => p.draw(frame)).catch(() => {});
  });

  const offStopped = bridge.onRecordingStopped(async () => {
    offFrame();
    offStopped();
    try {
      await chain;
      if (!encoder || !frames.length) throw new Error('Nothing was recorded.');
      const video = await (encoder as Encoder).stop();
      player?.close();
      const first = frames[0];
      const seconds = Math.max(1, (frames.at(-1)!.t - first.t) / 1000);
      finish({
        video,
        poster: await posterFrom(first),
        seconds,
        mime,
        frames,
        ...size,
      });
    } catch (err) {
      fail(err as Error);
    }
  });

  const started = await bridge.startRecording();
  if (!started.ok) {
    offFrame();
    offStopped();
    throw new Error(started.error || 'Recording couldn’t start.');
  }
  return { done, stop: () => void bridge.stopRecording() };
}

/**
 * A new recording of part of one (from `start` to `end` seconds), played
 * again in real time; `onProgress` gets 0…1
 */
export async function trimRecording(
  rec: Recording,
  start: number,
  end: number,
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal
): Promise<Recording> {
  const t0 = rec.frames[0].t;
  const from = t0 + start * 1000;
  const to = t0 + end * 1000;
  const part = rec.frames.filter((f) => f.t >= from && f.t <= to);
  if (part.length < 2) throw new Error('That part is too short.');
  // Shifted to start at 0, so clicks and timing stay right
  const shifted = part.map((f) => ({ ...f, t: f.t - part[0].t }));
  const encoder = new Encoder(rec.width, rec.height, rec.mime);
  const player = new Player(encoder);
  const began = performance.now();
  for (const f of shifted) {
    if (signal?.aborted) break;
    const wait = f.t - (performance.now() - began);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    await player.draw(f);
    onProgress?.(f.t / Math.max(1, shifted.at(-1)!.t));
  }
  const video = await encoder.stop();
  player.close();
  if (signal?.aborted) throw new Error('Cancelled');
  return {
    ...rec,
    video,
    poster: await posterFrom(shifted[0]),
    seconds: Math.max(1, shifted.at(-1)!.t / 1000),
    frames: shifted,
  };
}
