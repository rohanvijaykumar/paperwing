import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  STALL_KEY,
  STALL_MS,
  stallDelay,
  watchStall,
} from '../acro/tools/stall';
import { ToolEngine, ToolStopped } from '../acro/tools/engine';

describe('watchStall (a run that shows no change for a long while)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('waits two minutes by default', () => {
    expect(STALL_MS).toBe(120_000);
    expect(stallDelay()).toBe(STALL_MS);
  });

  it('says so once the same thing has shown for the whole wait', () => {
    const stall = vi.fn();
    const resume = vi.fn();
    const w = watchStall(stall, resume, 1000);
    w.see('Converting…');
    vi.advanceTimersByTime(999);
    expect(stall).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(stall).toHaveBeenCalledTimes(1);
    expect(w.stalled).toBe(true);
    // (never stops on its own: nothing more happens)
    vi.advanceTimersByTime(10_000);
    expect(stall).toHaveBeenCalledTimes(1);
    expect(resume).not.toHaveBeenCalled();
  });

  it('starts the wait again on anything new, and only on something new', () => {
    const stall = vi.fn();
    const w = watchStall(stall, () => {}, 1000);
    w.see('Converting…');
    vi.advanceTimersByTime(800);
    w.see('Converting… 10%');
    vi.advanceTimersByTime(800);
    expect(stall).not.toHaveBeenCalled();
    // (the same words again aren't a change)
    w.see('Converting… 10%');
    vi.advanceTimersByTime(200);
    expect(stall).toHaveBeenCalledTimes(1);
  });

  it('hides the note when something new shows, then waits again', () => {
    const stall = vi.fn();
    const resume = vi.fn();
    const w = watchStall(stall, resume, 1000);
    w.see('a');
    vi.advanceTimersByTime(1000);
    expect(stall).toHaveBeenCalledTimes(1);
    w.see('b');
    expect(resume).toHaveBeenCalledTimes(1);
    expect(w.stalled).toBe(false);
    vi.advanceTimersByTime(999);
    expect(stall).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(stall).toHaveBeenCalledTimes(2);
  });

  it('counts from the start even before anything shows', () => {
    const stall = vi.fn();
    watchStall(stall, () => {}, 500);
    vi.advanceTimersByTime(500);
    expect(stall).toHaveBeenCalledTimes(1);
  });

  it('does nothing once the run is over', () => {
    const stall = vi.fn();
    const resume = vi.fn();
    const w = watchStall(stall, resume, 1000);
    w.see('a');
    vi.advanceTimersByTime(1000);
    w.end();
    expect(w.stalled).toBe(false);
    w.see('b');
    vi.advanceTimersByTime(5000);
    expect(stall).toHaveBeenCalledTimes(1);
    expect(resume).not.toHaveBeenCalled();
  });

  it('takes a shorter wait from the benches', () => {
    localStorage.setItem(STALL_KEY, '1500');
    try {
      expect(stallDelay()).toBe(1500);
      const stall = vi.fn();
      watchStall(stall, () => {});
      vi.advanceTimersByTime(1500);
      expect(stall).toHaveBeenCalledTimes(1);
      localStorage.setItem(STALL_KEY, 'nonsense');
      expect(stallDelay()).toBe(STALL_MS);
    } finally {
      localStorage.removeItem(STALL_KEY);
    }
  });
});

describe('ToolEngine.stop (Stop on a run that never finishes)', () => {
  type Msg = Record<string, unknown>;
  type Post = (this: ToolEngine, m: Msg) => void;
  const proto = ToolEngine.prototype as unknown as { post: Post };
  const realPost = proto.post;
  /** What the page is sent, and how the fake page answers */
  let sent: Msg[] = [];
  let answer: (engine: ToolEngine, m: Msg) => void = () => {};
  const say = (engine: ToolEngine, data: Msg) =>
    window.dispatchEvent(
      new MessageEvent('message', {
        data,
        origin: location.origin,
        source: engine.frame.contentWindow,
      })
    );
  const tick = (ms = 0) => new Promise((r) => setTimeout(r, ms));

  beforeEach(() => {
    sent = [];
    proto.post = function (this: ToolEngine, m: Msg) {
      sent.push(m);
      // (answered after the caller has started waiting)
      setTimeout(() => answer(this, m), 0);
    };
  });
  afterEach(() => {
    proto.post = realPost;
  });

  /** A page that loads, settles, and either hangs on its run or makes a
   *  file */
  const page = (hang: () => boolean) => (engine: ToolEngine, m: Msg) => {
    if (m.type === 'acro:settle')
      say(engine, { type: 'acro:settle', id: m.id });
    if (m.type === 'acro:run') {
      say(engine, { type: 'acro:run', id: m.id, ok: true });
      say(engine, { type: 'acro:progress', text: 'Converting...' });
      if (hang()) return;
      say(engine, {
        type: 'acro:download',
        blob: new Blob(['%PDF-1.7']),
        name: 'out.pdf',
      });
      say(engine, { type: 'acro:progress', text: '', done: true });
      say(engine, {
        type: 'acro:message',
        kind: 'success',
        title: 'Success',
        text: 'Done',
      });
    }
  };

  it('ends the run, replaces the page, and the next run works', async () => {
    let hang = true;
    answer = page(() => hang);
    const opening = ToolEngine.open('/tool.html', []);
    await tick();
    const first = document.querySelector('iframe.tool-engine')!;
    say(
      { frame: first } as unknown as ToolEngine,
      { type: 'acro:ready' } as Msg
    );
    const engine = await opening;
    expect(engine.frame).toBe(first);

    const progress: string[] = [];
    const run = engine.perform([], [], 'go', {
      onProgress: (p) => progress.push(p.text),
    });
    const outcome = run.then(
      () => 'finished',
      (e: unknown) => e
    );
    // (the page took the button and stalls)
    for (let i = 0; i < 50 && !progress.length; i++) await tick(5);
    expect(progress).toEqual(['Converting...']);
    await tick(50);

    engine.stop();
    const err = await outcome;
    expect(err).toBeInstanceOf(ToolStopped);
    // The stuck page is gone; a new one takes its place
    expect(first.isConnected).toBe(false);
    expect(engine.frame).not.toBe(first);
    expect(engine.frame.isConnected).toBe(true);

    // The new page loads (freshen) and the next run of the tool works
    await tick();
    expect(engine.frame.src).toContain('/tool.html');
    say(engine, { type: 'acro:ready' });
    hang = false;
    const made = await engine.perform([], [], 'go');
    expect(made.files.map((f) => f.name)).toEqual(['out.pdf']);
    engine.dispose();
  });

  it('a stop with nothing going on leaves the engine ready for a run', async () => {
    answer = page(() => false);
    const opening = ToolEngine.open('/tool.html', []);
    await tick();
    say(
      {
        frame: document.querySelector('iframe.tool-engine'),
      } as unknown as ToolEngine,
      { type: 'acro:ready' }
    );
    const engine = await opening;
    engine.stop();
    await tick();
    say(engine, { type: 'acro:ready' });
    const made = await engine.perform([], [], 'go');
    expect(made.files).toHaveLength(1);
    engine.dispose();
  });
});
