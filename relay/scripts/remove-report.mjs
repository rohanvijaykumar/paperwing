#!/usr/bin/env node
// Removes one report's pictures and recording from the media repository.
//   node relay/scripts/remove-report.mjs r-abc123 [--repo owner/name] [--yes]
// Uses `gh` (signed in, with write access to the media repository). The
// files leave the current tree; they stay in git history until that is
// rewritten.
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const id = args.find((a) => /^r-[a-z2-9]{6}$/.test(a));
const repoAt = args.indexOf('--repo');
const repo =
  repoAt >= 0 ? args[repoAt + 1] : 'rohanvijaykumar/paperwing-reports-media';
const yes = args.includes('--yes');
if (!id) {
  console.error(
    'Usage: node relay/scripts/remove-report.mjs r-abc123 [--repo owner/name] [--yes]'
  );
  process.exit(2);
}

const gh = (...a) =>
  execFileSync('gh', a, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });

const tree = JSON.parse(gh('api', `repos/${repo}/git/trees/main?recursive=1`));
const files = tree.tree.filter(
  (f) => f.type === 'blob' && f.path.split('/').includes(id)
);
if (!files.length) {
  console.log(`Nothing found for ${id} in ${repo}.`);
  process.exit(0);
}
for (const f of files) console.log(`  ${f.path}`);
if (!yes) {
  console.log(
    `\n${files.length} file(s). Run again with --yes to remove them.`
  );
  process.exit(0);
}
for (const f of files) {
  gh(
    'api',
    '-X',
    'DELETE',
    `repos/${repo}/contents/${f.path}`,
    '-f',
    `message=Remove report ${id}`,
    '-f',
    `sha=${f.sha}`
  );
  console.log(`Removed ${f.path}`);
}
