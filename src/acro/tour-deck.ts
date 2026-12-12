/**
 * When the tour of what's new (tour.ts) shows, and which cards it has:
 * kept apart from the tour so it can be tested without drawing it.
 *
 * The tour is about one version line (TOUR_FOR: 2.2). Any 2.2.x opens it
 * from Help ▸ What's new, and once by itself after an update into 2.2
 * from an older version; an update within 2.2 (2.2.0 to 2.2.1) only says
 * Paperwing was updated. Later versions show their release notes until
 * their own tour is written.
 */
import { isNewer } from './updates';

/** The version line the tour is about */
export const TOUR_FOR = '2.2';

/** A version's line: "2.2.1" → "2.2" */
export function versionLine(version: string): string {
  const [major, minor] = version
    .replace(/^v/, '')
    .split(/[.-]/)
    .map((n) => parseInt(n, 10) || 0);
  return `${major ?? 0}.${minor ?? 0}`;
}

/** Does this version have the tour (any 2.2.x)? */
export const hasTour = (version: string): boolean =>
  versionLine(version) === TOUR_FOR;

/**
 * What a launch says, given the version running, the one last run
 * (prefs.seenVersion; '' if none was noted) and whether Paperwing has run
 * here before:
 *  - 'welcome': a first launch, a toast that offers the tour
 *  - 'tour': updated into the tour's line from an older one
 *  - 'updated': the "Paperwing was updated" toast
 *  - 'nothing': the same version, an older one, or a first launch of a
 *    version without a tour
 */
export type LaunchNotice = 'welcome' | 'tour' | 'updated' | 'nothing';

export function launchNotice(
  now: string,
  seen: string,
  ranBefore: boolean
): LaunchNotice {
  if (seen === now) return 'nothing';
  if (!seen && !ranBefore) return hasTour(now) ? 'welcome' : 'nothing';
  // Nothing to tell going back to an older version. (1.2.3 and earlier
  // didn't note their version: having run before is enough.)
  if (seen && !isNewer(now, seen)) return 'nothing';
  if (hasTour(now) && (!seen || versionLine(seen) !== versionLine(now)))
    return 'tour';
  return 'updated';
}

/** The version updated from, as kept for the tour: one too old to have
 *  noted its version (1.2.3 and earlier) is '0.0.0' */
export const updatedFrom = (seen: string): string => seen || '0.0.0';

/**
 * Is a card shown to someone updating from `from`? A card about an
 * earlier version (since: '2.1') only to those updating from before it:
 * 2.1.0 may never have reached someone on 2.0. Not knowing where they
 * came from (a first install), it's left out.
 */
export function showsCard(
  card: { since?: string },
  from: string | undefined
): boolean {
  if (!card.since) return true;
  if (from === undefined || from === '') return false;
  return isNewer(`${card.since}.0`, from);
}
