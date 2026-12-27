# ADR 0001: Hash link tokens and separate passcode access sessions

- Status: Accepted
- Date: 2026-12-27

## Context

Tracked-Docs links are bearer credentials: anyone with a link URL can open the document if it is not passcode-protected. The owner dashboard also stores links that may point at confidential PDFs. If the database leaks raw link tokens, every link becomes immediately usable. Passcodes are also shared secrets, but owners need to create a short numeric or text passcode that a recipient can type, so passcodes cannot be replaced with long random tokens.

A passcode-protected link needs a short-lived proof that a viewer has already entered the passcode, without storing the passcode in a browser cookie.

## Decision

- Link tokens are 32 random bytes encoded as base64url. Only the SHA-256 hex digest is stored in `links.token_hash`. The raw token is returned once on create or rotate and is never returned by list endpoints.
- Passcodes are optional, 4–32 characters, and stored with `scrypt` plus a random 16-byte salt. Verification uses `timingSafeEqual`.
- A successful passcode unlock creates a row in `link_access` with a hashed random token and a 12-hour expiry. The browser receives `view_access=<linkId>:<rawToken>` as an `HttpOnly`, `SameSite=Lax`, `Path=/` cookie, with `Secure` set in production.
- `hasLinkAccess` requires the cookie link id to match the requested link, the token hash to exist in `link_access`, and the access row to be unexpired.
- Revoking or rotating a link deletes all `link_access` rows for that link in the same transaction. Link file/event API checks still re-read the link state on every request.

## Consequences

- A lost raw link token cannot be recovered; the owner rotates the link to get a new one (and invalidates the old link).
- Listing links and viewing analytics never exposes usable tokens.
- A passcode entry is not replayed on every PDF request; it becomes a revocable, expiring access session tied to one link.
- There is one `view_access` cookie name, so unlocking a different protected link in the same browser replaces the previous access cookie. A recipient with multiple protected links must re-enter a passcode when switching links. This is acceptable for the proof scope; per-link cookie names or a single multi-link claim would remove it.
- There is no rate limiting on login or passcode attempts yet. This must be added before exposing real sensitive documents.
