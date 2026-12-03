/**
 * Who to thank in a release: the reports sent from the app (label
 * `from-app`) that the release fixed (closed, in the version's milestone),
 * with the "Reported by" each one gives, including "Same problem" reports
 * added as comments. Lines ready for the release notes and CONTRIBUTORS.md.
 * Needs the GitHub CLI (gh), signed in. Only reads.
 *   node desktop/scripts/credits.mjs 1.3.2
 */
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = 'rohanvijaykumar/paperwing';
const BOT = 'paperwing-reports';

/** "Reported by **Jane** (@janedoe) from the Paperwing app" → who */
export function reporterFrom(text) {
  const clean = String(text ?? '')
    .replace(/⁠/g, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
  const both =
    /Reported by \*\*(.+?)\*\* \(@([A-Za-z0-9-]+)\) from the Paperwing app/.exec(
      clean
    );
  if (both) return { name: both[1], github: both[2] };
  const named = /Reported by \*\*(.+?)\*\* from the Paperwing app/.exec(clean);
  if (named) return { name: named[1], github: null };
  const gh = /Reported by @([A-Za-z0-9-]+) from the Paperwing app/.exec(clean);
  if (gh) return { name: null, github: gh[1] };
  return null;
}

/** How CONTRIBUTORS.md credits someone: their GitHub profile if known */
export const creditName = (r) =>
  r.github ? `[@${r.github}](https://github.com/${r.github})` : r.name;

function main() {
  const version = process.argv[2];
  if (!version) {
    console.error('Usage: node desktop/scripts/credits.mjs <version>');
    process.exit(2);
  }
  const gh = (...args) =>
    execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 32 << 20 });
  const issues = JSON.parse(
    gh(
      'issue',
      'list',
      '-R',
      REPO,
      '--state',
      'closed',
      '--label',
      'from-app',
      '--milestone',
      version,
      '--limit',
      '500',
      '--json',
      'number,title,body,url,stateReason'
    )
  ).filter((i) => i.stateReason !== 'NOT_PLANNED');
  if (!issues.length) {
    console.log(`No reports from the app in milestone ${version}.`);
    return;
  }
  const people = new Map();
  for (const issue of issues) {
    const found = [];
    const own = reporterFrom(issue.body);
    if (own) found.push(own);
    const { comments } = JSON.parse(
      gh(
        'issue',
        'view',
        String(issue.number),
        '-R',
        REPO,
        '--json',
        'comments'
      )
    );
    for (const c of comments)
      if (c.author?.login?.startsWith(BOT)) {
        const r = reporterFrom(c.body);
        if (r) found.push(r);
      }
    if (!found.length)
      console.log(`#${issue.number} ${issue.title}: reported anonymously`);
    for (const r of found) {
      const key = (r.github ?? r.name).toLowerCase();
      const entry = people.get(key) ?? { ...r, issues: [] };
      entry.issues.push(issue);
      people.set(key, entry);
    }
  }
  console.log(`\nReporters to thank in ${version}:\n`);
  for (const p of people.values()) {
    const list = p.issues
      .map(
        (i) =>
          `${i.title.replace(/^\[\w+\]\s*/, '')} ([#${i.number}](${i.url}), ${version})`
      )
      .join('; ');
    console.log(`- ${creditName(p)}: ${list}`);
  }
}

if (
  process.argv[1] &&
  resolve(fileURLToPath(import.meta.url)) === resolve(process.argv[1])
)
  main();
