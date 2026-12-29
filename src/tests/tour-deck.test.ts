/**
 * What's new's tour (tour.ts, tour-deck.ts): when it opens by itself, and
 * which cards it shows to whom. The cards' claims must be 2.2's, as the
 * release notes give them.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

(globalThis as any).__PAPERWING_VERSION__ = '2.2.0';
(globalThis as any).__PAPERWING_REPO__ = 'owner/paperwing';
// (Preferences has Make default, as on Windows and Linux)
const bridge = vi.hoisted(() => {
  const bridge = { platform: 'win32', makeDefaultApp: vi.fn() as unknown };
  (globalThis as any).paperwing = bridge;
  return bridge;
});

import {
  TOUR_FOR,
  hasTour,
  launchNotice,
  showsCard,
  updatedFrom,
  versionLine,
} from '../acro/tour-deck';
import { tourCards } from '../acro/tour';

const version: string = JSON.parse(
  readFileSync(resolve(__dirname, '../../desktop/package.json'), 'utf8')
).version;

describe("the tour's version", () => {
  it('is about this version line', () => {
    expect(TOUR_FOR).toBe(versionLine(version));
    expect(hasTour(version)).toBe(true);
  });

  it('is shown in any 2.2.x, and only there', () => {
    expect(hasTour('2.2.0')).toBe(true);
    expect(hasTour('2.2.7')).toBe(true);
    expect(hasTour('v2.2.1')).toBe(true);
    expect(hasTour('2.1.0')).toBe(false);
    expect(hasTour('2.3.0')).toBe(false);
    expect(hasTour('2.20.0')).toBe(false);
    expect(hasTour('3.2.0')).toBe(false);
  });
});

describe('what a launch says', () => {
  it('welcomes a first launch, with the tour offered', () => {
    expect(launchNotice('2.2.0', '', false)).toBe('welcome');
    expect(launchNotice('2.2.3', '', false)).toBe('welcome');
    // (a version without a tour has nothing to offer)
    expect(launchNotice('2.3.0', '', false)).toBe('nothing');
  });

  it('opens the tour after an update into 2.2 from an older line', () => {
    // (1.2.3 and earlier didn't note their version)
    expect(launchNotice('2.2.0', '', true)).toBe('tour');
    expect(launchNotice('2.2.0', '1.2.4', true)).toBe('tour');
    expect(launchNotice('2.2.0', '2.0.3', true)).toBe('tour');
    expect(launchNotice('2.2.0', '2.1.0', true)).toBe('tour');
    expect(launchNotice('2.2.4', '2.1.0', true)).toBe('tour');
  });

  it('only says Paperwing was updated within 2.2, or after it', () => {
    expect(launchNotice('2.2.1', '2.2.0', true)).toBe('updated');
    expect(launchNotice('2.2.10', '2.2.9', true)).toBe('updated');
    expect(launchNotice('2.3.0', '2.2.1', true)).toBe('updated');
  });

  it('says nothing for the same version or an older one', () => {
    expect(launchNotice('2.2.0', '2.2.0', true)).toBe('nothing');
    expect(launchNotice('2.2.0', '2.2.1', true)).toBe('nothing');
    expect(launchNotice('2.2.0', '99.0.0', true)).toBe('nothing');
  });
});

describe('cards about an earlier version', () => {
  const since21 = { since: '2.1' };

  it('are for those updating from before it', () => {
    expect(showsCard(since21, updatedFrom(''))).toBe(true);
    expect(showsCard(since21, '1.2.4')).toBe(true);
    expect(showsCard(since21, '2.0.3')).toBe(true);
    expect(showsCard(since21, '2.1.0')).toBe(false);
    expect(showsCard(since21, '2.1.2')).toBe(false);
    expect(showsCard(since21, '2.2.0')).toBe(false);
  });

  it('are left out when where they came from is unknown', () => {
    expect(showsCard(since21, undefined)).toBe(false);
    expect(showsCard(since21, '')).toBe(false);
    expect(showsCard({}, undefined)).toBe(true);
  });

  it('keep a version that noted itself, and mark one that didn’t', () => {
    expect(updatedFrom('2.0.3')).toBe('2.0.3');
    expect(updatedFrom('')).toBe('0.0.0');
  });
});

describe("the tour's cards", () => {
  const notes = readFileSync(
    resolve(__dirname, '../../docs/RELEASE_NOTES.md'),
    'utf8'
  );
  const section = (name: string) => {
    // (the heading itself: "New in 2.2", not "New in 2.2.1")
    const lines = notes.split('\n');
    const at = lines.findIndex((l) => l.trim() === `### ${name}`);
    const from =
      at < 0 ? -1 : lines.slice(0, at).reduce((n, l) => n + l.length + 1, 0);
    return notes.slice(from, notes.indexOf('\n### ', from + 4));
  };
  const plain = (s: string) => s.replace(/[’‘]/g, "'");

  it("show 2.2's news, with 2.1's for those updating from 2.0 or older", () => {
    const from20 = tourCards(false, '2.0.3').map((c) => c.id);
    const from21 = tourCards(false, '2.1.0').map((c) => c.id);
    const help = tourCards(false).map((c) => c.id);
    expect(from20).toContain('comments');
    expect(from21).not.toContain('comments');
    expect(help).toEqual(from21);
    expect(from20.length).toBe(from21.length + 1);
    expect(from21[0]).toBe('hello');
    // (what the updates within 2.2 brought comes first, the latest first)
    expect(from21.slice(1, 6)).toEqual([
      'request',
      'drag-pages',
      'manual',
      'default-app',
      'batch',
    ]);
  });

  it('leave out the default PDF app where Preferences has no button for it', () => {
    const make = bridge.makeDefaultApp;
    bridge.makeDefaultApp = undefined;
    const ids = tourCards(false).map((c) => c.id);
    bridge.makeDefaultApp = make;
    expect(ids).toContain('manual');
    expect(ids).not.toContain('default-app');
  });

  it('say which version each card is about', () => {
    const cards = tourCards(false, '0.0.0');
    expect(cards[0].kicker).toBe(`Paperwing ${TOUR_FOR}`);
    for (const c of cards.slice(1))
      expect(c.kicker).toBe(`New in ${c.since ?? c.version ?? TOUR_FOR}`);
  });

  it('end with all the changes, whoever they are for', () => {
    for (const from of ['0.0.0', '2.1.0', undefined]) {
      const cards = tourCards(false, from);
      expect(cards.at(-1)!.action?.label).toBe('All the changes');
    }
  });

  it('claim only what the release notes say is new in that version', () => {
    const new22 = plain(section('New in 2.2'));
    const new21 = plain(section('New in 2.1'));
    for (const c of tourCards(false, '0.0.0').slice(1)) {
      const words = c.version
        ? plain(section(`New in ${c.version}`))
        : c.since === '2.1'
          ? new21
          : new22;
      // (Page display and Split view are two items in the notes)
      for (const part of plain(c.title).split(' and Split view'))
        expect(words, c.title).toContain(
          c.id === 'display' ? part : `**${part}`
        );
      if (c.id === 'display') expect(words).toContain('**Split view**');
    }
  });

  it('keep 2.0 and 2.1 wording out of the news', () => {
    for (const c of tourCards(false, '0.0.0')) {
      const text = typeof c.text === 'string' ? c.text : '';
      expect(`${c.kicker} ${c.title} ${text}`).not.toMatch(/2\.0/);
      if (!c.since) expect(`${c.kicker} ${text}`).not.toMatch(/2\.1/);
    }
  });

  it('welcome someone new with the features, Batch actions among them', () => {
    const cards = tourCards(true);
    expect(cards[0].title).toBe('Welcome to Paperwing');
    expect(cards.map((c) => c.id)).toContain('batch');
    expect(cards.some((c) => c.since)).toBe(false);
    for (const c of cards.slice(1)) expect(c.kicker).toBe('');
    expect(cards.at(-1)!.action).toBeUndefined();
  });

  it('draw every picture', () => {
    for (const c of [...tourCards(false, '0.0.0'), ...tourCards(true)]) {
      const art = c.art();
      expect(art.classList.contains('tour-art'), c.id).toBe(true);
      expect(art.querySelector('.tour-ui, .tour-term'), c.id).not.toBeNull();
    }
  });
});
