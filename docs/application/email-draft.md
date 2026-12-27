# Application email draft

- **To:** careers@sendnow.live
- **Subject:** `Application: Software Engineering Intern`
- **Attach:** tailored CV as PDF (export `docs/application/cv-tailored.md`)
- **Before sending:** open the live URL in a private window and confirm the signup → upload → tracked link flow works.

---

Hi SendNow team,

I am Aditya Tri Susanto, a Computer Science student and self-taught full-stack developer in Indonesia (GMT+7), applying for the Software Engineering Intern role.

To show how I work rather than only describe it, I built **Tracked-Docs**, a small proof of SendNow's core loop using the same stack shape as your team: **Next.js 14 Pages Router, React 18, TypeScript, Tailwind, PostgreSQL, and Vercel**. It supports owner accounts, private PDF upload, tracked links with expiry and passcode, a server-gated viewer with page-level PDF tracking, and an analytics dashboard.

- Live: https://tracked-docs.vercel.app
- Code: https://github.com/aditya-fend/tracked-docs
- One-page build note + feature ideas: https://github.com/aditya-fend/tracked-docs/blob/main/docs/application/what-id-build.md
- AI verification log: https://github.com/aditya-fend/tracked-docs/blob/main/docs/ai-verification.md

Verification is the part I would highlight. The project has 37 Vitest integration tests against real Postgres, including a security matrix for cross-owner access, expired/revoked tokens, passcode gates, and malformed input, plus a Playwright smoke test for the full owner → upload → viewer → page events → analytics flow, run both locally and against the deployed Vercel app. GitHub Actions runs lint, typecheck, tests against Postgres 16, and build. The verification log records six real problems caught during the build and deployment, including a link-creation bug where malformed passcode or expiry types silently produced a less protected link. I wrote the failing test first (it returned `201`), fixed the validation, and kept the regression test. A live browser smoke after deployment also caught a hydration mismatch between the server (UTC) and browser (local time); I fixed the date formatting and added page-error assertions to the smoke test.

I would be glad to walk through the link lifecycle from database to viewer, or complete a paid work trial on a real part of your roadmap. My CV is attached, and I am happy to answer any questions.

Thank you for your time,

Aditya Tri Susanto
adityafend@gmail.com · +62 8953-5625-1133
https://aditya-fend.vercel.app · https://github.com/aditya-fend
