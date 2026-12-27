# Founder call prep (30 minutes)

Use this as a rehearsal sheet, not a script. Only claim details that actually happened in your projects. The call usually has four parts: rapid context, past work in depth, a real scenario, and customer judgment + your questions.

## 1. Rapid context (about 3 minutes)

**Prompt:** "Tell me the hardest thing you have shipped from scratch: what broke, and what did you own?"

**60–90 second structure:** situation → constraint → what I built → what broke → what I changed → result.

Talking points you can adapt from Tracked-Docs:

- I wanted to show I can build SendNow's core loop, not just another dashboard: private PDF upload, tracked links, passcode gate, page-level analytics.
- I limited it to Next.js 14 Pages Router, Postgres, a 3 MiB PDF cap, and no object storage; the scope was deliberately one vertical slice.
- Hardest part was not rendering the PDF; it was keeping access control consistent everywhere: tokens hashed at rest, separate `link_access` session after unlock, revoke/rotate deleting access rows, and every query scoped by owner.
- What broke: an AI-written security check failed open. Malformed `passcode` or `expiresAt` types were coerced to `null`, so `{ "passcode": 1234 }` created an unprotected link. A test written first returned `201`; I fixed the input normalization and kept the regression test.
- I also had to verify the PDF lifecycle: the typechecker caught a non-existent `PDFDocumentProxy.destroy()` before it shipped; Playwright caught a broken dev-server config.
- Result: 37 integration tests on real Postgres, a passing local Playwright smoke flow, and a live production smoke against Vercel; deploying also exposed a UTC/browser timezone hydration mismatch that I fixed and guarded with page-error assertions.

Alternative story: use GriyaOps if you want to cover backend depth (7-table schema, anti-double-booking constraint, RBAC dependencies, 104 pytest tests). Pick the one you can explain most deeply and keep it under 90 seconds.

## 2. Past work in depth (about 10 minutes)

**Prompt:** "Tell me about a project where the requirements changed mid-way. What did you cut, what shortcut did you take, and what came back to bite you?"

Answer honestly from a real project. A strong structure:

- Original requirement and why it changed.
- The smallest cut or shortcut you chose, and who/what it affected.
- What you verified, what you knowingly deferred, and what you'd do differently.
- If the shortcut later caused a bug, say how you found it and fixed it.

Tracked-Docs angles that are true and worth mentioning:

- I cut Sanity, MCP, email gate, watermark, and multi-file support from the proof. The tradeoff was a narrower product, but every remaining path got real tests.
- I checked the Vercel body limit before choosing the PDF cap (3 MiB under the 4.5 MB Functions limit) rather than letting uploads fail in production.
- A shortcut I kept: one `view_access` cookie name, so unlocking another protected link in the same browser replaces the previous link's access. It is not a security leak, but it is a UX limitation documented in ADR 0001.
- I did not ship rate limiting on login/unlock; I listed it as a known gap instead of pretending it was covered.

## 3. Real scenario (about 12 minutes)

**Prompt from the process notes:** "We want an AI summary with citations for 500 customer PDFs. How would you ship v1, and what breaks at scale?"

A calm, scoped answer:

**v1 (days, not weeks):**

- Pick one user-visible outcome: a summary per document, with citations to page numbers, rendered next to the document.
- Add a background job, not an inline request: upload triggers a job that extracts text (with OCR fallback when needed), chunks by page/section, stores chunks with document id + page number, calls the model, and saves the summary with citations.
- Enforce the existing ownership and access rules in the job and in the read endpoint. A summary must not become a side door around a revoked link or owner scope.
- Cache by document content hash so 500 PDFs do not mean 500 model calls on every page view.
- Log failures per document; show "summary unavailable" with retry instead of blocking the viewer.

**What breaks at scale / what to watch:**

- **Cost and rate limits:** batch jobs with concurrency limits, retries with backoff, token budgets; use cheap extraction first, model only on extracted text.
- **Bad PDFs:** scanned or password-protected PDFs, blank pages, huge tables. Detect unextractable text, mark the job failed with a reason, and don't invent citations.
- **Citation accuracy:** store chunk offsets with page numbers and validate that cited pages exist; evaluate a small fixed fixture set (including a PDF with a table and a scanned PDF) before rollout.
- **Security:** prompt injection inside PDFs can try to manipulate the summary; treat document text as untrusted data, keep summaries isolated, never let model output trigger actions. Revoked docs should delete or hide derived summaries.
- **Load:** 500 PDFs is a queue problem, not a request-time problem; measure time-to-first-summary, failure rate, and cost per document.

Tie back to what you actually did: `page_events` upserts and the 3 MiB constraint are examples of choosing a small, enforceable invariant before scaling.

## 4. Customers and your questions (about 5 minutes)

**Prompt:** "A customer says a feature feels wrong 24 hours after you shipped it. What do you do?"

- **First hours:** reply quickly, acknowledge the report, ask for the exact link/page/browser/repro if not already given, and try to reproduce in the same environment. Check logs and recent deploys.
- **Mitigate:** if data/access is at risk, disable or roll back the change first; otherwise ship the smallest safe fix. Don't argue about intent before understanding the failure.
- **Follow up:** write down what happened, the fix, the regression test, and the customer-facing explanation. If it was a gap in testing or review, say that plainly.
- **Close the loop:** tell the customer what changed and when it is live, then check whether their actual workflow is unblocked.

Questions to ask back (pick 3–4 that matter to you and listen for the answer):

1. "What does a successful first 90 days look like beyond shipping that first feature?"
2. "How do you decide whether a change is small and reversible enough to ship daily?"
3. "What parts of the stack would I touch first in the internship, and how does code review usually happen across time zones?"
4. "How is the MCP server tested today, and where do customer-reported bugs usually come from?"
5. "What is the expected weekly overlap and internship duration?" (Ask only if it was not already answered.)

## 30-minute rehearsal plan

- 5 min: record your 90-second answer on your phone; trim filler words.
- 10 min: say the security-bug story out loud without notes, including the exact `201` vs `400` detail and why it mattered.
- 8 min: practice the 500-PDF scenario with a timer; cover v1, three failure modes, and one metric.
- 5 min: practice the 24-hour customer answer and ask your questions in a natural order.
- 2 min: review the job posting's AI-verification line and be ready with one more example from your work.
