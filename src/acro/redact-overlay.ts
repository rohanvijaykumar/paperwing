/**
 * Overlay text on redactions ("Redacted", a redaction code), drawn by
 * Paperwing rather than PDFium, before and after a mark is applied.
 *
 * PDFium (the viewer's engine) lays a mark's overlay text out at the top
 * of the mark and wraps it like a text box: a word too wide for a narrow
 * mark went down it a letter at a time, and Repeat doubled the text until
 * it ran past the bottom, the rows outside only clipped from view (still
 * in the file, and copyable). So here:
 * - applying a mark (any way: the Redact tool, the Redactions panel, a
 *   mark's own menu, Apply with Sanitize, Find text & redact on a file),
 *   the engine applies it without its words, and they're drawn in after:
 *   laid out by layoutOverlay (whole rows that fit, no word broken, in the
 *   middle of each line of the mark), as a FreeText annotation of the
 *   engine's own that's flattened into the page at once;
 * - pointing at a mark shows it the same way (a viewer patch,
 *   reskin/viewer-patches.ts "redaction overlay text", calls
 *   overlayPreview instead of drawing the words itself).
 */
import {
  ENGINE_LINE,
  FONT_CSS,
  fontOf,
  layoutOverlay,
  overlayPlate,
  type Measure,
  measureText,
} from './redact-props';

/** PdfAnnotationSubtype */
const REDACT = 28;
const FREETEXT = 3;
/** PdfVerticalAlignment.Middle */
const MIDDLE = 1;

interface RectLike {
  origin: { x: number; y: number };
  size: { width: number; height: number };
}

/** A Redact annotation, as the viewer and the engine have it */
export interface RedactMark {
  id?: string;
  type?: number;
  rect?: RectLike;
  segmentRects?: RectLike[];
  overlayText?: string;
  overlayTextRepeat?: boolean;
  fontFamily?: number;
  fontSize?: number;
  fontColor?: string;
  overlayColor?: string;
  textAlign?: number;
}

/** Overlay text for one line of a mark (or its area): the rows, at a size,
 *  in a rect (whole points) they're drawn in the middle of */
export interface OverlayDraw {
  rect: RectLike;
  size: number;
  rows: string[];
}

/**
 * What a mark's overlay text is drawn as, line by line (its area: one).
 * `turned`: the page is turned a quarter, so its text runs across what the
 * screen shows as the rect's height (the engine draws it unturned).
 */
export function overlayDraws(
  a: RedactMark,
  turned = false,
  measure: Measure = measureText
): OverlayDraw[] {
  const text = (a.overlayText ?? '').trim();
  if (!text) return [];
  const font = fontOf(a.fontFamily);
  const lines = a.segmentRects?.length
    ? a.segmentRects
    : a.rect
      ? [a.rect]
      : [];
  const out: OverlayDraw[] = [];
  for (const line of lines) {
    const p = overlayPlate(line);
    if (!p) continue;
    const l = layoutOverlay(
      text,
      turned ? p.height : p.width,
      turned ? p.width : p.height,
      font,
      a.fontSize ?? 12,
      !!a.overlayTextRepeat,
      measure
    );
    if (!l?.rows.length) continue;
    out.push({
      rect: {
        origin: { x: p.x, y: p.y },
        size: { width: p.width, height: p.height },
      },
      size: l.size,
      rows: l.rows,
    });
  }
  return out;
}

/** The engine calls used here (the viewer's engine, or one of a worker) */
interface OverlayEngine {
  applyRedaction(doc: unknown, page: unknown, a: unknown): EngineTask<boolean>;
  updatePageAnnotation(
    doc: unknown,
    page: unknown,
    a: unknown
  ): EngineTask<unknown>;
  createPageAnnotation(
    doc: unknown,
    page: unknown,
    a: unknown
  ): EngineTask<unknown>;
  flattenAnnotation(
    doc: unknown,
    page: unknown,
    a: unknown
  ): EngineTask<unknown>;
  removePageAnnotation?(
    doc: unknown,
    page: unknown,
    a: unknown
  ): EngineTask<unknown>;
  __pwOverlay?: unknown;
}
interface EngineTask<T> {
  toPromise(): Promise<T>;
  constructor: new () => EngineTask<T> & {
    resolve(v: T): void;
    reject(e: unknown): void;
  };
}

/** How far a page (the engine's) is turned, in quarters (0-3) */
const pageTurn = (page: unknown) =>
  (Number((page as { rotation?: number })?.rotation) || 0) & 3;

/**
 * Where a draw's rows go on a page turned `turn` quarters, so that they
 * read across it as it's shown: a box the size the rows were laid out for
 * (on a quarter turn, the plate's height wide and its width high), in the
 * middle of the plate, and how far the words turn back, clockwise in
 * degrees as the viewer counts.
 */
export function turnedBox(
  d: OverlayDraw,
  turn: number
): { box: RectLike; rotation: number } {
  const { origin, size } = d.rect;
  const q = turn & 3;
  const w = q & 1 ? size.height : size.width;
  const h = q & 1 ? size.width : size.height;
  return {
    box: {
      origin: {
        x: origin.x + (size.width - w) / 2,
        y: origin.y + (size.height - h) / 2,
      },
      size: { width: w, height: h },
    },
    rotation: (360 - q * 90) % 360,
  };
}

/** Draws rows into a page: a FreeText annotation, flattened at once */
async function drawRows(
  engine: OverlayEngine,
  doc: unknown,
  page: unknown,
  d: OverlayDraw,
  a: RedactMark
): Promise<void> {
  const id = crypto.randomUUID();
  // (on a turned page the words turn back, to read across it as it's shown)
  const { box, rotation } = turnedBox(d, pageTurn(page));
  await engine
    .createPageAnnotation(doc, page, {
      type: FREETEXT,
      id,
      pageIndex: (page as { index?: number })?.index ?? 0,
      rect: d.rect,
      ...(rotation ? { rotation, unrotatedRect: box } : {}),
      contents: d.rows.join('\r'),
      fontFamily: a.fontFamily ?? 4,
      fontSize: d.size,
      fontColor: a.fontColor ?? a.overlayColor ?? '#FFFFFF',
      textAlign: a.textAlign ?? 1,
      verticalAlign: MIDDLE,
      color: 'transparent',
      strokeWidth: 0,
      opacity: 1,
    })
    .toPromise();
  const flat = await engine
    .flattenAnnotation(doc, page, { id })
    .toPromise()
    .catch(() => false);
  if (!flat) {
    // (not left behind as a comment: the words just aren't drawn)
    console.error('Redactions: drawing the overlay text failed');
    await engine
      .removePageAnnotation?.(doc, page, { id })
      .toPromise()
      .catch(() => {});
  }
}

/**
 * Applying a mark with overlay text: the engine applies it without the
 * words (its fill, if any, and what's under it taken out), then they're
 * drawn in, laid out by overlayDraws. Marks without overlay text are the
 * engine's as before. Once per engine.
 */
export function drawOverlayOnApply(target: unknown): void {
  // (named so: bench/check-viewer.mjs checks the engine still has these)
  const engine = target as OverlayEngine | null;
  if (
    !engine?.applyRedaction ||
    !engine.updatePageAnnotation ||
    !engine.createPageAnnotation ||
    !engine.flattenAnnotation ||
    engine.__pwOverlay
  )
    return;
  const apply = engine.applyRedaction.bind(engine);
  engine.__pwOverlay = apply;
  engine.applyRedaction = (doc, page, annotation) => {
    const a = annotation as RedactMark;
    if (a?.type !== REDACT || !a.overlayText?.trim())
      return apply(doc, page, annotation);
    const draws = overlayDraws(a, (pageTurn(page) & 1) === 1);
    const plain = { ...a, overlayText: '' };
    const first = engine.updatePageAnnotation(doc, page, plain);
    // (a task of the engine's own kind, which the viewer waits on)
    const task = new first.constructor();
    void (async () => {
      try {
        await first.toPromise();
      } catch (err) {
        // The words couldn't be taken off: applied as it is (the engine
        // draws them, its own way), rather than not at all
        console.error('Redactions: preparing the overlay text failed', err);
        task.resolve(await apply(doc, page, annotation).toPromise());
        return;
      }
      const ok = await apply(doc, page, plain).toPromise();
      if (ok) for (const d of draws) await drawRows(engine, doc, page, d, a);
      task.resolve(ok);
    })().catch((err: unknown) =>
      task.reject({ code: 0, message: String((err as Error)?.message ?? err) })
    );
    return task;
  };
}

/* -- On the page, before it's applied ------------------------------- */

/** What the viewer's mark gives the preview (see the viewer patch) */
export interface PreviewArgs {
  text: string;
  repeat: boolean;
  size: number;
  font: number;
  align: number;
  color: string;
  /** The line (or area) drawn, in page units */
  rect: RectLike;
  scale: number;
  /** The page's index, for how far it's turned */
  page?: number;
}

/** The viewer's own jsx(): type, props (children among them), key */
type H = (
  type: string,
  props: Record<string, unknown>,
  key?: string | number
) => unknown;

/**
 * A mark's overlay text as it will be drawn once applied (the viewer shows
 * it while the mark is pointed at): the same rows, size and place as
 * overlayDraws, the font as the window has it.
 */
export function overlayPreview(
  h: H,
  o: PreviewArgs,
  measure: Measure = measureText,
  turn = 0
): unknown {
  const [d] = overlayDraws(
    {
      rect: o.rect,
      overlayText: o.text,
      overlayTextRepeat: o.repeat,
      fontFamily: o.font,
      fontSize: o.size,
      textAlign: o.align,
    },
    (turn & 1) === 1,
    measure
  );
  if (!d) return null;
  const s = o.scale || 1;
  const font = fontOf(o.font);
  // (the page is drawn turned, the mark with it: the words turn back)
  const { box, rotation } = turnedBox(d, turn);
  return h('div', {
    className: 'pw-redact-text',
    style: {
      position: 'absolute',
      left: `${(box.origin.x - o.rect.origin.x) * s}px`,
      top: `${(box.origin.y - o.rect.origin.y) * s}px`,
      width: `${box.size.width * s}px`,
      height: `${box.size.height * s}px`,
      ...(rotation ? { transform: `rotate(${rotation}deg)` } : {}),
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      alignItems:
        o.align === 0 ? 'flex-start' : o.align === 2 ? 'flex-end' : 'center',
      overflow: 'hidden',
      pointerEvents: 'none',
      color: o.color,
      fontFamily: FONT_CSS[font],
      fontSize: `${d.size * s}px`,
      lineHeight: String(ENGINE_LINE[font]),
    },
    children: d.rows.map((row, i) =>
      h('div', { style: { whiteSpace: 'pre' }, children: row }, i)
    ),
  });
}

/** The viewer patch finds the preview here; `turnOf` says how far a page
 *  of the document shown is turned, in quarters */
export function installOverlayPreview(
  turnOf: (page: number) => number = () => 0
): void {
  (globalThis as { __pwRedactText?: unknown }).__pwRedactText = (
    h: H,
    o: PreviewArgs
  ) => overlayPreview(h, o, measureText, o.page == null ? 0 : turnOf(o.page));
}
