# Application email draft

- **To:** careers@sendnow.live
- **Subject:** `Application: Software Engineering Intern`
- **Attach:** tailored CV as PDF (export `docs/application/cv-tailored.md`, fill `<LIVE_URL>` and `<REPO_URL>` first)
- **Before sending:** replace every `<...>` placeholder and confirm the live URL opens in a private window.

---

Hi SendNow team,

I am Aditya Tri Susanto, a Computer Science student and self-taught full-stack developer in Indonesia (GMT+7), applying for the Software Engineering Intern role.

To show how I work rather than only describe it, I built **Tracked-Docs**, a small proof of SendNow's core loop using the same stack shape as your team: **Next.js 14 Pages Router, React 18, TypeScript, Tailwind, PostgreSQL, and Vercel**. It supports owner accounts, private PDF upload, tracked links with expiry and passcode, a server-gated viewer with page-level PDF tracking, and an analytics dashboard.

- Live: `<LIVE_URL>`
- Code: `<REPO_URL>`
- One-page build note + feature ideas: `<REPO_URL>/blob/main/docs/application/what-id-build.md`
- AI verification log: `<REPO_URL>/blob/main/docs/ai-verification.md`

Verification is the part I would highlight. The project has 37 Vitest integration tests against real Postgres, including a security matrix for cross-owner access, expired/revoked tokens, passcode gates, and malformed input, plus a Playwright smoke test for the full owner → upload → viewer → page events → analytics flow. The verification log records four real problems I caught in AI-generated code, including a link-creation bug where malformed passcode or expiry types silently produced a less protected link. I wrote the failing test first (it returned `201`), fixed the validation, and kept the regression test.

I would be glad to walk through the link lifecycle from database to viewer, or complete a paid work trial on a real part of your roadmap. My CV is attached, and I am happy to answer any questions.

Thank you for your time,

Aditya Tri Susanto
adityafend@gmail.com · +62 8953-5625-1133
https://aditya-fend.vercel.app · https://github.com/aditya-fend
