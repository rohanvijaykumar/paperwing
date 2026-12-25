---
name: verify
description: Check a Paperwing change before calling it done. Picks and runs the tests and app checks that go with the changed files, looks at the result in the real app, and reports what passed, what failed and what couldn't be checked. Use after any code change, before a commit or pull request, and when asked to verify, test or check for regressions.
---

# Verify a change

Run everything from the repository's root (the folder with `app.html`). `npm ci` must have been run
there and in `desktop/`.

## 1. Plan

```bash
node .claude/skills/verify/run.mjs --plan
```

It compares the checkout, uncommitted work included, with `origin/main`. For a branch on top of
another, add `--base <that branch>`; for a change that's already in, `--range <before>..<after>`.

Read the diff yourself and compare it with the plan: which other features use the changed code? Add
their checks with `--also a,b` (`desktop/bench/README.md` says what each one covers). If a behaviour
that changed has no check, write one: a unit test in `src/tests/`, or a bench in `desktop/bench/`
(then add it to `rules.mjs` here, and to `tests.yml`, `macos.yml` and `linux.yml`).

## 2. Run

```bash
node .claude/skills/verify/run.mjs
```

Run it in the background: it takes from 10 minutes to over an hour. It builds the app, runs the type
check, unit tests, desktop tests, lint and format check together, the end-to-end tests when
the web app changed, then the app checks two at a time, those that measure time by themselves, and what failed once more alone. Use `--lanes 1` on a busy
computer. The logs and `summary.txt` are in the folder given by `--out` (default: `paperwing-verify`
in `BENCH_TMP`, or in `node_modules/.cache`).

Don't change the code or the branch in this checkout while it runs.

## 3. Look at it in the real app

Write a small steps file, outside the repository, that does what the change is about the way a user
would (real clicks and keys, not calls into the code), then:

```bash
node .claude/skills/verify/look.mjs <out-dir> <steps.mjs> [file.pdf…]
```

`look.mjs` explains the steps file. Look at every picture it saves, light and dark. For a bug fix,
also run the steps on the code without the fix: they must fail there, or they prove nothing.

## 4. Failures

- Never call a failure flaky or unrelated without proof: run the same check on the base commit, in
  another checkout with its own build. Failing there too means it isn't from this change; say so.
- A check that passed only when run again alone is reported apart. Read its first log.
- Fix the cause, not the check, then run step 2 again.

## 5. Report

Say it in three parts, with nothing left out:

- **Passed:** the checks, and what was seen in the real app.
- **Failed:** each with its message, and whether the base fails too.
- **Not checked:** the script's list, and anything else a person should try (other systems, real
  scanners and printers, the packaged app).
