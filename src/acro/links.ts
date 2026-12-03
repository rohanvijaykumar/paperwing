/**
 * Links in a PDF. A click on a web or email link shows where it goes before
 * anything opens: the address, with its site in bold (a link's text can say
 * one site and go to another), and Open and Copy. A link to a page in the
 * same document goes there at once. Links that would open a file, another
 * PDF or an address of another kind aren't followed; they can be copied.
 */

/** What a link annotation's target says (the viewer's PdfLinkTarget) */
export type LinkTarget =
  | { kind: 'web'; url: string }
  | { kind: 'email'; url: string; address: string }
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
    if (url.protocol === 'mailto:')
      return {
        kind: 'email',
        url: url.href,
        address: decodeURIComponent(url.pathname),
      };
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

/** The popover's content for a web or email link (or a file's path): one
 * thin bar, the address and then the buttons */
export function linkPopover(
  t: Extract<LinkTarget, { kind: 'web' | 'email' | 'other' }>,
  actions: LinkActions,
  make: Make,
  icon: (
    name: 'link' | 'mail' | 'file' | 'copy' | 'trash' | 'externalLink',
    size?: number
  ) => Node
): HTMLElement {
  const address =
    t.kind === 'web'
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
          { class: 'lk-address', title: t.kind === 'email' ? t.url : t.text },
          make(
            'span',
            { class: 'lk-site' },
            t.kind === 'email' ? t.address : t.text
          )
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
    name: 'copy' | 'trash' | 'externalLink',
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
      'aria-label': t.kind === 'email' ? 'Email link' : 'Link',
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
          : t.kind === 'other' && t.file
            ? 'file'
            : 'link',
        16
      )
    ),
    address,
    note,
    make('span', { class: 'lk-sep', 'aria-hidden': 'true' }),
    t.kind !== 'other' &&
      button(
        'lk-open',
        t.kind === 'email' ? 'Write email' : 'Open link',
        'externalLink',
        actions.open
      ),
    button(
      'lk-copy',
      t.kind === 'email' ? 'Copy address' : 'Copy link',
      'copy',
      actions.copy
    ),
    actions.remove &&
      button('lk-remove', 'Remove link', 'trash', actions.remove)
  );
}
