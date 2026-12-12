/**
 * Find text & redact's searching, off the main thread (redact-find-run.ts
 * talks to it): a user's own expression can take long on a page, and the
 * window must stay usable (and the search stoppable) meanwhile.
 */
import { findPage, fromSource, type Compiled } from './redact-find';
import type { FindReply, FindRequest } from './redact-find-run';

let compiled: Compiled | null = null;

self.onmessage = (event: MessageEvent<FindRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === 'spec') {
      compiled = fromSource(msg.spec);
      return;
    }
    if (!compiled) throw new Error('No search to run');
    const { hits, capped } = findPage(msg.text, compiled);
    (self as unknown as Worker).postMessage({
      id: msg.id,
      hits,
      capped,
    } satisfies FindReply);
  } catch (err) {
    (self as unknown as Worker).postMessage({
      id: 'id' in msg ? msg.id : -1,
      error: String((err as Error)?.message ?? err),
    } satisfies FindReply);
  }
};
