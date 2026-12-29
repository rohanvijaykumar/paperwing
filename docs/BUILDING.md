# Building, testing and releasing Paperwing

## Repository layout

Paperwing is a fork of [BentoPDF](https://github.com/alam00000/bentopdf) that keeps BentoPDF's code
untouched and adds three layers on top:

| Path                     | What it is                                                                                                                                 |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/`, `public/`, …     | **BentoPDF** — the 100+ tool pages and all PDF processing (upstream code)                                                                  |
| `app.html`, `src/acro/`  | **Paperwing workspace** — tabs, Home, All tools, document view, shortcuts, preferences                                                     |
| `src/reskin/`, `reskin/` | **Integration layer** — Paperwing's light/dark theme for every tool page, frame embedding, a Vite plugin that injects it all at build time |
| `desktop/`               | **Electron app** — window, `app://` protocol, file associations, native dialogs, packaging                                                 |

Paperwing modifies upstream code as little as possible: `vite.config.ts` (two lines registering
`reskin/vite-plugin-reskin.ts`) plus a few security fixes. Every change is listed in
[UPSTREAM-PATCHES.md](UPSTREAM-PATCHES.md); check it when merging a new BentoPDF release.

## Prerequisites

- Node.js **22** or newer and npm
- Windows 10/11, macOS 12+ or Linux (the Linux packages need `rpm` installed to make the `.rpm`)
- Google Chrome or Chromium for the end-to-end tests

```bash
npm ci                 # in the repository root (BentoPDF)
cd desktop && npm ci   # desktop shell
```

## Running

| Command (in `desktop/`) | What it does                                          |
| ----------------------- | ----------------------------------------------------- |
| `npm run dev`           | Build the web app into `../dist` and launch Paperwing |
| `npm start`             | Launch Paperwing using the existing `../dist` build   |
| `npm run build:web`     | Build only the web app (Vite, simple mode)            |

For fast UI work you can also run the Vite dev server from the repository root and open the
workspace in a browser:

```bash
SIMPLE_MODE=true npx vite          # then open http://localhost:5173/app.html
```

(On Windows `cmd`: `set SIMPLE_MODE=true && npx vite`.) In a browser, files open through the File
System Access API instead of native dialogs; everything else behaves the same.

## Testing

```bash
npx vitest run                         # unit tests (BentoPDF + src/tests/paperwing-shell.test.ts)
npx tsc --noEmit -p .                  # type check

# End-to-end UI tests (in desktop/), against a running dev server or preview:
PAPERWING_URL=http://localhost:5173 npm run test:e2e
```

The end-to-end suite (`desktop/tests/e2e.test.mjs`) drives the real interface in headless Chrome:
opening documents, keyboard shortcuts, unsaved-change prompts, reopening closed tabs, running a tool on
the open document, theming of tool pages, and more. Set `CHROME_PATH` if Chrome isn't found.

Checks against the built desktop app (in `desktop/`, after `npm run build:web`; temporary files go
to `BENCH_TMP`):

```bash
node bench/check-ui12.mjs              # toolbar menus, tooltips, page thumbnails, recovery, prompts
node bench/check-tools.mjs <out-dir>   # every tool: opens, errors, offline, main action, screenshot
node bench/check-ui-sweep.mjs          # every tool's panel, chrome, menus, dialogs: layout and look
node bench/check-results.mjs <a.pdf>   # tool results open unsaved, recovery after a crash
node bench/check-report.mjs            # Report a problem, against a local stand-in for the relay
```

Report a problem's relay (`relay/`, a Cloudflare Worker) has its own README with how to set it
up; its tests run with the unit tests (`src/tests/paperwing-report-relay.test.ts`). Development
builds can send reports to another relay with `PAPERWING_REPORT_URL` (packaged builds ignore it).

`check-tools.mjs` takes optional name filters (`node bench/check-tools.mjs out Timestamp`) and
writes `report.json` plus a screenshot of each tool, for reviewing toolbars and layout.

`check-ui-sweep.mjs` opens every tool in the left panel (as it opens, then with More options open
and each choice moved to its last), in both themes at the panel's normal and narrow width, with the
viewer's side panels, menus and main dialogs, and fails on what breaks Paperwing's look: anything
sticking out of the panel or cut off, rows of controls of different heights, the system's own
dropdowns or checkboxes, other fonts, unreadable text, white patches in the dark theme, missing
focus rings (`bench/ui-audit.mjs`). `--shots=<dir>` saves pictures of each for review; `--ci` (as
CI runs it) checks each tool once, in turn in each theme and width; name filters work as above.

### The certificate helpers

Use a certificate signs with the Digital IDs installed on the computer through a small helper
program (the private key never leaves the system; the helper only lists certificates and signs a
digest). They're built separately and packaged by `desktop/scripts/after-pack.cjs` into
`resources/certs` (release builds set `PAPERWING_REQUIRE_CERTS=1`, so they can't be left out):

```bash
pwsh desktop/native/win-certs/build.ps1 -Test   # Windows: paperwing-certs.exe (.NET SDK; runs on .NET Framework 4.8)
bash desktop/native/mac-certs/build.sh --test   # macOS: paperwing-certs (Swift, universal, ad-hoc signed)
node --test desktop/tests/certs.test.mjs        # the main process's side (desktop/certs.cjs)
```

`-Test` runs the helper's unit tests (`desktop/native/win-certs/tests`). To sign for real with test
IDs (keys that can't be exported, as on a smart card), then check every PDF with pyHanko and
OpenSSL:

```bash
pwsh desktop/native/win-certs/test-certs.ps1 -Create -Out certs.json   # macOS: native/mac-certs/test-keychain.sh create certs.json
PW_CERTS_HELPER=desktop/native/win-certs/out/paperwing-certs.exe PW_TEST_CERTS=certs.json \
  PW_SIGNED_OUT=signed npx vitest run src/tests/paperwing-cert-helper.test.ts src/tests/paperwing-pdf-sign.test.ts
python desktop/tests/validate-signed.py signed        # pip install pyHanko
node desktop/tests/openssl-verify.mjs signed
cd desktop && PW_TEST_CERTS=../certs.json node bench/check-cert-sign.mjs   # the real app, real clicks
cd desktop && PW_TEST_CERTS=../certs.json node bench/check-cert-results.mjs   # every result checked (pyHanko, OpenSSL, OCR); PW_QA_TSA=1: a real timestamp server
pwsh desktop/native/win-certs/test-certs.ps1 -Remove -Out certs.json   # deletes only those IDs
```

CI does all of this on Windows (`windows-certs` in `tests.yml`) and macOS (`macos.yml`).

### Share

Share (the Share button, Menu ▸ Share…) sends the document as a PDF: an email with it attached,
the system's sharing, the file on the clipboard, or the file in File Explorer / Finder
(`desktop/share.cjs`). On macOS Electron's share menu and the mail app do it; on Windows a small
helper, `paperwing-share.exe`, does the share sheet, the email (Simple MAPI) and the clipboard.
It's built with the C# compiler that comes with .NET Framework 4.8 (nothing to install) and
packaged into `resources/share` (release builds set `PAPERWING_REQUIRE_SHARE=1`):

```bash
powershell desktop/native/win-share/build.ps1 -Test   # Windows: paperwing-share.exe
node --test desktop/tests/share.test.mjs              # the main process's side
cd desktop && node bench/check-share.mjs              # the real app, real clicks (writes what it would share to a log)
```

### Pages dragged out of the window

Pages dragged from the thumbnails or Organize pages stay a pointer drag inside the window
(`src/acro/page-drag.ts`). At its edge the system's own drag takes over with a PDF of them
(`desktop/drag-out.cjs`, Electron's `startDrag`), a copy kept like Share's.

```bash
node --test desktop/tests/drag-out.test.mjs           # the main process's side
cd desktop && node bench/check-page-drag.mjs          # the real app (writes what it would drag to a log)
CI=1 node bench/check-page-drag-real.mjs              # the system's drag: takes your mouse over, so run it in CI
```

### Scanning

`desktop/scan.cjs` is one service over every way of reaching a scanner; each speaks the same JSON
lines (the scanner contract, in its header):

- **Windows**: `paperwing-scan.exe` (x64: WIA and 64-bit TWAIN) and `paperwing-twain32.exe` (x86:
  32-bit TWAIN), .NET Framework 4.8 on NAPS2's scanning libraries, in `desktop/native/win-scanner`.
  Build with the .NET SDK: `node desktop/native/win-scanner/build.mjs` (`--test` also runs the unit
  tests and the helpers). The output (`native/win-scanner/out`) ships as `resources/scanner`.
  `node --test desktop/tests/win-scanner.test.mjs` runs them with no scanner; CI also scans with
  the TWAIN Working Group's sample scanner (installed on the runner only, never on a PC of ours).
- **macOS**: `paperwing-scan` (`desktop/native/mac-scanner`, Swift on ImageCaptureCore), built
  with `desktop/native/mac-scanner/build.sh` (universal; `--test` runs it) and added to the app by
  `scripts/after-pack.cjs`.
- **Network scanners** (eSCL / AirScan): `desktop/escl.cjs` and `desktop/mdns.cjs`, in the main
  process. `desktop/tests/fake-escl.mjs` is a pretend network scanner for tests and benches
  (`node desktop/tests/fake-escl.mjs --adf 3 --duplex` runs one).

The pages are cleaned up in the renderer (`src/acro/scan-image.ts`, in a worker; the encoders and
the PDF in `scan-pdf.ts`); the dialog is `src/acro/scan.ts`.

**Without a scanner**, development builds stand in three scanners when `PAPERWING_SCAN_TEST=1` is
set (`desktop/scan-test.cjs`, not shipped): one reached through several drivers, with a flatbed (a
document lying on the glass) and a two-sided feeder; a one-sided gray feeder; and a network-only
flatbed. `PAPERWING_SCAN_TEST_PAGES` sets the sheets in the feeder, `PAPERWING_SCAN_TEST_BLANK` and
`PAPERWING_SCAN_TEST_SKEW` which pages come out blank or crooked, and
`PAPERWING_SCAN_TEST_ERROR=paper-jam` (or `double-feed@2`: after two pages) makes it fail.
`PAPERWING_TEST_OPEN=<file.pdf>` and `PAPERWING_TEST_FOLDER=<folder>` answer the open and folder
dialogs in development builds, so benches can use Browse… and Save multiple files
(`PAPERWING_TEST_OPEN=:cancel|<file.pdf>`: cancelled the first time, then that file).
`npm run test:scan`, `bench/check-scan.mjs`, `bench/check-scan-more.mjs` and
`bench/check-scan-network.mjs` (the pretend network scanner) use them; `bench/check-controls.mjs`
checks the dropdowns, links and bars look and work alike. A real scanner is still the
final test.

### The signing page

`npm run build:sign` builds paperwingapp.com/sign, where someone signs a PDF sent from Paperwing,
into `dist-sign/`. It isn't part of the app: the website serves it.
[`sign/README.md`](../sign/README.md) says how it works, how to try it and what its server has to
send. `node bench/check-sign-page.mjs` (in `desktop/`) builds and checks it.

## Screenshots

The README's screenshots (`docs/screenshots/*.webp`) are taken from the real desktop app, off the
screen, with the made-up documents in `docs/screenshots/samples/`. After a design change, rebuild
and take them again:

```bash
cd desktop && npm run build:web && npm run docs:screenshots   # or only some: hero organize
```

`hero-dark` also makes `social-preview.png`, the image GitHub shows when the repository is shared.
GitHub uses it only once it's uploaded in the repository's **Settings ▸ General ▸ Social preview**.

`desktop/scripts/gen-screenshots.mjs` takes the website's, from the web build.

## Packaging

| Command (in `desktop/`) | Output in `desktop/release/`                                                                                                                   |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run dist:win`      | `Paperwing-Setup-<v>-x64.exe` and `Paperwing-Portable-<v>-win-x64.zip`                                                                         |
| `npm run dist:mac`      | `Paperwing-<v>-mac-arm64.dmg` and `…-mac-x64.dmg` (must run on macOS)                                                                          |
| `npm run dist:linux`    | `Paperwing-linux-x86_64.AppImage` (no version: it updates itself in place), `Paperwing-<v>-linux-amd64.deb`, `…-x86_64.rpm` and the arm64 ones |
| `npm run pack`          | Unpacked app folder only, for quick checks                                                                                                     |

Packaging is configured in `desktop/electron-builder.yml`. The app icons are generated from
`desktop/build/icon.svg` by `node scripts/gen-icons.mjs`: `icon.ico` for Windows (16–256 px, edge
to edge like other Windows apps), `icon-mac.png` (on Apple's icon grid, with its margin and shadow)
and `icon-linux.png` (512 px, edge to edge), plus `icon.png`, the artwork as drawn (the
development app's window icon and the README's logo). Run it again after changing the SVG, and copy
the SVG to `public/paperwing.svg`, the logo inside the app.

### Linux

- **Three formats, x64 and arm64.** The AppImage runs on any distribution and updates itself. The
  `.deb` (Ubuntu, Debian, Mint…) and `.rpm` (Fedora, RHEL, openSUSE) install like other apps; their
  update notice downloads the new package for the user to open (`resources/package-type` says which
  one the app is). Built on Ubuntu 22.04: they need its glibc (2.35) or newer.
- **The AppImage needs no libfuse2:** `toolsets.appimage: '1.0.3'` is the static runtime.
- **Chromium's sandbox.** Ubuntu 24.04 and later block the user namespaces it needs, except for apps
  with an AppArmor profile. The `.deb` installs one (electron-builder's); the AppImage's launcher
  turns the sandbox off where it can't run, and the app says so once (`linuxUnsandboxed` in
  `main.cjs`).
- **The `.rpm`** lists Fedora's and openSUSE's names for each library, and leaves out the
  `/usr/lib/.build-id` links, which would clash with other Electron apps.
- **Checked by `.github/workflows/linux.yml`:** both packages started on Ubuntu 24.04 with the
  sandbox restriction on, installed and started on Debian 12/13, Ubuntu 22.04/24.04, Fedora,
  AlmaLinux 9, openSUSE Tumbleweed and Leap, the AppImage on Arch, and the arm64 ones on an arm64
  machine (`bench/check-linux-app.mjs`).

### Keeping the download small

- **LibreOffice is downloaded on demand.** `soffice.wasm.gz` and `soffice.data.gz` (~77 MB) are
  left out of the package. `npm run build:web` writes `desktop/engines.json` with their sizes,
  SHA-256 hashes and a release tag derived from their content (`engine-libreoffice-<hash>`). When a
  tool first asks for them, `main.cjs` downloads them from that release on GitHub, verifies the hash
  and caches them in the user data folder. The release workflow uploads them automatically.
  To test against a local copy, serve `public/libreoffice-wasm/` and start the app with
  `PAPERWING_ENGINE_BASE=http://localhost:<port>`.
- **The other engines are bundled.** PyMuPDF, Ghostscript and coherentpdf (from the
  `@bentopdf/pymupdf-wasm`, `@bentopdf/gs-wasm` and `coherentpdf` packages) are copied into
  `dist/engines/` by `build-web.mjs`, so the tools that use them work offline. So is OCR: the
  Tesseract worker, its LSTM cores, the English data (`@tesseract.js-data/eng`) and Noto Sans for
  the text layer. Other OCR languages download once, from jsDelivr, when first used.
- **Pre-compressed `.br`/`.gz` copies** that Vite emits for web servers are deleted after the build.
- **Chromium trimming:** English locales only (`electronLanguages`), maximum compression, and
  `scripts/after-pack.cjs` removes the DirectX shader compiler DLLs used only by WebGPU.

### Code signing (optional)

Builds are unsigned by default, which is why Windows SmartScreen and macOS Gatekeeper show a warning
on first launch (see [INSTALL.md](INSTALL.md)). To sign:

- **Windows:** set `CSC_LINK` (path/URL/base64 of a `.pfx`) and `CSC_KEY_PASSWORD`.
- **macOS:** set `CSC_LINK`/`CSC_KEY_PASSWORD` for a _Developer ID Application_ certificate, change
  `mac.identity` in `electron-builder.yml` from `'-'` to `null` (auto-discover) or your identity name,
  set `hardenedRuntime: true`, and add notarisation credentials (`APPLE_ID`,
  `APPLE_APP_SPECIFIC_PASSWORD`, `APPLE_TEAM_ID`) with `notarize: true`.

In GitHub Actions, add these as repository secrets and expose them as environment variables in
`.github/workflows/release.yml`, and remove `CSC_IDENTITY_AUTO_DISCOVERY: 'false'`.

## Releasing

1. Update `version` in `desktop/package.json` and add a section to `CHANGELOG.md`.
2. Put the issues this release fixes into its milestone, so the app's **My reports** shows "Fixed in
   1.3.2": `node desktop/scripts/set-milestones.mjs 1.3.2` lists them (from "Fixes #…" in commits
   and the merged pull requests), and `--apply` sets them.
3. Update `docs/RELEASE_NOTES.md` (it becomes the GitHub release description).
   Run `node desktop/scripts/contributors.mjs` and add anyone new to `CONTRIBUTORS.md` (code, and
   bug reports that were fixed). `node desktop/scripts/credits.mjs 1.3.2` lists who reported this
   release's fixes from the app (Help ▸ Report a problem), with the name each one asked to be
   credited by.
4. Commit, then tag and push the branch and the tag (push only this one tag: GitHub doesn't start
   workflows when more than three tags are pushed at once):
   ```bash
   git tag v1.0.0
   git push origin main
   git push origin v1.0.0
   ```
5. The **Release desktop apps** workflow builds Windows and macOS on GitHub's runners (about
   15–25 minutes) and creates a **draft release** with all installers and a `SHA256SUMS.txt`.
   It also publishes the LibreOffice engine files to an `engine-libreoffice-<hash>` pre-release
   if that engine version hasn't been published yet. Leave that pre-release in place: installed
   apps download from it.
6. Open the draft on GitHub, check the notes and assets, and click **Publish release**.

The in-app update check compares against the latest _published_ release of the repository set in
`desktop/package.json` → `paperwing.repository`.

The Windows installer updates itself from the repository in `desktop/electron-builder.yml` →
`publish`, using the release's `latest.yml` and `.blockmap` assets, so keep those attached. Drafts
and pre-releases are invisible to it: installed copies start downloading only once a release is
published as the latest one. Don't replace an installer after publishing; `latest.yml` holds its
SHA-512, and a mismatch makes every update fail.

## Updating BentoPDF

BentoPDF comes in two parts, both pinned: its code, merged from a BentoPDF release (below), and
its viewer and PDF engine, the `bentopdf-viewer` and `bentopdf-pdfium` packages, installed from
the exact files in `vendor/` (never from npm, so nothing changes until those files are replaced).
Paperwing patches the viewer while building (`reskin/viewer-patches.ts`) and relies on parts of
it (`src/acro/viewer.ts`), so an update can break a feature without a single error. These checks
catch that:

- The build stops if a viewer patch no longer fits (`reskin/vite-plugin-reskin.ts`), naming it.
- `src/tests/paperwing-viewer-patches.test.ts`: every patch fits the installed viewer exactly
  once, and the patched code still parses.
- `desktop/bench/check-viewer.mjs`: every viewer plugin, method and element Paperwing uses is
  still there (read from `src/acro`, so new uses are covered), and what each patch fixes still
  works: the store's state snapshot, PDFs whose spaces are tabs, fallback fonts chosen by name,
  no tooltip error when a document closes under it.
- `desktop/bench/check-zoom.mjs`: Ctrl/⌘ + wheel and pinch zoom, which use the viewer's own
  wheel handler and zoom preview, and the centred pages and zoom preview patches (where the
  page is painted, frame by frame).
- `desktop/bench/check-page-display.mjs`: zooming in Single page view and Two-page view, frame
  by frame (the 'zoom keeps to the page shown' patch).

Every update:

1. One BentoPDF version per pull request, on its own branch (`update/bentopdf-2.8.12`), with
   nothing else in it, so that if something breaks it can be reverted alone.
2. Merge the release (below). If it comes with a new viewer or engine, replace the files in
   `vendor/` and the two `file:` entries in `package.json` in the same pull request.
3. `npm ci && npx vitest run`, then `cd desktop && npm run build:web`.
4. If the build stops on a patch: find what the code it replaces became in
   `node_modules/bentopdf-viewer/dist/` and update the patch's `from` and `to`; if the viewer
   now fixes the problem itself, delete the patch and its row in `docs/UPSTREAM-PATCHES.md`.
   `PAPERWING_VIEWER_SKIP="name,name"` builds without a patch, for trying things out only.
5. If `check-viewer.mjs` reports something missing, find what replaced it in the viewer and
   update `src/acro` to match.
6. Both CI workflows green (Tests, macOS), which run all of the above and the other desktop
   checks; then look over a few tool pages in both themes.
7. Go through `docs/UPSTREAM-PATCHES.md`: take upstream's version of anything it now fixes.

Merging a BentoPDF release:

```bash
# upstream = https://github.com/alam00000/bentopdf (fetched without its tags, so BentoPDF's
# version tags never mix with Paperwing's)
git fetch upstream refs/tags/v2.8.11:refs/tags/upstream/v2.8.11
git merge upstream/v2.8.11           # the BentoPDF release you want
npm ci && npx vitest run && (cd desktop && npm run build:web)
```

Conflicts are rare because Paperwing's code lives in its own folders. When they happen they're
usually in `vite.config.ts`, `package-lock.json` or repository files Paperwing replaced (README,
CONTRIBUTING, workflows, issue templates) — keep Paperwing's version of those.

Paperwing also removed BentoPDF's web-hosting files (Docker, nginx, Helm chart, Cloudflare and
Unraid configs, the air-gap bundle) and its documentation website. If upstream changed any of them,
the merge reports a modify/delete conflict; resolve it by keeping them deleted:

```bash
git status --short | grep '^DU' | cut -c4- | xargs git rm
```

Upstream tests that check the removed hosting files (such as `src/tests/csp-headers.test.ts`) go
too. If upstream renames a tool page, update the ids in `src/acro/catalog.ts` and add the old id to
`RENAMED_TOOLS` in `src/acro/prefs.ts`, so pinned and recently used tools follow it (2.8.10
renamed `pdf-to-docx`, `encrypt-pdf` and `decrypt-pdf`).

After merging, look over a few tool pages in both themes: new upstream markup may need a small
addition to `src/reskin/reskin.css` or `apps.css`.
