# LifeOS — Save More Money

Your personal life and money operating system — powered exclusively by **Sarvam AI** with full **10-language Indian multilingual support**, **100% free access**, and **unlimited assistant usage for every user**.

LifeOS unifies your day, tasks, projects, calendar, memory, documents, automated salary & expense ledger, financial intelligence suite (EMI planner, Bill Checker, Impulse Guard, Credit Card Optimizer, Filing Safety Check), savings goals, bills, habits, travel plans, contacts, email drafts, voice agents, and personal analytics in one interconnected web app.

---

## Table of Contents

- [Core Modules](#core-modules)
- [Money Hub & Financial Intelligence Suite (12 Tabs)](#money-hub--financial-intelligence-suite-12-tabs)
- [AI Studio: Voice Agents](#ai-studio-voice-agents)
- [AI Bill Scanning & Natural-Language Auto-Amount Detection](#ai-bill-scanning--natural-language-auto-amount-detection)
- [10-Language Indian Multilingual Support](#10-language-indian-multilingual-support)
- [Exclusive Sarvam AI Ecosystem & Unlimited Usage](#exclusive-sarvam-ai-ecosystem--unlimited-usage)
- [Application Routes & API Endpoints](#application-routes--api-endpoints)
- [Detailed Working Process](#detailed-working-process)
- [Detailed Implementation Process](#detailed-implementation-process)
- [Project Structure](#project-structure)
- [Database Migrations (`0001`–`0012`)](#database-migrations-00010012)
- [Environment Configuration](#environment-configuration)
- [Local Setup & Commands Reference](#local-setup--commands-reference)
- [Images](#images)
- [Security & Privacy](#security--privacy)
- [Known Limitations](#known-limitations)
- [Documentation](#documentation)

---

## Core Modules

- **Landing & Auth (`/`, `/login`, `/onboarding`)**: Free-for-everyone landing page ("All features, completely free"), Better Auth sign-in/session management, and guided onboarding (name, timezone, currency, language, focus areas).
- **Home Dashboard (`/home`)**: Daily briefing with AI rewrite and spoken playback, live status strip (AI, linked calendars, email drafts), customizable widgets, today's schedule, due tasks, reminders, upcoming bills, goals, and recent documents.
- **AI Assistant (`/assistant`)**: Real-time SSE streaming personal assistant (`POST /api/assistant/stream`) with **unlimited usage** (no daily message limit, no daily token limit, no INR budget cap, and no per-user/IP rate limits), multi-step tool calling, receipt/PDF attachments, natural-language auto-expense recording with one-click **Undo**, voice input, and `bulbul:v4-flash` **Read aloud** playback across 10 Indian languages.
- **My Day (`/day`)**: Hourly timeline with drag-and-drop and tap-to-schedule tasks, free-slot detection, auto-planning, and synced Google/Outlook calendar events.
- **Calendar (`/calendar`)**: Month/Week/Day views, conflict detection, recurring events, `.ics` export, Google Calendar & Outlook `.ics` feed sync/import, and quick-add links.
  *(Note: `.ics` feed sync is one-way import; `.ics` export and quick-add links are clearly distinguished from two-way OAuth sync.)*
- **Tasks & Projects (`/tasks`, `/projects`)**: List, Board, and Calendar views, subtasks, priorities, due dates, category/status filters, sorting, green completion animations with smooth glide-to-bottom, and project grouping.
- **Memory & Documents (`/memory`, `/documents`)**: Searchable notes with folders, tags, pinning, archive/trash recovery, and summaries; private document vault with image/PDF previews, expiry tracking, tags, and Sarvam Vision/Document AI extraction.
- **Goals, Habits, Travel & Analytics (`/goals`, `/travel`, `/analytics`)**: Milestone roadmaps, daily habit streaks, trip planning with packing/itinerary/budget lists, and deterministic personal analytics.
- **Contacts & Email Drafts**: Contact Book for recipient/tone/signature resolution and Gmail/Outlook pre-filled draft generation via the AI Assistant with honest status tracking (`drafted` → `opened` → `user_confirmed_sent`).
- **Voice Agents (`/voice-agents`)**: Build, deploy, and test autonomous conversational voice agents across 10 Indian languages with live text/mic test console and optional outbound calling.
- **Settings (`/settings`)**: Profile, timezone, currency, theme (`system`/`light`/`dark`), 10-language switcher, calendar/email integration status, household create/join/leave, sample data seed/clear, support requests, JSON export, and account deletion (`DELETE` confirmation phrase).
- **Admin AI Usage Dashboard (`/admin`)**: Admin-only aggregated counts and zero-PII AI telemetry (requests, input/output tokens, audio seconds, TTS chars, doc pages, errors, estimated INR cost, active model routing config, per-model/feature breakdown), support request management, and plan limits view (`Assistant: Unlimited`).

---

## Money Hub & Financial Intelligence Suite (12 Tabs)

The **Money** module (`/money`) uses a dedicated tabbed interface (`src/components/life/money-tab-bar.tsx`) backed by pure deterministic TypeScript engines (`finance.ts`, `fundie-stats.ts`, `emi-planner.ts`, `fin-intel.ts`) and persisted server modules (`finance.server.ts`, `fin-intel.server.ts`, `bills.server.ts`). **AI never overrides financial calculations.**

1. **Overview** (`fundie-money-hub.tsx`, `fundie-stats.ts`):
   - Separate **Main Available**, **Savings Account**, and **Investments** balances from one deterministic ledger.
   - **Spendies Breakdown**: Categorizes real expenses into `Essentials`, `Lifestyle`, and `Impulse` buckets with today's spend and percentages.
   - **Goal Ring, Activity Streak & Level XP**: Tracks saved-vs-target ring stats, active habit/transaction streak days, and gamified level progression (`SAVING ROOKIE` → `WEALTH WIZARD`).
   - One-click **PDF** (`lifeos-money-YYYY-MM.pdf`), **Excel** (`lifeos-money-YYYY-MM.xlsx` with 5 sheets: Summary, Transactions, Budgets, Bills, Savings Goals), and RFC-safe **CSV** exports (`money-export.ts`).
2. **Add & Scan**:
   - Manual income/expense/transfer entry plus **Bill & Receipt Scanning** (JPG, PNG, WEBP, mobile camera `capture="environment"`, PDF).
3. **History**:
   - Month selector, searchable/filterable transaction ledger, edit/delete actions with `finance_audit_logs` trail, and exports.
4. **Monthly Salary**:
   - Automated recurring salary credit (`Salary` persisted in Recorded Income), automatic `Monthly Savings` and `Monthly Investment` allocations, custom recurring allocations, and idempotent **Month-End Savings Transfer** preserving committed bills.
   - Frozen historical monthly cycle snapshots (`finance_cycles`) that are never retroactively altered by future config changes.
5. **Savings Goals**:
   - Visual progress bars and goal contributions tracked without double-counting ledger balances.
6. **Budgets & Bills**:
   - Category monthly budgets with `ok` / `warning` / `critical` / `exceeded` thresholds, unusual expense detection, and recurring bills paid/unpaid lifecycle without double deduction.
7. **Can I Afford It?**:
   - Deterministic safe-to-spend math combined with AI necessity evaluation.
8. **Loan & EMI (`smart-emi-planner.tsx`, `emi-planner.ts`)**:
   - Supports **7 loan types**: Home Loan, Car Loan, Personal Loan, Education Loan, Business Loan, Credit Card EMI, and Custom Loan.
   - **5-Rule Borrowing Engine**:
     - `30% Core EMI Rule`
     - `40% Total EMI Rule`
     - `20-30-40 Home Loan Rule`
     - `20/4/10 Car Loan Rule`
     - `FOIR` (indicative lender range 40–50%, customizable target %)
   - Computes monthly EMI, total interest, recommended tenure, max affordable principal, and **6 Financial Health Badges** (`Money Tracker`, `20%+ Super Saver`, `3-Month Safety Shield`, `Wealth Builder`, `On-Time Bill Keeper`, `Goal Achiever`).
9. **Bill Checker — Bill & Fee Hunter (`intel-bill-hunter.tsx`, `fin-intel.ts`, `bill_audit_reports`)**:
   - Recalculates bills line-by-line and flags `hidden_fee`, `gst_error`, `duplicate_item`, `service_fee`, `discount_error`, `rounding_mismatch`, `total_mismatch`, and `convenience_fee` issues with severity (`high` / `medium` / `low`) and excess amount.
   - Automatically masks sensitive text (OTP/PIN/CVV, 12–19 digit card/account numbers, Indian phone numbers, and email local parts) via `maskSensitiveBillText()` before storing or displaying.
   - Generates a ready-to-send complaint/dispute draft and lets you record the verified or calculated bill directly as an expense.
10. **Buy or Wait? — Impulse Guard ("Soch Ke Batata Hoon") (`intel-impulse-guard.tsx`, `impulse_checks`)**:
    - Evaluates one-time or EMI purchases against 30%/40% repayment guidelines, computing impulse risk score, affordability score, verdict (`buy`/`wait`/etc.), and EMI/total repayment breakdown.
    - Includes a **Negotiation Simulator** (`simulateNegotiationTurnData`) to practice pausing or declining impulse purchases.
11. **Best Card — Bachat Saathi (`intel-bachat-saathi.tsx`, `user_credit_cards`, `card_usage_logs`)**:
    - Intentionally stores **only non-sensitive reward metadata** (card name, issuer, network, reward type, annual fee, default/category rates, monthly cap, min spend, FX fee) — **never** card numbers, CVV, PIN, or OTP.
    - Tracks monthly cashback/points usage per cycle and recommends the best card for any purchase amount, category, and domestic/international FX fee.
12. **Stock Check — Bhav (`intel-bhav.tsx`, `filing_analyses`)**:
    - Earnings & filing safety check with deterministic health score (`0–100`), overall risk rating, structured financial metrics, red flags, citations, summary, and plain-language explanation.

---

## AI Studio: Voice Agents

Build, deploy, and test autonomous conversational voice agents across all 10 Indian languages at `/voice-agents`:
- Configure agent name, persona/instructions, primary language, `bulbul:v4-flash` voice speaker, allowed LifeOS capabilities (`tasks`, `calendar`, `money`, `reminders`, `memory`, `email`), and optional external Samvaad App ID.
- Toggle **Draft / Deployed** status with persistent `voice_agents` and `voice_agent_logs` storage.
- Built-in **Live Test Console** supporting both text and microphone turns (`saaras:v4` STT → `sarvam-105b` tool calling → `bulbul:v4-flash` TTS).
- Outbound phone calling via `POST /api/ai/voice-agent` requires `SARVAM_VOICE_AGENTS_API_KEY` and explicit user authorization confirmation.

---

## AI Bill Scanning & Natural-Language Auto-Amount Detection

Both the **AI Assistant** and **Money → Add & Scan** share the same persistent backend pipeline (`bill_extractions`, `documents`, `transactions`):

- **Natural-Language Auto-Recording (`src/lib/lifeos/nlp-money.ts`)**:
  - Automatically detects and saves unambiguous expenses, income, refunds, savings transfers, and investment allocations directly from chat with idempotency keys (`nl:<conv>:<idx>:...`) and one-click **Undo**.
  - Supports `₹`, `Rs`, `INR`, `rupees`, symbol-less contextual amounts, shorthand (`2k`, `1.5k`, `1L`, `1.5 lakh`), multi-expense messages, relative dates (`yesterday`, `X days ago`, ISO), and payment methods (`UPI`, `GPay`, `Card`, `Cash`, `Net Banking`).
  - Safely skips hypotheticals, spending lookup questions, phone numbers, dates, percentages, and quantities.
- **Bill & Receipt Scanning (`src/lib/lifeos/bills.ts`, `bills.server.ts`)**:
  - Accepts image uploads (`JPG`, `PNG`, `WEBP`, `GIF`), mobile camera capture (`capture="environment"`), and PDFs (max 4 MB via assistant chat, max 10 MB via `/api/ai/document`).
  - Uses native vision (`glm5.3-flash`) for images with Document AI (`sarvam-vision-v1`) and parse+LLM fallbacks for PDFs/complex documents.
  - Strictly prioritizes **Grand Total / Final Payable Amount** over subtotal, GST/tax, discount, or previous balance.
  - Editable confirmation card with preview, merchant, total, category, date, subtotal/GST/invoice #, line items, duplicate detection, retry button, and separate **Add to Bills** vs **Confirm & Add Expense** actions.
- **Connected Totals**: Spending questions call deterministic currency-grouped DB aggregations (`lookup_money`, `calculate_cashflow`, `calculate_affordability`) and never include unconfirmed bill proposals.

---

## 10-Language Indian Multilingual Support

LifeOS supports **10 major Indian languages** across UI dictionaries, language selectors, Indic typography, financial NLP, bill scanning, AI replies, and voice synthesis (`src/lib/lifeos/i18n.ts`, `src/components/life/i18n-provider.tsx`):

| Language | Code | Native Script | BCP-47 |
|---|---|---|---|
| English *(default)* | `en` | English | `en-IN` |
| Hindi | `hi` | हिन्दी | `hi-IN` |
| Telugu | `te` | తెలుగు | `te-IN` |
| Tamil | `ta` | தமிழ் | `ta-IN` |
| Kannada | `kn` | ಕನ್ನಡ | `kn-IN` |
| Malayalam | `ml` | മലയാളം | `ml-IN` |
| Bengali | `bn` | বাংলা | `bn-IN` |
| Marathi | `mr` | मराठी | `mr-IN` |
| Gujarati | `gu` | ગુજરાતી | `gu-IN` |
| Punjabi | `pa` | ਪੰਜਾਬੀ | `pa-IN` |

- **Global Language Selectors**: Available in the header, onboarding, Settings, and AI Assistant (`Auto (match message)` + manual override). Changes apply instantly without reload and persist to `profiles.locale`.
- **Regional Numerals**: `normalizeIndicDigits()` converts all 8 Indic numeral scripts (`०-९`, `০-৯`, `੦-੯`, `૦-૯`, `௦-௯`, `౦-౯`, `೦-೯`, `൦-൯`, e.g. `₹౭౦౦` → `₹700`).
- **Code-Mixed Understanding**: Handles native scripts and romanized/mixed phrases (Hinglish, Tenglish, Tanglish, Kanglish, etc.).
- **Multilingual Voice**: **Read aloud** calls `bulbul:v4-flash` via `POST /api/ai/speak` with language-matched voices (and browser `SpeechSynthesis` fallback).
- **Indic Typography**: Loads `Noto Sans` font families for Devanagari, Telugu, Tamil, Kannada, Malayalam, Bengali, Gujarati, and Gurmukhi.

---

## Exclusive Sarvam AI Ecosystem & Unlimited Usage

All AI calls pass through a centralized server-side gateway (`src/lib/lifeos/sarvam.server.ts`, `src/lib/lifeos/ai-config.server.ts`). API keys never reach the browser, deprecated/expensive third-party models (`gpt-*`, `claude-*`, `gemini-*`, `o1-*`, `o3-*`, `grok-*`, `sarvam-m`, `bulbul:v1/v2`, etc.) are blocked by policy, and user-facing errors never expose model IDs or env var names.

### Unlimited Assistant Usage Policy
- **Zero usage limits for all users**: `consumeAi()` in `src/lib/lifeos/data.server.ts` enforces **no** daily message limit (`ai_daily`), **no** daily token limit (`ai_token_daily`), **no** daily INR budget cap, and **no** monthly INR budget cap. It records request counts and tokens in `ai_usage` and `ai_telemetry` strictly for admin analytics.
- **No rate-limit blocking**: `checkAiRateLimit()` in `src/lib/lifeos/ai-guard.server.ts` always returns `{ ok: true }` across assistant streaming and all `/api/ai/*` endpoints.
- **Reliability & safety remain active**: Upstream circuit breaker (opens after 5 consecutive failures for 30s), retry/backoff policies, TTL caching, attachment MIME/size validation, and prompt-injection detection remain enabled.

### Model Routing Matrix

| Capability | Default Model | API Route |
|---|---|---|
| Routine chat, briefings, voice replies, short summaries | `sarvam-105b-conversations` | `POST /api/assistant/stream` |
| Complex reasoning, multi-step analysis, advanced tools | `sarvam-105b` (`low` effort) | `POST /api/assistant/stream` |
| Classification, intent detection, fast image bill vision | `glm5.3-flash` | `POST /api/ai/document`, `POST /api/ai/vision` |
| Long-document reasoning (`≥ 10,000` chars) | `deepseekv4.1-flash-1017` | Internal gateway routing |
| Structured decisions (`noul`, `choice`, `score`) | `sarvam-prism` | `POST /api/ai/decide` |
| Speech-to-Text | `saaras:v4` | `POST /api/ai/transcribe` |
| Polished voice dictation | `saaras:v4` (configurable) | `POST /api/ai/dictate` |
| Text-to-Speech & spoken briefings | `bulbul:v4-flash` | `POST /api/ai/speak` |
| Translation (conversational / formal) | `mayura:v1` / `sarvam-translate:v1` | `POST /api/ai/translate` |
| Document parsing, classification, splitting, extraction | `sarvam-vision-v1` | `POST /api/ai/document` |
| Semantic search embeddings | `embeddinggemma-2` | `POST /api/ai/embeddings` |
| Voice Agents (build, deploy, phone & in-app turns) | Sarvam Voice Agents + STT/LLM/TTS | `POST /api/ai/voice-agent` |

---

## Application Routes & API Endpoints

### Page Routes (`src/routes/`)
| Route | Auth | Purpose |
|---|---|---|
| `/` | Public | Landing page (free-for-all overview) |
| `/login` | Public | Sign-in / account creation |
| `/onboarding` | Auth | Initial workspace & language setup |
| `/home` | Auth | Daily briefing & customizable dashboard |
| `/assistant` | Auth | Streaming multilingual AI Assistant |
| `/money` | Auth | 12-tab Money Hub & Financial Intelligence |
| `/day` | Auth | Hourly timeline & auto-planner |
| `/calendar` | Auth | Month/Week/Day calendar & `.ics` sync |
| `/tasks` | Auth | Tasks (List / Board / Calendar views) |
| `/projects` | Auth | Project grouping & progress |
| `/memory` | Auth | Notes, folders, tags & trash recovery |
| `/documents` | Auth | Private vault & Document AI extraction |
| `/goals` | Auth | Goals, milestones & habit streaks |
| `/travel` | Auth | Trips, itineraries, packing & budgets |
| `/analytics` | Auth | Deterministic personal analytics |
| `/voice-agents` | Auth | Voice Agent Studio & Live Test Console |
| `/settings` | Auth | Profile, language, integrations, household, export, account delete |
| `/admin` | Admin | Zero-PII AI usage dashboard, plan overview & support queue |

### HTTP API Routes (`src/routes/api/`)
| Endpoint | Method | Purpose |
|---|---|---|
| `/api/health` | `GET` | Health check (`{ status: "ok", service: "lifeos" }`) |
| `/api/auth/$` | `*` | Better Auth handler |
| `/api/assistant/stream` | `POST` | SSE streaming AI assistant (status, tokens, meta, done, error) |
| `/api/ai/decide` | `POST` | Sarvam Prism typed decisions (`noul`, `choice`, `score`) |
| `/api/ai/dictate` | `POST` | Polished speech dictation |
| `/api/ai/document` | `POST` | Document AI (`parse`, `extract`, `classify`, `split`, max 10 MB) |
| `/api/ai/embeddings` | `POST` | Semantic embeddings generation |
| `/api/ai/speak` | `POST` | Text-to-Speech synthesis (`bulbul:v4-flash`) |
| `/api/ai/transcribe` | `POST` | Speech-to-Text (`saaras:v4`) |
| `/api/ai/translate` | `POST` | Conversational / formal translation |
| `/api/ai/vision` | `POST` | Vision inspection endpoint |
| `/api/ai/voice-agent` | `POST` | Outbound voice agent call / interaction |

---

## Detailed Working Process

### 1. Boot, Database & Auth Flow
```mermaid
flowchart LR
  Req["Browser Request"] --> Router["TanStack Start Router"]
  Router --> Auth["Better Auth Session Check"]
  Auth --> EnvCheck{"DATABASE_URL set?"}
  EnvCheck -- Yes --> PG["PostgreSQL / Neon (pg)"]
  EnvCheck -- No --> PGLite["Embedded PGLite (auto-migrated)"]
  PG --> LoadWS["loadWorkspace(userId)"]
  PGLite --> LoadWS
  LoadWS --> Store["Zustand Store (useLife)"]
```
- When `DATABASE_URL` is configured, `scripts/migrate.mjs` applies pending SQL files from `migrations/` during `npm run build` (tracked in `_migrations`).
- When `DATABASE_URL` is unset locally, `src/lib/db.ts` initializes an embedded PGLite database and applies the same migrations automatically at startup.
- Every DB read/write is scoped strictly by the authenticated `userId` (`ensureProfile(userId)` + `where user_id = ...` + Postgres RLS on newer tables).

### 2. AI Assistant Streaming & Auto-Money Recording Flow
1. User sends text, voice transcript, or attachment (image/PDF/text) from `/assistant` to `POST /api/assistant/stream`.
2. Server validates auth, input size, and attachment MIME/encoding (`validateAttachment`).
3. Server checks `isPromptInjection(clean)` and refuses prompt-injection attempts (logged in `ai_audit_logs`).
4. If an image/PDF bill is attached, `analyzeUploadedBill()` saves it to the private `documents` vault and emits a `meta` SSE event containing `billProposal` for explicit user confirmation.
5. `consumeAi(userId)` increments `ai_usage.count` (no blocking limit or budget check for any user).
6. Authoritative reply language is resolved in order: explicit language request → selector override → detected message script/language → `profiles.locale`.
7. For plain text messages, `detectTransactionsFromText()` (`nlp-money.ts`) runs deterministically. Unambiguous transactions are saved directly with idempotency keys (`nl:<conv>:<idx>:...`) and returned with one-click **Undo** metadata.
8. `selectSarvamModel()` routes the turn to `sarvam-105b-conversations`, `sarvam-105b`, or `deepseekv4.1-flash-1017`.
9. Streaming SSE events flow back to the browser (`status` → `token` → `meta` → `done`). Tool calls (`lookup_money`, `calculate_cashflow`, `calculate_affordability`, task/calendar/memory/email actions) execute against real backend data.
10. Token usage and estimated INR cost are logged to `ai_usage`, `ai_audit_logs`, and zero-PII `ai_telemetry` (displayed in `/admin`).

### 3. Bill Scanning & Verification Flow
1. Upload image/PDF or capture from mobile camera (`capture="environment"`).
2. `bills.server.ts` routes images to `glm5.3-flash` vision and PDFs/complex bills to `sarvam-vision-v1` + parse fallback.
3. `normalizeIndicDigits()` converts regional digits to ASCII; parser prioritizes **Grand Total / Final Payable Amount**.
4. Result is stored as a `proposed` row in `bill_extractions` with duplicate detection against recorded transactions.
5. User reviews/edits the **Bill Proposal Card** and explicitly chooses **Add to Bills** or **Confirm & Add Expense**. Unconfirmed proposals are never counted in spending totals.

### 4. Automated Salary, Ledger & Financial Intelligence Flow
1. **Salary & Cycles (`finance.server.ts`)**: `finance_config` defines salary amount, salary day, destination account, auto-savings, auto-investments, and custom recurring allocations. Posting uses deterministic idempotency keys (`monthly_savings:<cycleId>`, `monthly_investment:<cycleId>`) so re-runs never double-post. Historical cycles stay frozen.
2. **Overview & Gamification (`fundie-stats.ts`, `emi-planner.ts`)**: Pure functions compute Spendies buckets (`Essentials`/`Lifestyle`/`Impulse`), goal ring progress, activity streak, XP level, Financial Health Score, and 6 badges from live DB records.
3. **Bill Checker (`fin-intel.ts`)**: Masks sensitive identifiers first (`maskSensitiveBillText`), recalculates line items/taxes/discounts/fees, flags discrepancies, and drafts a dispute message.
4. **Impulse Guard**: Runs EMI & 30%/40% repayment checks deterministically, computes risk/affordability scores, persists in `impulse_checks`, and optionally runs AI-assisted negotiation coaching turns.
5. **Bachat Saathi**: Evaluates user-entered non-sensitive card reward rules against `card_usage_logs` for the active cycle to recommend the highest net-reward card (accounting for monthly cap, min spend, and FX fees).
6. **Reports (`money-export.ts`)**: Dynamically imports `jspdf` + `jspdf-autotable` (PDF) or `xlsx` (5-sheet Excel workbook) in the browser to keep initial bundle load fast.

### 5. Voice Agent Turn Flow
1. User configures an agent in `/voice-agents` (persona, language, speaker voice, allowed tool capabilities, Draft/Deployed status).
2. Test console accepts text or microphone input.
3. Audio turns run: `saaras:v4` (STT) → `sarvam-105b` (tool calling against allowed capabilities) → `bulbul:v4-flash` (TTS audio response).
4. Every turn is persisted in `voice_agent_logs`. Optional outbound phone calls go through `POST /api/ai/voice-agent` only when `SARVAM_VOICE_AGENTS_API_KEY` is set and confirmed by the user.

---

## Detailed Implementation Process

LifeOS follows a strict layered pattern so every feature is type-safe, deterministic, testable, and safe to deploy:

1. **Database Migration (`migrations/00XX_<name>.sql`)**:
   - Define additive SQL tables/columns with `user_id` ownership, indexes, and `enable row level security` where appropriate.
   - Never rely on runtime filesystem writes or manual DB tweaks; both Postgres (`scripts/migrate.mjs`) and local PGLite (`src/lib/db.ts`) apply the same numbered SQL files in order.
2. **Pure Domain Engine (`src/lib/lifeos/<feature>.ts`)**:
   - Implement all calculations, parsing, validation, and scoring as pure TypeScript functions with zero DB, HTTP, or LLM calls (e.g., `finance.ts`, `emi-planner.ts`, `fin-intel.ts`, `fundie-stats.ts`, `bills.ts`, `nlp-money.ts`, `i18n.ts`).
   - Write standalone Node unit tests (`src/lib/lifeos/<feature>.test.ts`) using `node:test` and `node:assert/strict`.
3. **Server Persistence & AI Gateway (`src/lib/lifeos/<feature>.server.ts`)**:
   - Enforce `ensureProfile(userId)` and `user_id` scoping on every query.
   - Route all AI calls exclusively through `sarvam.server.ts` / `ai-config.server.ts` so model routing, fallbacks, retries, timeouts, circuit breaking, and zero-PII telemetry (`ai_telemetry`) apply automatically.
   - Emit structured duration logs without sensitive payloads via `observability.server.ts`.
4. **Transport Layer**:
   - **Typed Server Functions** (`src/lib/lifeos/api.ts`) via TanStack Start `createServerFn` with `.validator(...)` for authenticated CRUD and domain actions.
   - **HTTP API Routes** (`src/routes/api/...`) for SSE streaming (`/api/assistant/stream`), multipart uploads (`/api/ai/document`), audio/binary payloads (`/api/ai/speak`, `/api/ai/transcribe`), health (`/api/health`), and auth (`/api/auth/$`).
5. **UI Layer (`src/routes/_authenticated/` + `src/components/life/`)**:
   - Read shared workspace state from Zustand (`useLife`), trigger server mutations via `commit()` (toast feedback + refresh), and support all 10 languages via `useI18n()`.
   - Dynamically import heavy client-only libraries (e.g. `jspdf`, `xlsx`) so initial page loads stay fast.
6. **Build & Verification Pipeline**:
   - `npm run typecheck` validates TypeScript across routes, server functions, and pure engines.
   - `npm run build` runs `with-app-env.mjs vite build`, copies PGLite assets (`scripts/copy-pglite-assets.mjs`), and runs `npm run db:migrate`.
   - Smoke & invariant scripts in `scripts/` verify auth invariants, migration planning, brand assets, motion, and rendered desktop/mobile output.

---

## Project Structure

```text
.
├── migrations/                  # Ordered SQL migrations (0001_auth.sql → 0012_financial_intelligence.sql)
├── Images/                      # README screenshots (img.png, img_1.png, img_2.png)
├── scripts/                     # Build, env wrapper, DB migrator, preview & QA scripts + tests
├── src/
│   ├── components/
│   │   ├── life/                # UI primitives, shell, Money Hub, Financial Intelligence cards, i18n, voice
│   │   └── preview-host-bridge.tsx
│   ├── lib/
│   │   ├── auth/                # Better Auth client/server helpers & gates
│   │   ├── app-data/            # App data integration helpers & tests
│   │   ├── lifeos/              # Pure domain engines, .server.ts services, Sarvam gateway, store, API, tests
│   │   └── db.ts                # Postgres / PGLite dual-mode database layer
│   └── routes/
│       ├── _authenticated/      # All signed-in workspace pages (home, assistant, money, admin, etc.)
│       ├── api/                 # Health, auth, assistant SSE stream, and 9 /api/ai/* endpoints
│       ├── index.tsx            # Public landing page
│       ├── login.tsx            # Sign-in page
│       └── onboarding.tsx       # Onboarding flow
├── .env.example                 # Template for all supported environment variables
├── package.json                 # Scripts & dependencies (React 19, TanStack Start, Tailwind v4, etc.)
└── vite.config.ts               # Vite + TanStack Start + Nitro config
```

---

## Database Migrations (`0001`–`0012`)

| File | Purpose |
|---|---|
| `0001_auth.sql` | Better Auth tables (`user`, `session`, `account`, `verification`) |
| `0002_lifeos.sql` | Core workspace tables (`plans`, `households`, `profiles`, `tasks`, `events`, `reminders`, `memories`, `documents`, `transactions`, `budgets`, `bills`, `goals`, `habits`, `trips`, `automations`, `conversations`, `messages`, `ai_usage`, etc.) |
| `0003_integrations.sql` | Calendar `.ics` feed connections & sync runs |
| `0004_ai_upgrades.sql` | Contacts book, email drafts, AI audit logs & token columns |
| `0005_lifeos_complete.sql` | Extended productivity & analytics fields |
| `0006_ai_cost_embeddings.sql` | Estimated AI cost micros & `document_embeddings` table |
| `0007_salary_savings_investments.sql` | Automated salary config, accounts, cycles & recurring allocations |
| `0008_money_complete.sql` | Complete Money ledger, savings goals, budgets & `finance_audit_logs` |
| `0009_sarvam_ecosystem.sql` | Zero-PII `ai_telemetry` table for `/admin` dashboard |
| `0010_bill_understanding.sql` | `bill_extractions` & merchant category memory |
| `0011_agents_studio_cowork.sql` | `voice_agents`, `voice_agent_logs` & voice studio metadata |
| `0012_financial_intelligence.sql` | `bill_audit_reports`, `impulse_checks`, `user_credit_cards`, `card_usage_logs`, `filing_analyses` (all with RLS) |

---

## Environment Configuration

Copy `.env.example` to `.env` for local development (never commit `.env`):

| Variable | Required | Description |
|---|---|---|
| `SARVAM_API_KEY` | For AI | Exclusive Sarvam AI server-side API key |
| `SARVAM_VOICE_AGENTS_API_KEY` | Optional | Separate key for outbound Samvaad Voice Agent phone calls |
| `SARVAM_*_MODEL` | Optional | Model overrides (blocked/expensive models are rejected automatically) |
| `SARVAM_TTS_SPEAKER` | Optional | Default TTS speaker (e.g. `shubh`) |
| `AI_MAX_INPUT_TOKENS` / `AI_MAX_OUTPUT_TOKENS_*` | Optional | Request/response token sizing parameters |
| `AI_LONG_DOC_THRESHOLD_CHARS` | Optional | Threshold (default `10000`) to route to `deepseekv4.1-flash-1017` |
| `AI_RETRY_LIMIT` / `AI_RETRY_BACKOFF_MS` | Optional | Upstream retry & backoff settings |
| `AI_DAILY_BUDGET_INR` / `AI_MONTHLY_BUDGET_INR` | Unused for blocking | Retained in config for admin reference only; **not enforced** (unlimited usage) |
| `DATABASE_URL` | Optional locally | Postgres/Neon connection string (uses embedded PGLite if unset) |
| `BETTER_AUTH_SECRET` / `BETTER_AUTH_URL` | For auth | Auth signing secret & base URL (`http://localhost:8080`) |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Optional | Google OAuth sign-in / future two-way sync |
| `MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET` | Optional | Microsoft/Outlook OAuth |
| `X_CLIENT_ID` / `X_CLIENT_SECRET` | Optional | X OAuth sign-in |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | Optional | Direct SMTP email sending |
| `CRON_SECRET` | Optional | Secret for scheduled automation triggers |

---

## Local Setup & Commands Reference

### Quick Start

```bash
npm install
cp .env.example .env      # On Windows PowerShell: Copy-Item .env.example .env
# Edit .env and add SARVAM_API_KEY (DATABASE_URL is optional locally)
npm run dev
```

Open `http://localhost:8080`. Without `DATABASE_URL`, LifeOS uses an embedded PGLite database locally (data resets when the dev server restarts).

### Core Development & Build Commands

```bash
npm run dev               # Start Vite dev server on 0.0.0.0:8080 (via scripts/with-app-env.mjs)
npm run typecheck         # TypeScript type-check (tsc --noEmit)
npm run build             # Production build + copy PGLite assets + run DB migrations
npm run build:dev         # Development-mode build
npm run db:migrate        # Run pending SQL migrations against DATABASE_URL
npm run preview           # Preview production build
npm run preview:restart   # Restart local production preview server
npm run preview:stop      # Stop local production preview server
npm run lint              # Run ESLint across repository
npm run format            # Format codebase with Prettier
npm run check:auth        # Verify auth invariant rules (scripts/check-auth-invariant.mjs)
```

### Testing Commands

```bash
# Default npm test suite (script tests + core app/auth/logic tests)
npm test

# Fast LifeOS unit test script
npm run test:unit

# Run ALL 11 LifeOS domain unit test suites
node --experimental-strip-types --test \
  src/lib/lifeos/ai-config.test.ts \
  src/lib/lifeos/analytics-planning.test.ts \
  src/lib/lifeos/bills.test.ts \
  src/lib/lifeos/emi-planner.test.ts \
  src/lib/lifeos/fin-intel.test.ts \
  src/lib/lifeos/finance.test.ts \
  src/lib/lifeos/fundie-stats.test.ts \
  src/lib/lifeos/i18n.test.ts \
  src/lib/lifeos/logic.test.ts \
  src/lib/lifeos/nlp-money.test.ts \
  src/lib/lifeos/read-batches.test.ts

# Run ALL src/lib unit tests (including auth, app-data & preview-path-prefix)
node --experimental-strip-types --test \
  src/lib/preview-path-prefix.test.ts \
  src/lib/app-data/app-data.test.ts \
  src/lib/app-data/readiness-schedule.test.ts \
  src/lib/auth/gate-identity.test.ts \
  src/lib/auth/sign-in-gate.test.ts \
  src/lib/lifeos/ai-config.test.ts \
  src/lib/lifeos/analytics-planning.test.ts \
  src/lib/lifeos/bills.test.ts \
  src/lib/lifeos/emi-planner.test.ts \
  src/lib/lifeos/fin-intel.test.ts \
  src/lib/lifeos/finance.test.ts \
  src/lib/lifeos/fundie-stats.test.ts \
  src/lib/lifeos/i18n.test.ts \
  src/lib/lifeos/logic.test.ts \
  src/lib/lifeos/nlp-money.test.ts \
  src/lib/lifeos/read-batches.test.ts
```

> **Windows PowerShell tip**: Replace trailing `\` line continuations with a single-line command (or PowerShell backtick `` ` ``).

### Browser QA & Utility Scripts

```bash
node scripts/browser-smoke.mjs   # Desktop + mobile render & console error smoke check
node scripts/brand-check.mjs     # Verify share card / brand assets
node scripts/render-check.mjs    # Render check helper
node scripts/motion-check.mjs    # Motion/animation check helper
```

---

## Images

### Landing Page
![LifeOS Landing Page](Images/img_1.png)

### Home Dashboard
![LifeOS Home Dashboard with Daily Briefing and Language Selector](Images/img_2.png)

### Money & Automated Salary Distribution
![LifeOS Money Dashboard with Main Available, Savings, Investments, and Monthly Salary Distribution](Images/img.png)

---

## Security & Privacy

- **Personal-only AI policy**: The assistant answers strictly from the authenticated user's LifeOS records and refuses unrelated general-knowledge requests or prompt-injection attempts.
- **Deterministic finance**: Balances, budgets, cash flow, salary allocations, month-end transfers, affordability checks, EMI rules, bill audits, and card reward rankings are computed strictly by backend/pure TypeScript code — never by LLM arithmetic.
- **Sensitive data protection**:
  - `SARVAM_API_KEY` and all provider credentials stay exclusively on the server.
  - **Bill Checker** masks OTP/PIN/CVV, 12–19 digit card/account sequences, phone numbers, and email prefixes before display or storage.
  - **Best Card (Bachat Saathi)** intentionally never stores card numbers, CVV, PIN, or OTP.
  - Zero-PII telemetry (`ai_telemetry`) never stores user prompts or personal records.
- **Explicit confirmation for bills & destructive actions**: Uploaded bills are previewed before saving as bills or paid expenses; deleting a document never silently deletes a confirmed financial transaction; account deletion requires typing `DELETE`.
- **Per-user isolation**: Every server query filters by the authenticated `userId`, and migration `0012` enables PostgreSQL Row Level Security (RLS) on all financial intelligence tables.

---

## Known Limitations

- **Multilingual secondary panels**: Navigation, onboarding, settings, assistant, bill scanner, and all page headers/primary CTAs support all 10 languages; deeper secondary form labels inside large sub-panels (such as `money-panels.tsx` and sub-tabs) still contain some English strings and can be migrated onto the same dictionary keys incrementally.
- **Regional receipt ligatures**: Numeric extraction handles Indic numerals reliably (e.g., `₹౭౦౦` → `700`), though tightly rendered regional ligatures may occasionally misread item/merchant names — review the editable confirmation card before saving.
- **Calendar feeds**: Google/Outlook `.ics` links provide one-way import synchronization, not two-way OAuth write sync.

---

## Documentation

- [FEATURE_AUDIT.md](FEATURE_AUDIT.md)
- [PROJECT_STATUS.md](PROJECT_STATUS.md)
- [ARCHITECTURE.md](ARCHITECTURE.md)
- [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md)
- [API_DOCUMENTATION.md](API_DOCUMENTATION.md)
- [SARVAM_INTEGRATION.md](SARVAM_INTEGRATION.md)
- [SECURITY.md](SECURITY.md)
- [DEPLOYMENT.md](DEPLOYMENT.md)
- [TESTING.md](TESTING.md)
- [ANDROID_MIGRATION_GUIDE.md](ANDROID_MIGRATION_GUIDE.md)
- [CHANGELOG.md](CHANGELOG.md)
