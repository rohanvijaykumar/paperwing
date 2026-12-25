/**
 * When to ask about replies to the reports sent from this computer: a few
 * seconds after start, then about every three hours while Paperwing is
 * open. It goes by the clock, not by a long timer: a computer that slept
 * asks soon after it wakes.
 */
const MINUTE = 60_000;
/** How often the clock is looked at */
export const TICK = 10 * MINUTE;
export const CHECK_EVERY = 180 * MINUTE;
/** After a check that failed (offline, the service down) */
export const RETRY_AFTER = 30 * MINUTE;

export interface ReplyWatch {
  /** Checks now if it's time; the start-up check is the first one */
  tick(): Promise<void>;
  /** A check made elsewhere (My reports was opened) */
  checked(ok: boolean): void;
  /** Looks at the clock from now on */
  start(): void;
}

/**
 * `check` asks once: true if it got an answer, false if it failed, null if
 * there was nothing to ask or this isn't the moment (looked at again on
 * the next tick).
 */
export function createReplyWatch(
  check: () => Promise<boolean | null>
): ReplyWatch {
  let last: { at: number; ok: boolean } | null = null;
  let busy = false;
  const due = () => {
    if (!last) return true;
    const passed = Date.now() - last.at;
    // (the clock was set back: ask, rather than wait for it to catch up)
    return passed < 0 || passed >= (last.ok ? CHECK_EVERY : RETRY_AFTER);
  };
  const checked = (ok: boolean) => {
    last = { at: Date.now(), ok };
  };
  const tick = async () => {
    if (busy || !due()) return;
    busy = true;
    try {
      const ok = await check();
      if (ok !== null) checked(ok);
    } catch {
      checked(false);
    } finally {
      busy = false;
    }
  };
  return {
    tick,
    checked,
    start: () => void setInterval(() => void tick(), TICK),
  };
}
