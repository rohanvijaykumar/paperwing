/**
 * Writes docs/SHORTCUTS.md from the app's keymap (src/acro/keymap.ts),
 * so the documentation always matches the shortcuts the app handles.
 * Usage: npm run docs:shortcuts   (Node 22.6+ for TS imports; Prettier
 * lines up the tables). Words around the tables go here, not in the file.
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHORTCUTS, formatCombo, keysFor } from '../../src/acro/keymap.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
const kbd = (combo, mac) => `<kbd>${formatCombo(combo, mac)}</kbd>`;

let md = `# Keyboard shortcuts

Paperwing has Ctrl shortcuts for commands and single-key shortcuts for tools.
On macOS, ⌘ (Command) replaces Ctrl, except for switching documents, which uses Control.

You can also see this list in the app under **Help ▸ Keyboard shortcuts**, and search every command
with the command palette (${kbd('Shift+Ctrl+P', false)}).

> **Single-key accelerators** (the *Tools* section) work when no text field is focused. They are on by
> default; turn them off in **Menu ▸ Preferences** if you'd rather not use them.

`;
/** Said under a group's table */
const NOTES = {
  'Read aloud': `With a selection, Read this page aloud reads the selection, and Read aloud to the end reads from
it. While reading, click a word to read on from there.`,
};
const groups = [...new Set(SHORTCUTS.map((s) => s.group))];
for (const g of groups) {
  md += `## ${g}\n\n| Action | Windows and Linux | macOS |\n|---|---|---|\n`;
  for (const s of SHORTCUTS.filter((x) => x.group === g)) {
    const keys = (mac) =>
      keysFor(s, mac)
        .map((k) => kbd(k, mac))
        .join(' or ');
    md += `| ${s.label} | ${keys(false)} | ${keys(true)} |\n`;
  }
  md += '\n';
  if (NOTES[g]) md += `${NOTES[g]}\n\n`;
}
md += `## Also available

- **Esc** — return to the Select tool, close a menu, or leave read mode / full screen
- **Middle-click** a tab to close it; drag tabs to reorder them
- **Drag pages** from the thumbnails or Organize pages: hold **Ctrl** (**⌥** on a Mac) to copy them
  within the document; into another document they're copied, or moved with **Shift** held
- **Double-click** the grip of the floating toolbar to put it back in place
- **Enter** in the page box on the right rail jumps to that page
`;
writeFileSync(resolve(root, 'docs', 'SHORTCUTS.md'), md);
console.log('Wrote docs/SHORTCUTS.md');
