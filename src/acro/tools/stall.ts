/**
 * A run that shows no change for a long time: some work never finishes
 * (an office file the converter stalls on, with no CPU used), and there's
 * no time limit to end it (a long OCR is fine). After STALL_MS of the same
 * words and percentage, the panel says it's taking longer than usual and
 * offers Stop; it never stops on its own. Any change hides that again and
 * the wait starts over.
 */

/** How long a run may show the same thing before it's said to be taking
 *  longer than usual */
export const STALL_MS = 2 * 60 * 1000;

/** What the panel says then, beside its Stop button */
export const STALL_TEXT = 'This is taking longer than usual.';

/** For the benches: a shorter wait, in ms (never set in normal use) */
export const STALL_KEY = 'paperwing:stall-ms';

/** The wait: STALL_MS, or a bench's shorter one */
export function stallDelay(): number {
  try {
    const ms = Number(localStorage.getItem(STALL_KEY));
    if (Number.isFinite(ms) && ms > 0) return ms;
  } catch {
    /* no storage: the usual wait */
  }
  return STALL_MS;
}

export interface StallWatch {
  /** What the run shows now: anything new hides the note and starts the
   *  wait again */
  see(shown: string): void;
  /** The run is over: no more watching */
  end(): void;
  /** The note is showing */
  readonly stalled: boolean;
}

/**
 * Watches a run's progress from its start: `onStall` once it has shown
 * the same thing for `delay` ms, `onResume` when something new shows after
 * that.
 */
export function watchStall(
  onStall: () => void,
  onResume: () => void,
  delay: number = stallDelay()
): StallWatch {
  let last: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stalled = false;
  let ended = false;
  const wait = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (ended) return;
      stalled = true;
      onStall();
    }, delay);
  };
  wait();
  return {
    see(shown) {
      if (ended || shown === last) return;
      last = shown;
      if (stalled) {
        stalled = false;
        onResume();
      }
      wait();
    },
    end() {
      ended = true;
      stalled = false;
      clearTimeout(timer);
    },
    get stalled() {
      return stalled;
    },
  };
}
