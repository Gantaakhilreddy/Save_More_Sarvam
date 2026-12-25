# LifeOS — Architecture

## Stack
- **Frontend**: React 19, TanStack Router/Start, Tailwind CSS v4, Radix UI, Lucide Icons, Zustand, Sonner, Recharts (lazy-loaded).
- **Backend**: TanStack Start server functions (`createServerFn`) + API file routes under `src/routes/api/*`.
- **Auth**: Better Auth (`src/lib/auth/*`) with cookie sessions + bearer-token support for previews.
- **Database**: PostgreSQL via `pg` when `DATABASE_URL` is set, or embedded WASM **PGLite** fallback locally (`src/lib/db.ts`). Auto-applies `migrations/*.sql`.
- **AI Engine**: Exclusive **Sarvam AI** orchestration (`src/lib/lifeos/sarvam.server.ts` + `src/lib/lifeos/ai.server.ts`).

## Layer Separation
1. **UI Routes (`src/routes/`)**: Presentation, client state, optimistic animations (`DoneCheck`, FLIP reorder).
2. **Shared Components (`src/components/life/`)**: Reusable design system, `Shell`, `EmailDraftCard`, `MoneyChart`, `ConfirmAction`.
3. **API Facade (`src/lib/lifeos/api.ts`)**: Typed server functions guarded by `authMiddleware`.
4. **Pure Business Logic (`src/lib/lifeos/`)**:
   - `logic.ts` (cached `Intl` formatters, recurrence, timezone math, streaks)
   - `finance.ts` (deterministic cash flow, safe-to-spend, affordability, CSV export)
   - `analytics.ts` (performance metrics & proactive insights)
   - `planning.ts` (free slots & auto-schedule)
   - `integrations.ts` (RFC 5545 `.ics` parse/export, deep-links, SSRF guard)
5. **Data Layer (`src/lib/lifeos/data.server.ts`)**: User-scoped parameterized SQL queries with household visibility checks and audit logging.
6. **AI Layer (`sarvam.server.ts`, `ai.server.ts`, `ai-guard.server.ts`)**: Sarvam-exclusive V2 chat/streaming, native tool registry, Saaras STT, Bulbul TTS, Translate, Vision OCR, rate limiting, circuit breaker, prompt-injection defense, and daily token caps.
