/**
 * The Cloudflare Worker: wires the relay (handler.ts) to Cloudflare's
 * runtime: KV for the counters, the cache, and Email Routing's send binding
 * for the private email to the maintainer. Deploy: relay/README.md.
 */
import { EmailMessage } from 'cloudflare:email';
import { createHandler, type Env as RelayEnv } from './handler';

interface SendEmail {
  send(message: EmailMessage): Promise<void>;
}

interface Env extends RelayEnv {
  /** Email Routing's send binding, limited to the maintainer's address */
  REPORT_EMAIL?: SendEmail;
  FROM_EMAIL?: string;
  MAINTAINER_EMAIL?: string;
}

/** A plain-text email, as raw MIME */
function mime(from: string, to: string, subject: string, text: string) {
  const id = `<${crypto.randomUUID()}@paperwingapp.com>`;
  return [
    `From: Paperwing reports <${from}>`,
    `To: ${to}`,
    `Subject: ${subject.replace(/[\r\n]+/g, ' ')}`,
    `Message-ID: ${id}`,
    `Date: ${new Date().toUTCString()}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: 8bit',
    '',
    text,
  ].join('\r\n');
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cache = (caches as unknown as { default: Cache }).default;
    const handle = createHandler({
      fetch: (input, init) => fetch(input, init),
      now: () => Date.now(),
      random: (n) => crypto.getRandomValues(new Uint8Array(n)),
      cache: {
        match: (key) => cache.match(key),
        put: (key, res) => cache.put(key, res),
      },
      sendEmail:
        env.REPORT_EMAIL && env.FROM_EMAIL && env.MAINTAINER_EMAIL
          ? (subject, text) =>
              env.REPORT_EMAIL!.send(
                new EmailMessage(
                  env.FROM_EMAIL!,
                  env.MAINTAINER_EMAIL!,
                  mime(env.FROM_EMAIL!, env.MAINTAINER_EMAIL!, subject, text)
                )
              )
          : undefined,
    });
    return handle(request, env);
  },
};
