# AI Verification Log

This log records real problems found while building and deploying Tracked-Docs with an AI coding agent, and how each one was caught and locked down. The build happened on 2026-12-27/28. Implementation fixes 1–4 landed in commit `1f318c04cb06ea130d0a6f200f859c1d07ca2e42`; the smoke-test assertion fix in item 5 is in commit `7441d83c2af5fc0274631034ba5fd3bb038c1e59`; the production hydration fix in item 6 is in commit `d0aecda841b2fd018061e8e1a73fee28e35dd035`. The repository is public at https://github.com/aditya-fend/tracked-docs and deployed at https://tracked-docs.vercel.app.

| # | Area | What the agent got wrong | Caught by | Regression guard |
|---|---|---|---|---|
| 1 | PDF.js lifecycle | Called a `destroy()` method that does not exist on `PDFDocumentProxy` | `pnpm typecheck` | `pnpm typecheck` + Playwright smoke test |
| 2 | API input parsing | Trusted JSON bodies to be objects without validating `null`/arrays | Code and security review, then API test | `tests/security.test.ts` non-object JSON test |
| 3 | Link creation validation | Malformed passcode/expiry types silently became `null`, weakening link protection | Negative API test written before the fix (got `201` instead of `400`) | `tests/security.test.ts` malformed types test |
| 4 | Playwright dev server | Passed `--` to `pnpm dev`, which Next.js interpreted as the project directory | `pnpm test:e2e` failed before the browser launched | Playwright `webServer` config + smoke test |
| 5 | Viewer gate cache assertion | Expected exact `Cache-Control: private, no-store` on the SSR gate page, which Next.js dev rewrites | `pnpm test:e2e` failed on the new header assertion | `tests/e2e/smoke.spec.ts` gate header assertions |
| 6 | Date rendering during hydration | Formatted dates with `Intl.DateTimeFormat` in the server's timezone (UTC on Vercel), which differed from the browser's local timezone | Live browser smoke against the deployed app reported React hydration errors #425/#418/#423 | UTC formatting in `lib/format.ts`; `tests/e2e/smoke.spec.ts` fails on any `pageerror` |

## 1. Non-existent PDF.js `destroy()` method

- **Prompt / task:** Implement the PDF viewer with `pdfjs-dist`: load `/api/viewer/[token]/file`, render every page to canvas, then clean up on unmount.
- **What the agent produced:** Cleanup code that held the resolved `PDFDocumentProxy` and called `pdf.destroy()`. This looks plausible because destroying the loaded document is the right intent, and TypeScript had not run yet.
- **Why it looked right:** The agent used a method name that exists on many async resource wrappers in JavaScript, and the cleanup was buried in an effect return where it is easy to skim.
- **How it was detected:** `pnpm typecheck` failed with `Property 'destroy' does not exist on type 'PDFDocumentProxy'`. In `pdfjs-dist` 6.5.438, teardown belongs to the loading task returned by `getDocument()`.
- **Fix:** Keep the `PDFDocumentLoadingTask` reference and call `loadingTask.destroy()` in the effect cleanup, including cancellation after `task.promise` resolves.
- **Regression evidence:** Type checking is part of the required check set; `tests/e2e/smoke.spec.ts` (`owner uploads a PDF, shares a protected link, and sees page analytics`) renders a two-page PDF and closes the viewer context, exercising mount/unmount.

## 2. API handlers trusted `readJsonBody` to return an object

- **Prompt / task:** Add JSON API routes for auth, links, unlock, and viewer events using a shared `readJsonBody(req)` helper.
- **What the agent produced:** Handlers did something like `const body = (await readJsonBody(req)) as { email?: unknown }`, then read properties directly.
- **Why it looked right:** The UI always sends a JSON object, TypeScript casts silenced the type checker, and happy-path tests passed. But a client can send JSON `null`, an array, or a primitive; reading a property from `null` throws and would be mapped to a `500 internal_error` rather than a validation error.
- **How it was detected:** Code review of the error boundary and input layer found the unguarded cast. A regression test invokes `/api/auth/signup` and `/api/documents/[id]/links` with `body: null` and asserts a `400 invalid_json` response instead of a crash.
- **Fix:** Added `readJsonObject()` in `lib/http.ts`, which rejects `null`, arrays, and non-objects with `AppError("INVALID_JSON")`. JSON API handlers now call it, and error maps include `INVALID_JSON: 400`.
- **Regression evidence:** `tests/security.test.ts` → `security matrix` → `rejects non-object JSON bodies with 400 instead of crashing`.

## 3. Malformed passcode or expiry types silently weakened a link

- **Prompt / task:** Add `POST /api/documents/[id]/links` with optional expiry and optional passcode.
- **What the agent produced:** The route normalized input like `typeof body.passcode === "string" && body.passcode.length > 0 ? body.passcode : null`, and did the same for `expiresAt`. Any non-string value (number, array, object) silently became `null`.
- **Why it looked right:** It read like defensive normalization of two optional fields, and the UI only sends strings or `null`. In fact it fails open: sending `{ "passcode": 1234 }` created an unprotected link, and sending `{ "expiresAt": ["2099-01-01"] }` created a never-expiring link. Both returned HTTP `201`.
- **How it was detected:** Security review asked what happens when JSON types differ from the UI contract. A test written before the fix sent malformed passcodes and expiries and asserted `400`; it failed with `expected 400, received 201` and also checked that no link row was inserted.
- **Fix:** The route now only converts `undefined`, `null`, and empty string to `null`; every other value is passed raw to `createLink()`. `createLink` already rejects wrong types with `INVALID_PASSCODE` / `INVALID_EXPIRY`, so the API returns `400` and creates nothing.
- **Regression evidence:** `tests/security.test.ts` → `security matrix` → `rejects malformed expiry and passcode types instead of weakening link protection`.

The same review confirmed other critical paths are explicitly covered: cross-owner document/link/analytics access returns `404`, invalid/expired/revoked tokens return uniform `404`, protected file/event routes return `403` without leaking PDF bytes, and file responses include the required security headers.

## 4. Playwright `webServer` command passed `--` to Next.js

- **Prompt / task:** Configure Playwright to start the Next.js dev server on port 3100 against the test database.
- **What the agent produced:** `command: "DATABASE_URL=... pnpm dev -- -p 3100"`.
- **Why it looked right:** `--` is the usual way to forward arguments through package scripts in npm/pnpm. But the `dev` script is `next dev`, so Next received `--` as a positional value and failed.
- **How it was detected:** `pnpm test:e2e` exited before launching Chromium with Next's error: `Invalid project directory provided, no such directory: .../sendnow-proof/-p`.
- **Fix:** Changed the command to `pnpm dev -p 3100` and configured the web server URL to `http://127.0.0.1:3100/login`.
- **Regression evidence:** `pnpm test:e2e` starts the configured server and passes `tests/e2e/smoke.spec.ts` (1 passed, 14.0s in the final local run).

## 5. Smoke test assumed exact framework Cache-Control on SSR page

- **Prompt / task:** After adding `setSecurityHeaders(res)` to the viewer API routes and `getServerSideProps`, assert the gate page also returns `Cache-Control: private, no-store`.
- **What was wrong:** The assertion was too strict for the dev server. Next.js 14.2.35 dev overwrites `Cache-Control` on dynamically rendered pages with `no-store, must-revalidate` after `getServerSideProps` runs (`node_modules/next/dist/server/base-server.js`). The security intent still holds: the response is not cacheable.
- **How it was detected:** The Playwright run after adding the assertion failed with `Expected: "private, no-store" / Received: "no-store, must-revalidate"`; the page itself rendered correctly. The PDF file route unit test still asserts the exact `private, no-store` header from the API handler.
- **Fix:** The E2E assertion now requires `cache-control` to contain `no-store` and not contain `public`, while still requiring `referrer-policy: no-referrer`, `x-robots-tag: noindex`, and `x-content-type-options: nosniff`.
- **Regression evidence:** `tests/e2e/smoke.spec.ts` passes with the adjusted gate-header assertion; `tests/security.test.ts` still asserts exact `private, no-store` on the authorized PDF file response.

## 6. Server and browser rendered different dates, breaking hydration in production

- **Prompt / task:** Deploy Tracked-Docs to Vercel with Neon Postgres and run the full browser flow against the live URL.
- **What the agent produced:** `formatDateTime()` used `new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(date)` with no explicit timezone. On the Vercel server this rendered UTC; in the browser (GMT+7 in this test) it rendered local time.
- **Why it looked right:** The flow, API calls, security headers, PDF rendering, page events, and analytics all worked. The issue is invisible when the dev server and browser share the same machine timezone, which is why the local Playwright run did not flag it.
- **How it was detected:** A browser smoke script run against `https://tracked-docs.vercel.app` collected `pageerror` events while walking signup → dashboard → document → analytics. The flow succeeded (analytics totals were `1, 1, 2`), but the collected errors were React `Minified React error #425`, `#418`, and `#423` (text content hydration mismatch / hydration failed).
- **Fix:** `lib/format.ts` now formats with `timeZone: "UTC"` and appends `UTC` so server and client output match. The local Playwright smoke test now collects `pageerror` on both the owner and viewer pages and asserts the lists are empty.
- **Regression evidence:** Local `pnpm test:e2e` passed after the change (1 test, 16.3s), and the production smoke against `https://tracked-docs.vercel.app` passed with the same flow, `1/1/2` analytics totals, zero page errors, and cleanup of the test document. The live deployment was rebuilt from commit `d0aecda`.

## Verification snapshot

Run in `/home/ohmycipuy/Projects/sendnow-proof` on 2026-12-28 with local Postgres 16 in Docker (`tracked_docs_test`):

- `pnpm test` → 7 files, 37 tests passed (`tests/security.test.ts` is 7 of those tests).
- `pnpm lint` → no ESLint warnings or errors.
- `pnpm typecheck` → exit 0.
- `pnpm build` → exit 0, Next.js 14.2.35 production build compiled all pages and API routes.
- `pnpm test:e2e` (Playwright 1.66.1, Chromium) → 1 passed. On this NixOS machine the browser came from Nix; `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` was used as documented in the README.
- Live browser smoke against `https://tracked-docs.vercel.app` → passed with zero page errors: signup → PDF upload → passcode-protected link → wrong/correct passcode → two-page PDF render → page events → analytics (1 view, 1 unique visitor, 2 pages seen) → delete test document.
- GitHub Actions CI → green on pushed commits `0c45df9` and `d0aecda` (pnpm install, migrate, lint, typecheck, test, build against a `postgres:16` service).
- Production viewer gate headers observed from the live app: `cache-control: private, no-store`, `referrer-policy: no-referrer`, `x-robots-tag: noindex`, `x-content-type-options: nosniff`.

## Not yet verified / known limits

- No logged-in teardown of the SendNow product has been performed yet; only public pages were reviewed for the application notes.
- Playwright is not part of GitHub Actions CI; the E2E flow is run locally and as a production smoke.
- Known limits in the proof scope: no login/passcode rate limiting, no email gate, single `view_access` cookie per browser, PDF max 3 MiB, client-reported analytics, no MCP server yet.
