/**
 * Puts every issue a release fixes into that version's milestone, so the
 * app's My reports can say "Fixed in 1.3.2" (and "it's fixed" once someone
 * has that version). The issues: those the release's commits close ("Fixes
 * #123", "Closes #45", "Resolves #9") and those its merged pull requests
 * close. Issues closed as not planned are left out.
 *
 * Prints what it would do; --apply creates the milestone if needed and sets
 * it on each issue (this writes to GitHub as you, through the gh CLI).
 *   node desktop/scripts/set-milestones.mjs 1.3.2 [--from v1.3.1] [--apply]
 */
import { execFileSync } from 'node:child_process';

const REPO = 'rohanvijaykumar/paperwing';
const args = process.argv.slice(2);
const version = args.find((a) => /^\d+\.\d+\.\d+/.test(a));
const apply = args.includes('--apply');
const fromAt = args.indexOf('--from');
if (!version) {
  console.error(
    'Usage: node desktop/scripts/set-milestones.mjs <version> [--from <tag>] [--apply]'
  );
  process.exit(2);
}

const run = (cmd, ...a) =>
  execFileSync(cmd, a, { encoding: 'utf8', maxBuffer: 32 << 20 }).trim();
const git = (...a) => run('git', ...a);
const gh = (...a) => run('gh', ...a);
const tagExists = (t) => {
  try {
    git('rev-parse', '--verify', '--quiet', `refs/tags/${t}`);
    return true;
  } catch {
    return false;
  }
};

// The release: its tag if it's there yet, otherwise what's checked out
const to = tagExists(`v${version}`) ? `v${version}` : 'HEAD';
const from =
  fromAt >= 0
    ? args[fromAt + 1]
    : git('describe', '--tags', '--abbrev=0', '--match', 'v*', `${to}^`);
console.log(`Release ${version}: ${from}..${to}`);

const numbers = new Set();
// 1. Commits that say what they close
const CLOSES = /\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)[:\s]+#(\d+)/gi;
for (const m of git('log', '--format=%B', `${from}..${to}`).matchAll(CLOSES))
  numbers.add(Number(m[1]));
// 2. Pull requests merged in between, and what they close
const since = git('log', '-1', '--format=%cI', from);
const until = git('log', '-1', '--format=%cI', to);
const prs = JSON.parse(
  gh(
    'pr',
    'list',
    '-R',
    REPO,
    '--state',
    'merged',
    '--limit',
    '200',
    '--search',
    `merged:${since.slice(0, 10)}..${until.slice(0, 10)}`,
    '--json',
    'number,mergedAt,closingIssuesReferences'
  )
).filter((p) => p.mergedAt > since && p.mergedAt <= until);
for (const p of prs)
  for (const i of p.closingIssuesReferences ?? []) numbers.add(i.number);

// Only issues (not pull requests), not closed as not planned
const issues = [];
for (const n of [...numbers].sort((a, b) => a - b)) {
  const i = JSON.parse(gh('api', `repos/${REPO}/issues/${n}`));
  if (i.pull_request) continue;
  if (i.state_reason === 'not_planned' || i.state_reason === 'duplicate')
    continue;
  issues.push(i);
}
if (!issues.length) {
  console.log('No issues closed by this release.');
  process.exit(0);
}

const milestones = JSON.parse(
  gh('api', `repos/${REPO}/milestones?state=all&per_page=100`)
);
let milestone = milestones.find((m) => m.title === version);
for (const i of issues)
  console.log(
    `  #${i.number} ${i.title}${i.milestone?.title === version ? '  (already in it)' : i.milestone ? `  (now in ${i.milestone.title})` : ''}`
  );
if (!apply) {
  console.log(
    `\n${milestone ? 'Milestone exists.' : `Milestone ${version} will be created.`} Run again with --apply to set it.`
  );
  process.exit(0);
}
if (!milestone) {
  milestone = JSON.parse(
    gh(
      'api',
      '-X',
      'POST',
      `repos/${REPO}/milestones`,
      '-f',
      `title=${version}`
    )
  );
  console.log(`Created milestone ${version}`);
}
for (const i of issues) {
  if (i.milestone?.title === version) continue;
  gh(
    'api',
    '-X',
    'PATCH',
    `repos/${REPO}/issues/${i.number}`,
    '-F',
    `milestone=${milestone.number}`
  );
  console.log(`  #${i.number} → ${version}`);
}
