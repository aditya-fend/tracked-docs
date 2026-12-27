# Aditya Tri Susanto

**Software Engineering Intern candidate · Full-Stack Developer**

Grobogan, Central Java, Indonesia (GMT+7) · Open to full-time remote internship
[adityafend@gmail.com](mailto:adityafend@gmail.com) · [+62 8953-5625-1133](tel:+62895356251133) · [aditya-fend.vercel.app](https://aditya-fend.vercel.app) · [github.com/aditya-fend](https://github.com/aditya-fend) · [linkedin.com/in/aditya-fend](https://www.linkedin.com/in/aditya-fend)

---

## Summary

Computer Science student and self-taught full-stack developer who builds and ships complete web products with **TypeScript, React, Next.js (Pages Router and App Router), Tailwind CSS, and PostgreSQL**. I like problems where access control, database state, and UI behavior meet: authentication, private document sharing, analytics, and verification of AI-generated code. I work remote-first, write decisions and runbooks in the repo, and verify changes with integration tests against real Postgres rather than mocks.

## Technical Skills

- **Languages & frameworks:** TypeScript (strict), JavaScript (ES6+), HTML5/CSS3, React 18/19, Next.js 14 (Pages Router, API routes, SSR with `getServerSideProps`), Next.js 15/16 (App Router, Server Components), Node.js
- **Styling & UI:** Tailwind CSS, accessible component libraries, design tokens, semantic HTML, keyboard navigation, visible focus, ARIA, responsive layouts down to 320px, Storybook, axe-core
- **Databases & backend:** PostgreSQL (`pg`, SQL migrations, constraints, foreign keys, aggregate queries, transactions), Prisma, MySQL, REST API design, Zod validation, FastAPI, Go (`chi`, `pgx`)
- **Security:** database-backed sessions, `HttpOnly`/`SameSite` cookies, scrypt password hashing, SHA-256 token hashing, passcode-gated resources, authorization scoping by owner, security headers, RBAC
- **Testing & delivery:** Vitest integration tests, Playwright E2E, pytest, axe-core, ESLint, TypeScript strict checks, GitHub Actions CI, Docker, Vercel, Git/GitHub
- **AI & tooling:** Gemini API, AI coding agents used with explicit verification (tests, typechecker, runtime checks), prompt-to-code review, reproducible bug documentation

## Projects

### Tracked-Docs — Secure Tracked PDF Links with Page Analytics

`Next.js 14 (Pages Router) · React 18 · TypeScript (strict) · Tailwind CSS · PostgreSQL 16 · pdfjs-dist · Vitest · Playwright · Vercel`

[Live app](https://tracked-docs.vercel.app) · [Source code](https://github.com/aditya-fend/tracked-docs) · [Build note](https://github.com/aditya-fend/tracked-docs/blob/main/docs/application/what-id-build.md) · [AI verification log](https://github.com/aditya-fend/tracked-docs/blob/main/docs/ai-verification.md)

A proof project built for this application: upload a PDF, create a tracked link with optional expiry and passcode, share it through a gated viewer, and see page-level engagement.

- Designed a 7-table Postgres schema (`users`, `sessions`, `documents`, `links`, `link_access`, `views`, `page_events`) with foreign keys, a 3 MiB PDF check, and `UNIQUE(view_id, page_number)` to prevent double-counting; applied it with a small idempotent SQL migration runner.
- Built email/password accounts with SHA-256-hashed session tokens, `HttpOnly`/`SameSite=Lax` cookies, salted scrypt password and passcode hashing, and owner-scoped queries across every document, link, and analytics endpoint.
- Stored PDFs in Postgres and served them only through `/api/viewer/[token]/file` after link-status and passcode-session checks; added `private, no-store`, `no-referrer`, `noindex`, and `nosniff` headers plus filename sanitization.
- Rendered PDFs page by page in `pdfjs-dist` and tracked page visibility with `IntersectionObserver` + `sendBeacon`; server upserts keep the greatest duration per `(view_id, page_number)`, and SQL aggregates power the analytics dashboard.
- Verified with **37 Vitest integration tests against real Postgres** across 7 files, including a security matrix for cross-owner access, token expiry/revocation, passcode gates, non-object JSON, and malformed input; added a **Playwright smoke test** covering the full owner → upload → protected link → viewer → page events → analytics flow.
- Deployed on Vercel with Neon Postgres and verified the full browser flow against production; documented six real defects and regression checks in `docs/ai-verification.md`, including a link-creation bug where malformed passcode/expiry types silently created a weaker link and a production hydration mismatch caught by the live smoke test.

### GriyaOps — Hotel Operations System

`Next.js 16 · React 19 · TypeScript · Tailwind CSS 4 · Motion · FastAPI · PostgreSQL 16 · MQTT · NixOS`

[Source code](https://github.com/aditya-fend/griya-ops) · [Demo video](https://youtu.be/PENWTeYXP_c)

- Built 8 Next.js pages with form validation and explicit loading, empty, and error states on every data view, plus a responsive mobile layout and Motion transitions.
- Shipped the backend: a 7-table PostgreSQL schema with database-level anti-double-booking, 14 RBAC rules enforced in FastAPI dependencies, and **104 passing pytest tests**; deployed declaratively on NixOS.

### Clinical Intake UI — Accessible Component Library

`Next.js 15 (App Router) · React 19 · TypeScript · Storybook 8 · Vitest · Playwright · axe-core`

[Live app](https://clinical-intake-ui.vercel.app) · [Storybook](https://clinical-intake-storybook.vercel.app) · [Source code](https://github.com/aditya-fend/clinical-intake-ui)

- Built 10+ reusable React components with explicit state contracts, design tokens, contrast-checked color pairs, and Storybook stories covering every state.
- Passed accessibility gates with zero serious or critical axe-core violations across 3 routes and 10 stories at desktop and mobile viewports; verified with 125 Vitest tests and Playwright + axe E2E.

### IntentShield — Policy Enforcement UI for Autonomous Agents

`Next.js 16 · TypeScript · Gemini API · viem/wagmi · Supabase · Foundry (Solidity)`

[Source code](https://github.com/aditya-fend/intent-shield)

- Built the Next.js dashboard and API routes, including a Gemini `compile-intent` endpoint that turns natural-language intent into a draft policy the user reviews, edits, and signs.
- Integrated layered verification (off-chain fast reject plus on-chain enforcement) and a Supabase execution audit trail, treating the frontend and AI as untrusted.

### Additional Projects

- **WorkSpace Pro** — multi-tenant Kanban task manager with NextAuth RBAC and Gemini-generated subtasks (Next.js, React, Prisma, MySQL). [Source code](https://github.com/aditya-fend/workspace-pro)
- **AI War Room** — Gemini multi-agent cash-flow dashboard that parses CSV/XLSX exports and renders Recharts views; published a public architecture case study. [Live demo](https://ai-war-room-aditya-fend.vercel.app/)

## Experience

### Independent Product Development — Full-Stack Developer

*Oct 2025 – Present · Remote*

- Own web products end to end: interface design, design tokens, reusable components, API integration, database schema, migrations, and automated checks.
- Work in small, reviewable Git changes with decisions documented in-repo (ADRs, design notes, trust boundaries) and CI gates on lint, tests, and build.
- Use AI coding agents as part of the build loop, with a verification gate: read the generated code, run it locally, write a failing test when behavior is wrong, and keep the regression test.

## Education

**Universitas An Nuur** — Bachelor of Computer Science (S1 Ilmu Komputer) · *Sep 2025 – Present*
