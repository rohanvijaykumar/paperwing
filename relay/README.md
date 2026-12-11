# Report relay

The Cloudflare Worker behind **Help ▸ Report a problem**. It takes a report from the app and posts it to GitHub as **Paperwing Reports** (`paperwing-reports[bot]`), so people can report without a GitHub account. The full design is in `PLAN-BUG-REPORTS.md`.

- `src/report.ts`: the report model, its checks and the issue text. The app uses the same file.
- `src/replies.ts`: the maintainer's replies for My reports: which comments count, and their markdown as plain text.
- `src/github.ts`: GitHub App sign-in (JWT → installation token, narrowed to one repository and one permission).
- `src/handler.ts`: the relay itself, with no Cloudflare APIs, so it can be tested in Node (`src/tests/paperwing-report-relay.test.ts`).
- `src/worker.ts`: the Cloudflare wiring (KV, cache, email).
- `scripts/remove-report.mjs`: removes a report's pictures from the media repository.

## Routes

| Route                               | What it does                                                                                                                                                                                                       |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /v1/health`                    | `{ ok, paused }`                                                                                                                                                                                                   |
| `GET /v/<y>/<m>/<id>/recording.mp4` | A report's recording, played in the browser (from the media repository, as video, with ranges; cached an hour). Works while reports are paused                                                                     |
| `POST /v1/reports`                  | Multipart: `report` (JSON, `ReportInput`), `image-1`…`image-5`, `video`, `poster`. Returns `201 { issue, url, reportId, replyToken, comment? }`, or 413 / 422 / 429 (with `Retry-After`) / 503 when paused         |
| `GET /v1/status?issues=1,2`         | State, reason, milestone and link for up to 20 issues (cached 10 minutes). With `&replies=1` (apps from 2.2), also the maintainer's replies for the first 10 (see below)                                           |
| `GET /v1/search?q=…`                | Up to 5 open issues that match, for "Is this the same problem?"                                                                                                                                                    |
| `POST /v1/replies`                  | JSON `{ issue, reportId, token, text }`: the reporter's reply, posted on the issue as a comment (see below). `201 { id, url, createdAt }`, or 400 / 403 (wrong token) / 413 / 422 (`closed` or `gone`) / 429 / 503 |

## The maintainer's replies

With `replies=1`, `/v1/status` adds to each of the first 10 issues asked `replies` (the newest 10, oldest first: `id`, `author` (login), `createdAt`, `updatedAt`, `text`, `truncated?`, `url`), `olderReplies` (older replies counted among the comments read) and `earlierOnGithub: true` when earlier comments weren't read (the app then says replies _may_ be on GitHub). Issues that are gone (deleted: 404 or 410) are listed in a top-level `gone`. The app shows the replies in My reports and tells the reporter once ("The maintainer replied to your report"). A "Same problem" report's 201 answer also has `commentedAt` (when GitHub posted the comment), so My reports shows only replies after it.

**The reporter's replies.** Each report's 201 answer has a `replyToken`: the first 24 bytes of HMAC-SHA-256 over `owner/repo#issue#reportId`, keyed with `REPLY_SECRET` (an optional secret; without it, `IP_SALT`), base64url. Nothing is stored: `POST /v1/replies` works the token out again and compares it in constant time, so only the app that sent the report can reply, and only on that issue. A reply is at most 2,000 characters, made safe like report text (no HTML, no @mentions), quoted, and posted by the issues App with the marker `<!-- paperwing-reply: r-… -->` (never shown as a maintainer reply). Closed issues take replies for 30 days; locked, deleted and pull requests are refused. Replies count against the same daily limit as reports. Changing `REPLY_SECRET` (or `IP_SALT` while it's unset) makes every earlier token stop working.

- **What counts as a reply:** a comment by a person whose association is `OWNER`, `MEMBER` or `COLLABORATOR`. Bots (`paperwing-reports[bot]`, `github-actions[bot]`…) and the relay's own "Same problem" comments don't count. To keep one of your comments out of the app, put `<!-- paperwing-app: skip -->` in it.
- **Text only:** markdown and HTML are turned into plain text (links as "text (address)", pictures as "(picture)", code as written), direction overrides and control characters dropped, each reply cut to 1,500 characters with a link to the rest. Only the replies shown are converted, from at most 4,000 characters of markdown each, with bounded patterns (200 worst-case replies take about 0.1 s in Node).
- **GitHub requests:** an issue without comments costs none; otherwise one page of comments (a page size from 100 down to 50 is picked so the last page holds the newest 30 or more), rarely two. Replies for at most 10 issues a request, so a status with replies costs at most about 20 requests, kept as long as the status (10 minutes; the cache key has the comment count, so a new comment shows as soon as the status is read again). Older apps don't send `replies=1` and get exactly what they did, at no extra cost.
- **Per address:** with the `REPLIES_LIMIT` rate limiter (`[[ratelimits]]` in `wrangler.toml`, Wrangler 4.36 or later), at most 30 status-with-replies requests a minute per address hash, per Cloudflare location; over it, the status comes without replies. Without the binding, only the caps above apply.
- If the comments can't be read, `replies` is left out and the app keeps the replies it knew.

## Two GitHub Apps

There are two Apps so that neither can do the other's job. One App with Contents write on `paperwing` could push code or a `v*` tag, and a tag starts a release.

| App                         | Permissions                                       | Installed on (only)       |
| --------------------------- | ------------------------------------------------- | ------------------------- |
| **Paperwing Reports**       | Issues: Read and write. Metadata: Read (required) | `paperwing`               |
| **Paperwing Reports Media** | Contents: Read and write. Metadata: Read          | `paperwing-reports-media` |

Each token the relay asks for is also narrowed to that one repository and that one permission.

## Setting it up (Phase 0)

The maintainer does each step, in this order. Private keys and secrets are typed by the maintainer only.

1. **Media repository.** Create the public repository `rohanvijaykumar/paperwing-reports-media` with a README (so `main` exists). Its README says what it holds and how to ask for a picture to be removed. For staging, also create `paperwing-reports-test` (issues on) and `paperwing-reports-media-test`.
2. **Labels on `paperwing`:** `from-app`, `crash`, `wrong-result`, `display`, `performance`, `printing-scanning`, `signing` (`bug`, `enhancement` and `question` exist already). Create the same labels on the staging issues repository.
3. **The two Apps** (github.com/settings/apps/new), each with:
   - Homepage URL `https://paperwingapp.com`
   - Webhook off (untick **Active**)
   - The permissions in the table above, and nothing else
   - "Only on this account"

   For each App, generate a private key (**Credentials ▸ Key pairs**, a `.pem` download), then install it (**Only select repositories**) on its production repository and its staging one: Paperwing Reports on `paperwing` and `paperwing-reports-test`, Paperwing Reports Media on `paperwing-reports-media` and `paperwing-reports-media-test`. Staging and production share the Apps, keys and installation IDs; each Worker narrows every token to the one repository its environment names, so staging can only write to the test repositories. Note the **App ID** (on the App's page) and the **installation ID** (the number at the end of the installation's settings URL). The App's name is what issues show: "Paperwing Reports" appears as `paperwing-reports[bot]`.

   Optional: give the App a logo. Use Paperwing's own artwork, such as the app icon.

4. **Cloudflare.**
   - In `app/relay`: `npx wrangler kv namespace create LIMITS`. Put the id in `wrangler.toml`; do the same with `--env staging`.
   - **Email Routing** must be on for `paperwingapp.com` (it already forwards mail). The maintainer's address must be a verified destination; it goes in the `MAINTAINER_EMAIL` secret only, never in `wrangler.toml` (public).
   - Secrets, typed in when wrangler asks. The keys are read from the downloaded files:
     ```
     npx wrangler secret put ISSUES_APP_ID
     npx wrangler secret put ISSUES_INSTALLATION_ID
     npx wrangler secret put ISSUES_APP_KEY < path/to/paperwing-reports.private-key.pem
     npx wrangler secret put MEDIA_APP_ID
     npx wrangler secret put MEDIA_INSTALLATION_ID
     npx wrangler secret put MEDIA_APP_KEY < path/to/paperwing-reports-media.private-key.pem
     npx wrangler secret put IP_SALT          # any long random text
     npx wrangler secret put MAINTAINER_EMAIL
     ```
     Do the same with `--env staging` (and production with `--env=""`), and keep the `.pem` files somewhere safe, off the repository.
   - Deploy: `npx wrangler deploy --env staging`, then `npx wrangler deploy --env=""` (production is the top-level environment; wrangler asks for it to be named). The custom domains (`report-staging.paperwingapp.com`, `report.paperwingapp.com`) are created by the deploy.
5. **Check staging** with a development build, run as `PAPERWING_REPORT_URL=https://report-staging.paperwingapp.com npm run desktop`. Send a report with two screenshots, a recording and a name, then check on GitHub:
   - The issue is on `paperwing-reports-test`, by `paperwing-reports[bot]`, with its labels.
   - The screenshots show inline in the issue.
   - The recording's poster shows, and clicking it plays the video in the browser, from `/v/…` on the relay. (GitHub's own pages don't play an MP4: its file page has no player and raw is a download, and the upload that plays inline in issues is only for signed-in people, not Apps. `VIDEO_LINK = "blob"` or `"raw"` links GitHub instead.)
   - The email arrived, and the address is not on the issue.
   - An 11th report on the same day gets "try again tomorrow".
6. **Production.** Repeat step 5 against `report.paperwingapp.com` once, then close that test issue as "not planned" and remove its pictures with `scripts/remove-report.mjs`.

## Running it

- **Kill switch:** set `REPORTS_PAUSED = "1"` in `[vars]` and deploy. The app then offers to save the report and send it later, or to open it on GitHub.
- **Blocking someone:** the logs show an address hash (`who`), never the address itself. Add the hash to `BLOCKED` (comma-separated) and deploy.
- **Limits:** `DAILY_LIMIT` (per address, default 10) and `HOURLY_LIMIT` (all reports, default 60). GitHub itself allows 80 content-creating requests a minute and 500 an hour.
- **Logs:** `npx wrangler tail` shows each report's id, category, file count, size, result and address hash. It never shows names, emails or text.
- **Removing pictures:** `node relay/scripts/remove-report.mjs r-abc123` (needs `gh` signed in with write access to the media repository). This removes them from the current files; they stay in git history until that is rewritten.

## Tests

From `app/`: `npx vitest run src/tests/paperwing-report-relay.test.ts`. GitHub is a fake that records every request. The tests check that each App's token is only used on its own repository, the upload order and paths, cleanup when posting fails, the limits, mention checks, the duplicate comment, the email, status, the maintainer's replies (who counts, plain text, hostile markup, paging, caching, older apps), search and logs.
