/**
 * Links in a PDF. A click on a link shows where it goes before anything
 * opens: a web address with its site in bold (a link's text can say one
 * site and go to another), an email address or a phone number, with Open
 * (Send email, Call, Send text) and Copy. A link to a page in the same
 * document goes there. Links that would open a file, another PDF or an
 * address of another kind aren't followed; they can be copied.
 */

/** What a link annotation's target says (the viewer's PdfLinkTarget) */
export type LinkTarget =
  | { kind: 'web'; url: string }
  | { kind: 'email'; url: string }
  /** tel: (a call) or sms: (a text) */
  | { kind: 'phone'; url: string }
  | { kind: 'page'; pageIndex: number }
  /** Not followed: a file, another PDF, or an address of another kind */
  | { kind: 'other'; text: string; file: boolean }
  | { kind: 'none' };

/** The viewer's PdfActionType */
const GOTO = 1;
const REMOTE_GOTO = 2;
const URI = 3;
const LAUNCH = 4;

export function linkTarget(target: any): LinkTarget {
  const dest =
    target?.type === 'destination'
      ? target.destination
      : target?.type === 'action' && target.action?.type === GOTO
        ? target.action.destination
        : null;
  if (dest && Number.isInteger(dest.pageIndex))
    return { kind: 'page', pageIndex: dest.pageIndex };
  const action = target?.type === 'action' ? target.action : null;
  if (action?.type === URI && typeof action.uri === 'string') {
    const raw = action.uri.trim();
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      // "www.example.com" with no scheme: a web address all the same
      try {
        url = new URL(`https://${raw}`);
        if (!/^[\w-]+(\.[\w-]+)+/.test(raw)) return { kind: 'none' };
      } catch {
        return { kind: 'none' };
      }
    }
    if (url.protocol === 'http:' || url.protocol === 'https:')
      return { kind: 'web', url: url.href };
    if (url.protocol === 'mailto:') return { kind: 'email', url: url.href };
    if (url.protocol === 'tel:' || url.protocol === 'sms:')
      return { kind: 'phone', url: url.href };
    return { kind: 'other', text: raw, file: url.protocol === 'file:' };
  }
  if (
    (action?.type === LAUNCH || action?.type === REMOTE_GOTO) &&
    typeof action.path === 'string' &&
    action.path
  )
    return { kind: 'other', text: action.path, file: true };
  return { kind: 'none' };
}

/** An email link's address, or a phone link's number, as shown and copied
 *  ("mailto:a@b.com?subject=Hi" → "a@b.com") */
export function plainAddress(href: string): string {
  const url = new URL(href);
  let text = url.pathname;
  try {
    text = decodeURIComponent(text);
  } catch {
    // (kept as it is)
  }
  return text.trim() || href;
}

/** A web address as shown: the site (bold) and the rest */
export function splitUrl(href: string): { site: string; rest: string } {
  const url = new URL(href);
  const site = url.hostname.replace(/^www\./, '');
  let rest = url.href.slice(url.origin.length);
  if (rest === '/') rest = '';
  if (url.port) rest = `:${url.port}${rest}`;
  return { site, rest };
}

export interface LinkActions {
  open: () => void;
  copy: () => void;
  remove?: () => void;
}

type Make = (
  tag: string,
  attrs?: Record<string, unknown>,
  ...children: (Node | string | false | null | undefined)[]
) => HTMLElement;

/** The popover's content for a link (or one that isn't followed): one slim
 * bar, the address and then the buttons */
export function linkPopover(
  t: Extract<LinkTarget, { kind: 'web' | 'email' | 'phone' | 'other' }>,
  actions: LinkActions,
  make: Make,
  icon: (
    name:
      | 'link'
      | 'file'
      | 'copy'
      | 'trash'
      | 'externalLink'
      | 'mail'
      | 'phone',
    size?: number
  ) => Node
): HTMLElement {
  const plain = t.kind === 'email' || t.kind === 'phone';
  const sms = t.kind === 'phone' && t.url.startsWith('sms:');
  const address = plain
    ? make(
        'div',
        { class: 'lk-address', title: plainAddress(t.url) },
        make('span', { class: 'lk-site' }, plainAddress(t.url))
      )
    : t.kind === 'web'
      ? (() => {
          const { site, rest } = splitUrl(t.url);
          return make(
            'div',
            { class: 'lk-address', title: t.url },
            make('span', { class: 'lk-site' }, site),
            rest && make('span', { class: 'lk-rest' }, rest)
          );
        })()
      : make(
          'div',
          { class: 'lk-address', title: t.text },
          make('span', { class: 'lk-site' }, t.text)
        );
  const why =
    t.kind === 'other' &&
    (t.file
      ? 'This link opens a file. Paperwing doesn’t open files from links.'
      : 'Paperwing doesn’t open this kind of link.');
  const note =
    why && make('span', { class: 'lk-note', title: why }, 'Not opened');
  const button = (
    cls: string,
    label: string,
    name: 'copy' | 'trash' | 'externalLink' | 'mail' | 'phone',
    onClick: () => void
  ) =>
    make(
      'button',
      {
        type: 'button',
        class: `icon-btn ${cls}`,
        'aria-label': label,
        title: label,
        onClick,
      },
      icon(name, 16)
    );
  return make(
    'div',
    {
      class: 'lk-pop',
      role: 'dialog',
      'aria-label':
        t.kind === 'email'
          ? 'Email link'
          : t.kind === 'phone'
            ? 'Phone link'
            : 'Link',
      'aria-description': why || undefined,
      // (it takes the focus when it opens, with no ring: Enter opens the
      // link, Tab goes on to the buttons)
      tabindex: '-1',
      onKeydown: (e: KeyboardEvent) => {
        if (
          e.key === 'Enter' &&
          e.target === e.currentTarget &&
          t.kind !== 'other'
        ) {
          e.preventDefault();
          actions.open();
        }
      },
    },
    make(
      'span',
      { class: 'lk-icon', 'aria-hidden': 'true' },
      icon(
        t.kind === 'email'
          ? 'mail'
          : t.kind === 'phone'
            ? 'phone'
            : t.kind === 'other' && t.file
              ? 'file'
              : 'link',
        16
      )
    ),
    address,
    note,
    make('span', { class: 'lk-sep', 'aria-hidden': 'true' }),
    t.kind === 'email'
      ? button('lk-open', 'Send email', 'mail', actions.open)
      : t.kind === 'phone'
        ? button('lk-open', sms ? 'Send text' : 'Call', 'phone', actions.open)
        : t.kind !== 'other' &&
          button('lk-open', 'Open link', 'externalLink', actions.open),
    button(
      'lk-copy',
      t.kind === 'email'
        ? 'Copy address'
        : t.kind === 'phone'
          ? 'Copy number'
          : 'Copy link',
      'copy',
      actions.copy
    ),
    actions.remove &&
      button('lk-remove', 'Remove link', 'trash', actions.remove)
  );
}
