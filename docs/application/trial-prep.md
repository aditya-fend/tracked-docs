# Paid work trial prep (2–4 hours)

The trial is a real roadmap-sized piece, not a puzzle. In 2–4 hours nobody expects a finished product. They will judge how you read code, scope, verify, communicate, and review AI output.

## Before the trial (checklist)

- Node 20/24, pnpm, Git, PostgreSQL client (`psql`) available; know how to run a local Postgres via Docker if needed.
- Next.js 14 **Pages Router** basics ready: `pages/` routes, `pages/api/` handlers, `getServerSideProps`, `getStaticProps`, `req.query`, `res.status().json()`.
- Postgres basics: transactions, `ON CONFLICT`, `UNIQUE` constraints, foreign keys, parameterized queries with `pg`.
- Security checklist fresh: session cookies (`HttpOnly`, `SameSite`), hashing tokens, owner scoping on every `WHERE`, uniform 404 for other owners, never return raw tokens in lists, security headers, body size limits.
- Testing basics: Vitest/Jest API handler calls, a real test DB, one Playwright smoke flow, how to write a failing test first.
- Prepare a 60-second opening question in case the task is ambiguous: "Who is the user, what is the finish line, and what should I not change?"

## Timebox template

**First 15–20 minutes do not write code:**

1. Read the relevant files, schema, tests, and recent conventions.
2. Reproduce the bug or restate the missing behavior in one sentence.
3. Write the smallest acceptance checklist (3–5 observable items).
4. Tell the interviewer your plan and the one thing you may cut if time runs out.

**Implementation loop (repeat):**

- Write or adjust one failing test when practical.
- Make the smallest complete change.
- Run the narrow test, then typecheck/lint, then the broader check only if risk justifies it.
- Inspect the diff for debug code, accidental edits, and missing authorization.
- Commit in small checkpoints if the repo expects commits; keep the working tree clean.

**Last 15 minutes:**

- Run the full relevant checks and capture exact pass/fail output.
- Write a short handoff: what changed, how verified, what is not done or uncertain, next step.
- Leave the repo in a runnable state; no secrets or debug logs.

## AI output review checklist

When an agent drafts code, don't paste and run blindly. Check:

- **API exists?** Confirm method signatures against the installed package types/docs, not memory. Typecheck catches some of this.
- **Auth by default?** Every new API route and `getServerSideProps` checks the session and scopes DB queries by owner. A new field or endpoint must not leak other owners' resources.
- **Input shape?** Reject `null`, arrays, wrong types, and out-of-range values explicitly. Watch for `|| null` / `??` coercions that fail open on security fields like expiry or passcode.
- **SQL?** Parameterized placeholders only; constraints in the DB for invariants; transactions around multi-step state changes like revoke + delete sessions.
- **Errors and headers?** Map known errors to 4xx, don't leak internals, set no-store and security headers on sensitive responses.
- **Tests?** Does the test fail on the bug you fixed? Does it assert the status and side effect, not only that "it didn't crash"?
- **Scope?** Did the agent change files or upgrade deps nobody asked for?

Use a real example in the debrief if asked: in Tracked-Docs, a malformed passcode type was silently coerced to `null` and created an unprotected link; a test expecting `400` returned `201`, and I fixed the input normalization and kept the test.

## Likely exercise shapes and what good looks like

1. **Add a server-rendered page or filter in Pages Router:** fetch session in `getServerSideProps`, scope query by owner, render loading/empty/error states, validate query params, test redirect/notFound/200.
2. **New API route + Postgres change:** migration first, parameterized query, authorization test for another owner, input validation, status codes, `Cache-Control: no-store` where secrets are involved.
3. **Fix a tracked-link/access bug:** write a failing test at the lib or handler level, check expiry/revoke/passcode paths, verify cookies and headers, run the flow manually or with Playwright.
4. **Add an analytics query/filter:** aggregate in SQL, integer casts, empty-state behavior, owner isolation test, deterministic seed data.

## Things to say out loud during the trial

- "Here is what I understand the finish line to be."
- "I am going to verify this with a test before changing it."
- "I'm unsure about this API; I'll check the installed types."
- "This is a tradeoff I am making to finish within the timebox; here is what I would do next."
- "What I did not verify is..."

Ask for help early if blocked for more than 10 minutes; that is part of the job.
