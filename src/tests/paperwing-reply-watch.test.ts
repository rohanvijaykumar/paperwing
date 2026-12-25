// When Paperwing asks about replies to reports: at start, every three
// hours after, sooner after a failure, and by the clock (report/reply-watch.ts)
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CHECK_EVERY,
  RETRY_AFTER,
  TICK,
  createReplyWatch,
} from '../acro/report/reply-watch';
import { unseenCount, type ReportReply } from '../acro/report/logic';

const flush = () => vi.advanceTimersByTimeAsync(0);

describe('reply watch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-24T09:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('asks at start, then every three hours', async () => {
    const check = vi.fn(async (): Promise<boolean | null> => true);
    const watch = createReplyWatch(check);
    watch.start();
    expect(check).not.toHaveBeenCalled();
    await watch.tick();
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(CHECK_EVERY - TICK);
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(TICK);
    expect(check).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(24 * 60 * 60_000);
    expect(check).toHaveBeenCalledTimes(10);
  });

  it('asks again half an hour after a failure, thrown or not', async () => {
    const check = vi
      .fn(async (): Promise<boolean | null> => true)
      .mockResolvedValueOnce(false)
      .mockRejectedValueOnce(new Error('gone'));
    const watch = createReplyWatch(check);
    watch.start();
    await watch.tick();
    await vi.advanceTimersByTimeAsync(RETRY_AFTER - TICK);
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(TICK);
    expect(check).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(RETRY_AFTER);
    expect(check).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(CHECK_EVERY - TICK);
    expect(check).toHaveBeenCalledTimes(3);
  });

  it('looks again on the next tick when there was nothing to ask', async () => {
    const check = vi.fn(async (): Promise<boolean | null> => null);
    const watch = createReplyWatch(check);
    watch.start();
    await watch.tick();
    await vi.advanceTimersByTimeAsync(2 * TICK);
    expect(check).toHaveBeenCalledTimes(3);
  });

  it('goes by the clock: after sleep, and when it is set back', async () => {
    const check = vi.fn(async (): Promise<boolean | null> => true);
    const watch = createReplyWatch(check);
    watch.start();
    await watch.tick();
    // Asleep for a night: timers stood still, the clock didn't
    vi.setSystemTime(new Date('2026-12-25T08:00:00Z'));
    await vi.advanceTimersByTimeAsync(TICK);
    expect(check).toHaveBeenCalledTimes(2);
    vi.setSystemTime(new Date('2026-12-20T08:00:00Z'));
    await vi.advanceTimersByTimeAsync(TICK);
    expect(check).toHaveBeenCalledTimes(3);
  });

  it('counts a check made in My reports', async () => {
    const check = vi.fn(async (): Promise<boolean | null> => true);
    const watch = createReplyWatch(check);
    watch.start();
    await watch.tick();
    await vi.advanceTimersByTimeAsync(CHECK_EVERY - TICK);
    watch.checked(true);
    await vi.advanceTimersByTimeAsync(CHECK_EVERY - TICK);
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(TICK);
    expect(check).toHaveBeenCalledTimes(2);
  });

  it('never asks twice at once', async () => {
    let answer: (ok: boolean) => void = () => {};
    const check = vi.fn(
      () => new Promise<boolean | null>((resolve) => (answer = resolve))
    );
    const watch = createReplyWatch(check);
    void watch.tick();
    void watch.tick();
    await flush();
    expect(check).toHaveBeenCalledTimes(1);
    answer(true);
    await flush();
    await watch.tick();
    expect(check).toHaveBeenCalledTimes(1);
  });
});

describe('unseenCount', () => {
  const reply = (id: number) => ({ id }) as ReportReply;
  it('counts replies not read, one on two reports once', () => {
    expect(unseenCount([])).toBe(0);
    expect(unseenCount([{}, { replies: [] }])).toBe(0);
    expect(
      unseenCount([
        { replies: [reply(1), reply(2)], seen: [1], notified: [1, 2] },
        { replies: [reply(2), reply(3)] },
        { replies: [reply(4)], seen: [4] },
      ])
    ).toBe(2);
  });
});
