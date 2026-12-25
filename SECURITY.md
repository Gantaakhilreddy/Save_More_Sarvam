# LifeOS — Security Architecture

## Secret Management
- `SARVAM_API_KEY`, `DATABASE_URL`, `BETTER_AUTH_SECRET`, `SMTP_*`, OAuth secrets, and `CRON_SECRET` exist strictly server-side (`process.env`).
- Never prefix secrets with `VITE_`. `.env` is excluded via `.gitignore`.

## Authentication & Authorization
- All server functions use `authMiddleware` and derive `userId` strictly from the verified server session (`requireUserId`), never from client input.
- Every SQL query scopes records by `user_id = ${userId}` (or explicit household sharing predicate for `visibility = 'household'` on tasks, events, and reminders).
- Finances, private notes, documents, contacts, email drafts, and AI conversations remain private to their owner.
- Admin routes verify `profiles.is_admin` server-side and return aggregate counts only.

## AI Safety Controls (`ai-guard.server.ts` + `ai.server.ts`)
- Prompt-injection pattern guard blocks instruction-override and secret-exfiltration attempts before calling Sarvam AI.
- Untrusted data sanitization strips spoofed XML role delimiters.
- Per-user (`20/min`) and per-IP (`40/min`) sliding-window rate limits.
- Upstream circuit breaker opens for `30s` after `5` consecutive errors.
- Daily token budget caps enforced per plan (`25k` Free / `150k` Plus / `500k` Pro & Family).
- Consequential operations (record deletion) require explicit user confirmation.
- Every tool call records an entry in `ai_audit_logs`.

## External Feed Safety
- Calendar `.ics` URL fetching enforces `https:` / `webcal:` only and blocks loopback/private IP ranges (SSRF guard) with a 12-second timeout.
