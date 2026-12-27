# ADR 0002: Store PDFs in Postgres and track page visibility with beacons

- Status: Accepted
- Date: 2026-12-27

## Context

The proof project targets the same core loop as SendNow: upload a document, create a tracked link, gate access, view the PDF in the browser, and show page-level engagement to the owner. The project is deployed on Vercel with Next.js 14 Pages Router, and the scope does not include an object storage bucket or a background job system.

The viewer also needs page engagement data without turning a PDF page into a separate downloadable asset. Tracking must be simple enough to verify locally with real Postgres and a browser smoke test.

## Decision

- Store each PDF as `bytea` in Postgres `documents.pdf`, with `size_bytes` and a database constraint capping uploads at 3 MiB (`3145728` bytes). The 3 MiB limit leaves headroom under Vercel Functions' 4.5 MB request body limit. Uploads must start with `%PDF-`.
- Never expose a public blob URL. Serve files only from `GET /api/viewer/[token]/file` after the same active-link and passcode-access checks used by the viewer. Set `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`, and `X-Content-Type-Options: nosniff`.
- The viewer loads `pdfjs-dist`, renders each page to a canvas in a scroll container, and observes `[data-page]` elements with `IntersectionObserver` at a 0.5 threshold.
- When a page becomes visible, the client records a cumulative duration and sends an event with `navigator.sendBeacon` on page exit, visibility change, or unmount, with a `fetch` fallback. The server validates the link, passcode access, view id ownership, page range, and a 0–3,600,000 ms duration bound.
- `page_events` is unique on `(view_id, page_number)`. Upserts use `GREATEST(existing.duration_ms, excluded.duration_ms)` so retries and duplicate beacons do not double-count.
- Analytics are computed with SQL aggregates over `views` and `page_events`: total views, distinct visitor ids, distinct pages seen, per-page views and rounded average duration, and the 20 most recent views.

## Consequences

- One database transaction domain makes ownership checks, revokes, and cascade deletes straightforward. Deleting a document removes its links, access sessions, views, and page events through foreign keys.
- Database storage and backups grow with PDF bytes, and there is no CDN, range request, or streaming support. This is fine for the ≤3 MiB proof scope but not for large data rooms.
- Client events are self-reported: a viewer can spoof durations up to the clamp or send an arbitrary visitor id cookie. The data is useful product telemetry, not a tamper-proof audit log.
- A viewer that cannot run JavaScript after receiving SSR props still creates a `views` row, while page events remain absent. That is visible in analytics as views without page engagement.
