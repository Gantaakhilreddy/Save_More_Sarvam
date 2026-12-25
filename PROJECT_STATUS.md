# LifeOS — Project Status

Updated: 2026-12-25

## Completed & Verified
- **AI Provider Migration**: Replaced Gemini completely with **Sarvam AI** (`sarvam.server.ts`, `ai.server.ts`, `/api/ai/transcribe`, `/api/ai/speak`, `/api/ai/translate`, `/api/ai/vision`, `/api/assistant/stream`). Zero Gemini/OpenAI/Anthropic runtime code remains.
- **Deterministic Business Logic Engines**:
  - `finance.ts`: cash flow, savings rate, refunds, transfers, safe-to-spend, budget utilization, unusual expense detection, purchase affordability, CSV export.
  - `analytics.ts`: task completion rate, 7d habit consistency, goal progress, time allocation, explainable proactive insights.
  - `planning.ts`: calendar-aware free-slot detection and automatic day time-blocking.
- **New Modules**:
  - `/projects` — cross-module project tracking linked to tasks, documents, events, and notes.
  - `/analytics` — unified personal performance dashboard and proactive recommendations.
- **Upgraded Existing Modules**:
  - `/money`, `/day`, `/calendar`, `/tasks`, `/memory`, `/documents`, `/goals`, `/travel`, `/automations` (Email Drafts + Contact Book + Rules), `/settings`, `/assistant`, and Global Search (`Ctrl K`).
- **Honest Status Semantics**:
  - Email drafts distinguish `drafted` → `opened` → `user_confirmed_sent` (opening Gmail/Outlook never marks an email as sent).
  - Calendar sync clearly distinguishes one-way `.ics` feeds/import/export from live OAuth two-way sync.
  - Financial calculations explicitly state they are estimates based on user-entered records only.
- **Performance**: Route intent + idle prefetching, lazy `recharts` chart splitting, cached `Intl` formatters, O(N) calendar day bucketing.
- **Server-Side Cron Endpoint**: `POST /api/cron/automations` secured by `CRON_SECRET`.

## Awaiting External Credentials
- `SARVAM_API_KEY`: Required for live Sarvam chat, streaming, Saaras STT, Bulbul TTS, Translate, and Vision OCR.
- `DATABASE_URL`: Optional locally (defaults to in-memory PGLite); required for persistent hosted Postgres.
- `GOOGLE_CLIENT_ID/SECRET`, `MICROSOFT_CLIENT_ID/SECRET`, `X_CLIENT_ID/SECRET`: Required for live two-way OAuth sync and social SSO.
- `SMTP_HOST/PORT/USER/PASS`: Required for direct server-side email delivery and password reset emails.
- `CRON_SECRET`: Required to authorize external scheduled triggers of `POST /api/cron/automations`.
- Payment provider credentials (Stripe / Razorpay): Not connected; plan switching adjusts workspace limits locally without charging cards.
