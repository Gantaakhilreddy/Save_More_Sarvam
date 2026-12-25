# Changelog

## 2026-12-25 — Complete Sarvam AI Ecosystem Gateway & Developer Telemetry
- Upgraded centralized gateway (`src/lib/lifeos/sarvam.server.ts`) with verified official endpoints, explicit timeouts, and zero-PII telemetry sink: Sarvam **Prism** (`/v2/systemone`), **Dictate** (`/v2/dictate`), **Document AI** (`parse`/`extract`/`classify`/`split`), **Voice Agents / Samvaad** (`/outbounds`, explicit confirmation + `SARVAM_VOICE_AGENTS_API_KEY`), and **Content Studio** (Bulbul v4 Flash narration + `/dubbing/jobs`).
- Added routes: `/api/ai/decide`, `/api/ai/dictate`, `/api/ai/document`, `/api/ai/voice-agent`, `/api/ai/content-studio`.
- Added migration `0009_sarvam_ecosystem.sql` (`ai_telemetry`, `ai_workflows`, `content_audio_jobs`).
- Added developer/admin-only **AI Usage & Cost Dashboard** inside `/admin` (strictly server-gated by `is_admin`).
- Added reusable `AudioPlayerControls` (Play/Pause/Resume/Stop), `DictateButton` (confirmation flow), and `ReceiptScanButton` (preview-only extraction) wired into Home, Money, and Documents.
- Documented Cowork's web-only workspace status honestly and implemented LifeOS-native `ai_workflows` storage instead of inventing endpoints.

## 2026-12-25 — Low-Cost Sarvam AI Routing, Cost Governance & UI Privacy Scrub
- Added centralized `src/lib/lifeos/ai-config.server.ts` with exact low-cost defaults: `sarvam-105b-conversations` (chat/briefings/financial explanations/voice replies), `sarvam-105b` low reasoning (complex multi-step), `glm5.3-flash` (classification/short summaries), `deepseekv4.1-flash-1017` (long docs only), `saaras:v4` (STT), `bulbul:v4-flash` (TTS), `sarvam-vision-v1` (Vision), `embeddinggemma-2` (semantic embeddings), `mayura:v1` (conversational/code-mixed translation), `sarvam-translate:v1` (formal translation).
- Added blocklist rejecting deprecated/expensive models (`sarvam-m`, `sarvam-30b`, `glm-5.3`, `deepseek-pro`, `kimi-pro`, non-Sarvam prefixes) and low-cost-only fallback chains.
- Added migration `0006_ai_cost_embeddings.sql` (`estimated_cost_micros` on `ai_usage`/`ai_audit_logs`, `model_id` on `ai_audit_logs`, `document_embeddings` table) and `POST /api/ai/embeddings` route.
- Added TTL caching for repeated briefing rewrites and translations, plus daily/monthly estimated budget guardrails.
- Scrubbed all internal model IDs, env variable names (`SARVAM_API_KEY`, `.env`), and raw provider errors from UI pages and client-facing API messages.
- Added `src/lib/lifeos/ai-config.test.ts` (20/20 total unit tests passing).

## 2026-12-25 — Master Upgrade & Sarvam AI Migration
- **Removed Gemini completely** from application code and migrated exclusively to **Sarvam AI** (`sarvam-105b` V2 chat/streaming/tools, `saaras:v4` STT, `bulbul:v3` TTS, Translate, Sarvam Vision Document AI).
- Added API endpoints: `/api/ai/transcribe`, `/api/ai/speak`, `/api/ai/translate`, `/api/ai/vision`, `/api/cron/automations`.
- Added migration `0005_lifeos_complete.sql` (`projects`, `task_history`, `calendar_sync_runs`, `document_activity`, `trip_expenses`, `ai_audit_logs`, `household_activity`, extended module fields).
- Added deterministic pure engines: `finance.ts`, `analytics.ts`, `planning.ts` + unit tests (`finance.test.ts`, `analytics-planning.test.ts`).
- Built new pages: `/projects` and `/analytics`.
- Upgraded `/money` (Financial Intelligence, affordability checker, unusual spend warnings, CSV export, search/type filters), `/day` (free-slot detection & auto-plan day), `/memory` (archive/trash/restore), `/documents` (PDF preview, Sarvam Vision OCR trigger, text export), `/automations` (honest email status `drafted` → `opened` → `user_confirmed_sent`), `/settings` (Sarvam AI status), and expanded Global Search (`Ctrl K`).
- Optimized navigation speed with `defaultPreload: "intent"`, idle background route prefetching, cached `Intl` formatters, O(N) Calendar event bucketing, and lazy `recharts` loading.
- Added full documentation suite (`FEATURE_AUDIT.md`, `PROJECT_STATUS.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `API_DOCUMENTATION.md`, `SARVAM_INTEGRATION.md`, `SECURITY.md`, `DEPLOYMENT.md`, `TESTING.md`, `ANDROID_MIGRATION_GUIDE.md`, `.env.example`).
