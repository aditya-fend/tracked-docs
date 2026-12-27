# Tracked Docs

A focused proof project for the SendNow Software Engineering Intern application: upload a PDF, create a tracked link with optional expiry and passcode, share it through a gated public viewer, and see page-level engagement in an owner dashboard.

- Stack: **Next.js 14 (Pages Router)**, React 18, TypeScript (strict), Tailwind CSS, PostgreSQL (`pg` + SQL migrations), `pdfjs-dist`, Vercel
- Tests: Vitest integration tests against a real PostgreSQL database, Playwright smoke test against a running Next.js server
- Live URL: https://tracked-docs.vercel.app
- Repository: https://github.com/aditya-fend/tracked-docs

## Features

- Email/password owner accounts with database-backed sessions (hashed tokens, `HttpOnly` cookies)
- Private PDF upload (max **3 MiB**, must start with `%PDF-`) stored in PostgreSQL `bytea`
- Tracked links with optional expiry, optional passcode (scrypt-hashed), revoke, and rotate
- One-time raw link token display on create/rotate; only SHA-256 token hashes are stored
- Public viewer at `/v/[token]` with server-side passcode gate and security headers
- PDF.js canvas rendering with page visibility tracking (`IntersectionObserver` + `sendBeacon`)
- Per-link analytics: total views, unique visitors, pages seen, per-page views/average duration, recent 20 views
- Owner isolation: every owner query is scoped by `owner_id`; other owners' resources return `404`

## Architecture

```text
Browser ──> Next.js Pages Router (pages/, API routes)
               │
               ├── lib/auth.ts, lib/documents.ts, lib/links.ts
               ├── lib/access.ts, lib/events.ts, lib/analytics.ts
               └── PostgreSQL (users, sessions, documents, links,
                              link_access, views, page_events)
```

- Documents are served only through `/api/viewer/[token]/file`; there is no public blob URL.
- A passcode-protected link gets a separate `link_access` session row (12-hour lifetime). Rotating or revoking a link deletes its `link_access` rows.
- Page events are upserted per `(view_id, page_number)` using `GREATEST(existing, incoming)` so beacon retries do not double-count.

See [ADR 0001](docs/adr/0001-token-hashing-and-access-sessions.md) and [ADR 0002](docs/adr/0002-postgres-pdf-storage-and-page-tracking.md).

## Security Model

- Link tokens: 32 random bytes, base64url; stored as SHA-256 hex (`token_hash`), raw token returned only once.
- Passwords and passcodes: `node:crypto` `scrypt` with a 16-byte random salt, verified with `timingSafeEqual`.
- Cookies: `sid` (owner session), `view_access` (`${linkId}:${token}`), `vid` (visitor UUID). All `HttpOnly`, `SameSite=Lax`, `Path=/`; `Secure` in production.
- Viewer/file/event responses set `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`, `X-Content-Type-Options: nosniff`.
- Invalid, expired, and revoked tokens all return a generic `404` with no document metadata.
- A valid passcode-protected link returns `403` on `file`/`events` without a matching `link_access` cookie, and no PDF bytes are sent.

Verified failure modes are covered in `tests/security.test.ts` and summarized in [docs/ai-verification.md](docs/ai-verification.md).

## Local Setup

Requirements: Node 24+ (Node 20 LTS also works if needed), pnpm, Docker (or any local PostgreSQL).

```bash
# 1. Start PostgreSQL
docker run --name tracked-docs-pg \
  -e POSTGRES_PASSWORD=postgres \
  -e POSTGRES_DB=tracked_docs \
  -p 5432:5432 -d postgres:16

# 2. Install and configure
pnpm install
cp .env.example .env.local

# 3. Apply migrations
pnpm db:migrate

# 4. Start the app
pnpm dev
```

Open http://localhost:3000, create an account at `/signup`, upload a PDF, and create a tracked link.

The test suite expects a PostgreSQL database named `tracked_docs_test` (the global test setup creates the database/schema if the `postgres` maintenance database is reachable). With the Docker command above:

```bash
docker exec tracked-docs-pg createdb -U postgres tracked_docs_test
```

## Scripts

| Command | Purpose |
|---|---|
| `pnpm dev` | Copy PDF.js worker and start Next.js dev server |
| `pnpm build` | Copy PDF.js worker and build for production |
| `pnpm start` | Start production server |
| `pnpm lint` | ESLint (`next lint`) |
| `pnpm typecheck` | TypeScript strict check (`tsc --noEmit`) |
| `pnpm test` | Vitest integration tests (real Postgres) |
| `pnpm test:e2e` | Playwright smoke test |
| `pnpm db:migrate` | Apply SQL files in `db/migrations/` once each |

## Verification

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm test:e2e
```

State verified in this workspace (2026-12-28): `pnpm test` passed 37 tests across 7 files, `pnpm test:e2e` passed the full owner → upload → protected link → viewer → page analytics flow (1 test passed). The Playwright config supports `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` for environments where Chromium is provided outside Playwright's cache (for example NixOS).

GitHub Actions CI (`.github/workflows/ci.yml`) runs install, migrate, lint, typecheck, tests, and build against a `postgres:16` service. The latest pushes are green in CI (`d0aecda` and earlier). The Playwright smoke test is currently a local/production check and is not part of the CI workflow.

Production browser smoke (2026-12-28) against https://tracked-docs.vercel.app passed the same flow with zero page errors: signup → PDF upload → passcode-protected link → wrong/correct passcode → two-page PDF → page events → analytics (1 view, 1 unique visitor, 2 pages seen) → delete test document. Viewer gate headers were `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`, `X-Content-Type-Options: nosniff`.

## Limitations / Out of Scope

- PDF max 3 MiB; no streaming/range requests, no virus scanning, no DOCX/XLSX/images/video
- No email verification, password reset, team workspaces/data rooms, custom domains, or billing
- No email gate, download control, or watermark in the viewer
- No MCP server in core (planned as a post-application stretch)
- No login/passcode rate limiting yet; should be added before exposing real sensitive documents

## Deployment

- The app is deployed on Vercel at https://tracked-docs.vercel.app, connected to the GitHub repository `aditya-fend/tracked-docs`.
- Production and Preview use a Neon Postgres database; `DATABASE_URL` is stored as a Vercel secret. Apply future migrations with `pnpm db:migrate` against Neon before deploying code that depends on them.
- Pushes to `main` trigger a GitHub Actions verification run and a Vercel production deployment.
