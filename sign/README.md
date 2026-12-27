# The signing page

paperwingapp.com/sign. Someone gets a PDF by email, opens it here, fills in the marked fields, signs,
and emails it back. It's a static page: the PDF is read, filled in and saved by the browser. There's
no server, no account, and nothing is uploaded or kept, the signature included.

| Where                                      | What                                                                            |
| ------------------------------------------ | ------------------------------------------------------------------------------- |
| `sign/`                                    | The page's HTML, its build (`vite.config.ts`) and what it may load (`csp.mjs`)  |
| `src/sign/main.ts`                         | The steps: choose the PDF, fill in and sign, send back                          |
| `src/sign/fields.ts`                       | Which fields, whose turn it is, what's left, the emails                         |
| `src/sign/answers.ts`                      | What's typed, held to what the sender set for it                                |
| `src/sign/pages.ts`, `pdf.ts`              | The pages and fields, drawn by PDF.js                                           |
| `src/sign/save.ts`                         | The signed PDF                                                                  |
| `src/sign/send.ts`                         | Sending it back: the share menu on a phone, else saving it and opening an email |
| `src/acro/sign-request/`                   | The request in the PDF, shared with the app                                     |
| `src/acro/tools/custom/sign-pdf-dialog.ts` | The signature dialog, Fill & Sign's own                                         |

It uses the app's styles and dialogs, so it looks like Paperwing, but nothing that needs the app.

## What has to stay true

- **The original is never rewritten.** What's filled in is added to the end of the file (PDF.js's
  incremental save), so the signed PDF begins with exactly the bytes that were sent. `save.ts`
  checks each file for that, and gives none that fails.
- **Only the fields asked for** can be changed when the PDF carries a request.
- **What someone signed is locked.** Their own fields become read only (`sign-request/lock.ts`), the
  next signer's don't. That keeps answers from being changed by accident; what shows that nothing was
  changed is the app's check.
- **No scripts from the PDF run.** The standard form scripts are read as the settings that made them.
- **Nothing goes out.** The page loads only its own files, sends nothing, and keeps nothing.
- **It never asks for a password**, to a PDF or to anything else.
- A request that has been sent has to open in every later version of the page.

## Try it

```bash
npm run build:sign                                  # into dist-sign/
npx vite preview --config sign/vite.config.ts       # http://localhost:4173/sign/
cd desktop && node bench/check-sign-page.mjs --shots <folder>
node bench/check-sign-attack.mjs                    # PDFs made to harm it
```

## Serving it

Copy `dist-sign/` to `/sign/` on the site. The policy in `csp.mjs` is in the page already; the server
has to send it as well, with `frame-ancestors 'none'` (a header only), in place of the site's own
policy, which allows more. With Caddy, inside the site's block:

```caddyfile
@sign path /sign /sign/*
header @sign {
	Content-Security-Policy "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; style-src 'self'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'"
	Referrer-Policy no-referrer
	X-Content-Type-Options nosniff
	Cross-Origin-Opener-Policy same-origin
	Cross-Origin-Resource-Policy same-origin
}
```

and the site's own `Content-Security-Policy` only where that doesn't match (`@site not path /sign
/sign/*`): Caddy would otherwise replace this one with it. Files in `/sign/assets/` have their
contents in their names, so they can be cached for good; the page itself can't.

`check-sign-attack.mjs --origin https://paperwingapp.com` tries the page as it's served there, with
its headers.

The page has to be live before a version of the app that links to it is released.
