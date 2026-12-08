/**
 * What check-tools.mjs found, in short, failing on what is never right: a
 * tool that errored, came up blank or never showed, a feature the page was
 * refused, or a request for something not bundled (the app is offline).
 * Console errors are listed for review, not failed on (some tools log
 * expected ones).
 *   node bench/tools-summary.mjs <report.json>
 */
import { readFileSync } from 'node:fs';

const file = process.argv[2];
if (!file) throw new Error('usage: node bench/tools-summary.mjs <report.json>');
const report = JSON.parse(readFileSync(file, 'utf8'));
const bad = report.filter(
  (t) =>
    /^error/i.test(t.status ?? '') ||
    /BLANK|no tool frame|not found in sidebar/i.test(t.status ?? '') ||
    t.blocked?.length ||
    t.network?.length
);
const noisy = report.filter((t) => t.errors?.length && !bad.includes(t));
const statuses = {};
for (const t of report) {
  const key = String(t.status ?? '?')
    .replace(/\s*\(.*$/, '')
    .slice(0, 40);
  statuses[key] = (statuses[key] ?? 0) + 1;
}
console.log(`${report.length} tools`);
for (const [k, n] of Object.entries(statuses).sort((a, b) => b[1] - a[1]))
  console.log(`  ${String(n).padStart(3)}  ${k}`);
if (noisy.length) {
  console.log(`console errors (for review) in ${noisy.length} tool(s):`);
  for (const t of noisy) console.log(`  ${t.name}: ${t.errors[0]}`);
}
if (bad.length) {
  console.log(`PROBLEMS in ${bad.length} tool(s):`);
  for (const t of bad)
    console.log(
      `  ${t.name}: ${t.status}${t.blocked?.length ? ` | BLOCKED ${t.blocked[0]}` : ''}${t.network?.length ? ` | NETWORK ${t.network[0]}` : ''}`
    );
}
process.exit(bad.length ? 1 : 0);
