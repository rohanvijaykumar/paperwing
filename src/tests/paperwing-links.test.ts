import { describe, expect, it } from 'vitest';
import { linkTarget, splitUrl } from '../acro/links';

const uri = (u: string) => ({ type: 'action', action: { type: 3, uri: u } });

describe('links in a PDF', () => {
  it('a web address, with or without its scheme', () => {
    expect(linkTarget(uri('https://www.example.com/a?b=1'))).toEqual({
      kind: 'web',
      url: 'https://www.example.com/a?b=1',
    });
    expect(linkTarget(uri('  www.example.com/docs '))).toEqual({
      kind: 'web',
      url: 'https://www.example.com/docs',
    });
  });

  it('an email address, a phone number', () => {
    expect(linkTarget(uri('mailto:hello%40example.com?subject=Hi'))).toEqual({
      kind: 'email',
      url: 'mailto:hello%40example.com?subject=Hi',
    });
    expect(linkTarget(uri('tel:+1-555-0100'))).toEqual({
      kind: 'phone',
      url: 'tel:+1-555-0100',
    });
    expect(linkTarget(uri('sms:+15550100'))).toEqual({
      kind: 'phone',
      url: 'sms:+15550100',
    });
  });

  it('a page in the same document, as an action or a destination', () => {
    expect(
      linkTarget({
        type: 'action',
        action: { type: 1, destination: { pageIndex: 2 } },
      })
    ).toEqual({ kind: 'page', pageIndex: 2 });
    expect(
      linkTarget({ type: 'destination', destination: { pageIndex: 0 } })
    ).toEqual({ kind: 'page', pageIndex: 0 });
  });

  it("isn't followed: scripts, files, other PDFs", () => {
    expect(linkTarget(uri('javascript:alert(1)'))).toEqual({
      kind: 'other',
      text: 'javascript:alert(1)',
      file: false,
    });
    expect(linkTarget(uri('file:///C:/secret.exe'))).toMatchObject({
      kind: 'other',
      file: true,
    });
    expect(
      linkTarget({ type: 'action', action: { type: 4, path: 'setup.exe' } })
    ).toEqual({ kind: 'other', text: 'setup.exe', file: true });
    expect(
      linkTarget({ type: 'action', action: { type: 2, path: 'other.pdf' } })
    ).toEqual({ kind: 'other', text: 'other.pdf', file: true });
  });

  it('nothing to show: no target, or text that is no address', () => {
    expect(linkTarget(undefined)).toEqual({ kind: 'none' });
    expect(linkTarget(uri('not an address'))).toEqual({ kind: 'none' });
    expect(linkTarget({ type: 'action', action: { type: 0 } })).toEqual({
      kind: 'none',
    });
  });

  it('shows the site apart from the rest of the address', () => {
    expect(splitUrl('https://www.example.com/docs/start?ref=pdf#top')).toEqual({
      site: 'example.com',
      rest: '/docs/start?ref=pdf#top',
    });
    expect(splitUrl('https://example.com/')).toEqual({
      site: 'example.com',
      rest: '',
    });
    expect(splitUrl('http://example.com:8080/x')).toEqual({
      site: 'example.com',
      rest: ':8080/x',
    });
    // (a look-alike stays visible: the real site is what's in bold)
    expect(splitUrl('https://paypal.com.evil.example/login').site).toBe(
      'paypal.com.evil.example'
    );
  });
});
