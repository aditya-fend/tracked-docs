# What I built, and what I would build at SendNow

## Why I picked this problem

SendNow sits at the intersection I care about most: secure document sharing, access control, and analytics that answer "what happened after I hit send?". The intern posting says the team works in Next.js 14 (Pages Router), TypeScript, Tailwind, Postgres, and Vercel, and that AI output must be verified carefully because the product is built around access control. Instead of another portfolio CRUD app, I built a small vertical slice of that problem and kept the scope honest.

## Tracked-Docs: a working tracked-PDF proof

**Live:** https://tracked-docs.vercel.app · **Code:** https://github.com/aditya-fend/tracked-docs · **AI verification log:** https://github.com/aditya-fend/tracked-docs/blob/main/docs/ai-verification.md

Owners sign up with email/password, upload a PDF (≤3 MiB, stored in Postgres), and create tracked links with optional expiry and optional passcode. Link tokens are shown once; only SHA-256 hashes are stored. Passcodes are hashed with salted scrypt. Viewers open `/v/[token]`, pass a server-side passcode gate, and read the PDF rendered page by page by `pdfjs-dist`. The viewer sends cumulative page-visibility events with `sendBeacon`; the owner sees total views, unique visitors, pages seen, average time per page, and recent views.

What I deliberately included:

- Real Postgres schema and manual SQL migrations with foreign keys and database-level constraints.
- Suite of security tests: owner isolation (`404` for other owners' documents, links, analytics), uniform `404` for invalid/expired/revoked tokens, `403` for protected file/events without passcode access, and no-store/no-referrer/noindex/nosniff headers on PDF responses.
- 37 Vitest integration tests against real Postgres, a Playwright smoke test for the full owner → upload → passcode link → viewer → page events → analytics flow (run locally and against the deployed Vercel app), and GitHub Actions CI running lint, typecheck, tests, and build.
- A written AI verification log with six real issues caught during the build and deployment, including two security-relevant input bugs, a broken PDF.js API call, and a UTC/browser timezone hydration mismatch caught by the live production smoke.

What it does **not** have: Sanity, an email gate, watermarks, multiple file types, rate limiting, or an MCP server. Those are out of scope for a proof, and I would rather explain the boundary than hide it.

## What I observed in SendNow's public product

From the public homepage and careers pages (checked 2026-12-27, no logged-in trial yet):

- The product combines tracked document links, page-level analytics, access controls (email gate, password, NDA, watermark, screenshot blocker), and virtual data rooms ("Microsites").
- Secure sharing is sold as a complete flow: AES-256 at rest/in transit, GDPR, audit logs, notifications, and a Claude/ChatGPT connector included on every plan.
- File coverage is broad (PDF, Office, CSV, images, video), and the free trial is 24 hours with 2 documents and 1 Microsite.

Two judgments follow from that. First, SendNow's defensibility is in trust and completeness of the sharing workflow, not just in rendering a PDF. Second, because the team is small and ships daily, small regressions in the connector or access checks would hit customers directly.

## Three ideas I would validate before building

1. **An MCP connector smoke harness.** The posting itself mentions "a tool that makes the MCP server easier to test." A small harness could create a fixture document, exercise connector tools (create link, update access, read analytics), assert token/access state, and run in CI on every connector change. This is mostly TypeScript and API contract tests, and it catches the failure mode I would worry about most: tool schemas drifting between the app and Claude/ChatGPT.
2. **A follow-up view for page-level engagement.** SendNow already reports page-level analytics and return visits. I would prototype a compact "reader path" summary from page events: last page reached, total active reading time, and whether the reader returned, so a salesperson can see where attention dropped and who is worth following up with. I would validate it with a few real deal-team users before touching the dashboard.
3. **Passcode and link brute-force protection.** My proof app has no rate limiting on login, unlock, or link creation; I noted it as a known gap. For a product with confidential documents, I would add per-link and per-account attempt limits with clear audit events and a suggested revoke action, then test the limits against real Postgres. This is a small, reversible backend change with a security payoff.

## How I work with AI agents

I use agents to draft and explore, but I treat their output as untrusted until checks pass. In Tracked-Docs, a security review of the link-creation route found that malformed passcode and expiry types were silently coerced to `null`, so `{ "passcode": 1234 }` created an unprotected link and an invalid expiry created a never-expiring link. I wrote a failing test first (it returned `201`), fixed the coercion, and kept the regression test in `tests/security.test.ts`. The typechecker caught a non-existent PDF.js method, the Playwright run caught a broken dev-server command, and a live browser smoke after deploying to Vercel caught a hydration mismatch because the server rendered UTC while the browser rendered local time. Those stories are documented with commit hashes and tests in `docs/ai-verification.md`.

If I join SendNow, I would follow the same loop on real tickets: inspect the current behavior, write the smallest failing check, change one thing, verify locally, and report what I actually ran, including what did not go to plan.
