# Paperwing

Free, open-source (AGPL-3.0) desktop PDF editor for Windows, macOS and Linux: Electron around a web
workspace, with the PDF tools of [BentoPDF](https://github.com/alam00000/bentopdf). It works offline,
with no accounts and no telemetry. This file is public, like the rest of the repository.

## Build and run

Node 22 or later. `docs/BUILDING.md` has the details.

```bash
npm ci && (cd desktop && npm ci)
cd desktop
npm run dev                 # build the web app into ../dist and start Paperwing
npm run build:web           # only build ../dist (about 20 s)
npm start                   # start with the dist that's there
```

## Test

`/verify` picks and runs the right checks for a change; use it before calling anything done.

```bash
npx tsc --noEmit                                   # types, tests included (what CI runs)
npx vitest run                                     # unit tests; add a name to run one file
npm run lint
cd desktop
node --test tests/packaging.test.mjs               # also after adding a desktop/*.cjs file
node bench/check-zoom.mjs                          # one app check (build:web first)
PAPERWING_URL=http://localhost:4173 npm run test:e2e   # with `npx vite preview --port 4173` running in ..
```

- `desktop/bench/check-*.mjs` drive the real app; `desktop/bench/README.md` says what each covers.
  They test `dist`, so build after changing code or branch.
- `check-view`, `check-engine`, `check-results` and `check-signatures` take a PDF, `check-tools` an
  output folder. The certificate ones need the made-up IDs CI creates (`PW_TEST_CERTS`).
- A new bench goes into `tests.yml`, `macos.yml` and `linux.yml`, the bench README, and the verify
  skill's `rules.mjs`.
- Test as a user would, with real clicks and keys, and check the result itself: the saved PDF, its
  pixels, order and size, not that something ran. Try it with no document, two documents, and
  another tab in front.

## How the code is organized

| Where                              | What                                                                                                                                                  |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app.html`, `src/acro/`            | The workspace: `app.ts` (tabs, menus, saving), `viewer.ts` (the viewer around the PDF engine), `keymap.ts` (every shortcut)                           |
| `src/acro/tools/`                  | Native tools: `specs/` describe a tool's options, `custom/` have their own interface, `registry.ts` lists them, `engine.ts` runs the hidden tool page |
| `src/reskin/`, `reskin/`           | What joins Paperwing to BentoPDF: styles and scripts for tool pages; build-time patches to the viewer and signer, names and wording                   |
| `sign/`, `src/sign/`               | The signing page, paperwingapp.com/sign: a page of its own that fills in and signs a request in the browser (`sign/README.md`)                        |
| `desktop/`                         | Electron: `main.cjs`, `preload.cjs`, and a file each for printing, scanning, certificates, sharing, reports, policies                                 |
| `relay/`                           | The Cloudflare Worker behind Help ▸ Report a problem                                                                                                  |
| `manual/`                          | The user manual's source                                                                                                                              |
| `src/js/`, `src/pages/`, `public/` | BentoPDF's own code                                                                                                                                   |
| `vendor/`                          | The pinned viewer and PDF engine                                                                                                                      |

## Rules

- Leave BentoPDF's code untouched; hook it from `reskin/` or `src/reskin/`. A change that can't be
  avoided is listed in `docs/UPSTREAM-PATCHES.md`.
- A viewer patch must match exactly once, or the build stops. Code that runs both in the engine's
  worker and directly needs a patch for each.
- The app calls the PDF engine's exports by their short names: a rebuilt engine goes through
  `scripts/engine-keep-exports.mjs`. Never ship an engine built on your own computer; CI builds it.
- Every change works on Windows, macOS and Linux: ⌘ on a Mac, where the app outlives its window.
- Chromium slows down hidden pages. Work in hidden tool frames can't wait on `requestAnimationFrame`,
  `requestIdleCallback` or `toBlob`.
- A file is never changed or lost without the user asking: keep unsaved changes through crashes, and
  save unchanged documents byte for byte.
- Nothing leaves the computer unless the user asks, except the update check and report replies.

## Design

- The right side is for the view and the selected object, the left panel for a tool's options, and
  the floating toolbar for what's used on the page.
- Use the CSS tokens (`--surface`, `--text`, `--accent`; `--rs-*` in tool pages), 32 px controls,
  pill buttons, 8 px popovers and Source Sans 3. Buttons go: quiet ones, Cancel, then the main one.
- Dialogs, dropdowns, tooltips and the viewer's own pop-ups all look like Paperwing, in light and
  dark, down to a 360×280 window.
- A native tool offers everything its BentoPDF page does: options, presets, previews, saved items.
- Desktop words: Choose and Save, not Upload and Download. Sentence case. BentoPDF's name appears
  only where it's credited.
- Shortcuts are defined only in `keymap.ts`; then run `npm run docs:shortcuts` in `desktop/`,
  and check its diff: lines added to `docs/SHORTCUTS.md` by hand are lost.

## Pull requests and releases

- Pull requests are rebased onto `main`, with every CI check green. One that brings in a BentoPDF
  release is merged with a merge commit instead (`docs/BUILDING.md`, Updating BentoPDF).
- Never skip the commit hooks. Write "Fixes #12" in the commit or pull request that fixes an issue.
- To release: follow `docs/BUILDING.md`, Releasing. Bump `desktop/package.json`, write `CHANGELOG.md`
  and `docs/RELEASE_NOTES.md` (its first part is What's new in the app; a unit test checks the
  version), then push the tag alone. CI builds a draft; the maintainer publishes it.
- Credit contributors, and reporters whose bugs were fixed, in `CONTRIBUTORS.md` and the notes.
