# LifeOS — Save More Money

Your personal life and money operating system — powered exclusively by **Sarvam AI** with full **10-language Indian multilingual support**.

LifeOS unifies your day, tasks, projects, calendar, memory, documents, automated salary & expense ledger, savings goals, bills, habits, travel plans, contacts, email drafts, automations, and personal analytics in one interconnected web app.


---

## Core Modules

- **Home Dashboard**: Daily briefing with AI rewrite and spoken playback, live status strip (AI, linked calendars, email drafts), customizable widgets, today's schedule, due tasks, reminders, upcoming bills, goals, and recent documents.
- **My Day**: Hourly timeline with drag-and-drop and tap-to-schedule tasks, free-slot detection, auto-planning, and synced Google/Outlook calendar events.
- **Calendar**: Month/Week/Day views, conflict detection, recurring events, `.ics` export, Google Calendar & Outlook `.ics` feed sync/import, and quick-add links.
  *(Note: `.ics` feed sync is one-way import; `.ics` export and quick-add links are clearly distinguished from two-way OAuth sync.)*
- **Tasks & Projects**: List, Board, and Calendar views, subtasks, priorities, due dates, category/status filters, sorting, green completion animations with smooth glide-to-bottom, and project grouping.
- **Memory & Documents**: Searchable notes with folders, tags, pinning, archive/trash recovery, and summaries; private document vault with image/PDF previews, expiry tracking, tags, and Sarvam Vision/Document AI extraction.
- **Money & Automated Financial Intelligence**:
  - Separate **Main Available**, **Savings Account**, and **Investments** balances driven by one deterministic backend ledger (`finance.ts` / `finance.server.ts`).
  - **Automated Monthly Salary Distribution**: Recurring salary credit (`Salary` persisted in Recorded Income), automatic `Monthly Savings` and `Monthly Investment` allocations, custom recurring allocations, and idempotent **Month-End Savings Transfer** preserving committed bills.
  - **Cycle History**: Historical monthly snapshots that are never recalculated from future settings.
  - **Purchase Affordability & Necessity Check**: Deterministic safe-to-spend math combined with AI necessity evaluation (AI never overrides financial calculations).
  - **Savings Goals & Budgets**: Visual progress bars, goal contributions without double-counting, category budget alerts, unusual expense detection, recurring bills with paid/unpaid lifecycle (no double deduction), month selector, transaction edit/delete audit logs, and RFC-safe CSV export.
- **Goals, Habits, Travel & Analytics**: Milestone roadmaps, daily habit streaks, trip planning with packing/itinerary/budget lists, and deterministic personal analytics.
- **Automations, Contacts & Email Drafts**: Contact Book for recipient/tone/signature resolution, scheduled checks, and Gmail/Outlook pre-filled draft generation with honest status tracking (`drafted` → `opened` → `user_confirmed_sent`).
- **Admin AI Usage Dashboard**: Developer/admin-only telemetry tracking model usage, tokens, latency, errors, and estimated cost (`/admin`).

---

<<<<<<< HEAD
## AI Studio: Voice Agents, Content Studio & Cowork

LifeOS now includes three dedicated **AI Studio** workspaces in the main navigation:

### 1. Voice Agents (`/voice-agents`)
Build, deploy, and test autonomous conversational voice agents across all 10 Indian languages:
- Configure agent name, persona/instructions, primary language, Bulbul v4 Flash voice speaker, allowed LifeOS capabilities (`tasks`, `calendar`, `money`, `reminders`, `memory`, `email`), and optional external Samvaad App ID.
- Toggle **Draft / Deployed** status with persistent `voice_agents` and `voice_agent_logs` storage.
- Built-in **Live Test Console** supporting both text and microphone turns (`Saaras v4` STT → `sarvam-105b` tool calling → `Bulbul v4 Flash` TTS).
- Outbound phone calling via `POST /api/ai/voice-agent` requires `SARVAM_VOICE_AGENTS_API_KEY` and explicit user authorization confirmation.

### 2. Content Studio (`/content-studio`)
Multilingual audio generation, scripting, dubbing, and voice persona studio:
- **Voiceover Audio**: Turn daily briefings, notes, document summaries, or scripts into playable & downloadable WAV audio via `bulbul:v4-flash` (`POST /api/ai/content-studio`) across all 10 Indian languages.
- **Script & Translate**: Draft spoken-friendly narration scripts with `sarvam-105b-conversations` or translate directly with `mayura:v1` / `sarvam-translate:v1`, then send straight to Voiceover Audio.
- **Video & Audio Dubbing**: Upload media (up to 20 MB) to submit multilingual dubbing jobs via `/dubbing/jobs` with persistent job history (`content_audio_jobs`). *(Requires an enabled dubbing endpoint on your Sarvam account; unavailable jobs are logged honestly as `error`.)*
- **Voice Personas & Cloning Profiles**: Save target language persona profiles in `studio_projects`. *(Built-in Bulbul v4 Flash personas work out of the box; custom acoustic voice cloning requires manual enrollment in Sarvam Content Studio.)*

### 3. Cowork (`/cowork`)
Autonomous multi-step AI workflow agents that plan and execute real LifeOS actions with approval gating:
- Describe any multi-step goal (e.g., *"Prepare for my monthly budget review and remind me to pay upcoming bills"*).
- Sarvam 105B decomposes the goal into concrete executable backend tool steps (`create_task`, `create_reminder`, `save_memory`, `create_event`, `draft_email`) saved in `ai_workflows` as `awaiting_approval`.
- Review, toggle individual steps, and click **Approve & Execute** — real tasks, reminders, events, notes, and email drafts are persisted directly to the database with per-step completion status and audit logging (`ai_audit_logs`).

---

## AI Bill Scanning & Natural-Language Auto-Amount Detection
=======
## AI Bill Scanning & Natural-Language Auto-Amount Detection.
>>>>>>> 6454dbdc892b6942699845701c6dc59c92e71fb6

Both the **AI Assistant** and the **Money → Scan Bill / Camera** modal share the same persistent backend pipeline (`bill_extractions`, `documents`, `transactions`):

- **Natural-Language Auto-Recording (`src/lib/lifeos/nlp-money.ts`)**:
  - Automatically detects and saves unambiguous expenses, income, refunds, savings transfers, and investment allocations directly from chat (with idempotency keys and one-click **Undo**).
  - Supports `₹`, `Rs`, `INR`, `rupees`, symbol-less contextual amounts, shorthand (`2k`, `1.5k`, `1L`, `1.5 lakh`), multi-expense messages, relative dates (`yesterday`, `X days ago`, ISO), and payment methods (`UPI`, `GPay`, `Card`, `Cash`, `Net Banking`).
  - Safely skips hypotheticals, spending lookup questions, phone numbers, dates, percentages, and quantities.
- **Bill & Receipt Scanning (`src/lib/lifeos/bills.ts`, `bills.server.ts`)**:
  - Accepts image uploads (`JPG`, `PNG`, `WEBP`), mobile camera capture (`capture="environment"`), and PDFs.
  - Uses fast native vision (`glm5.3-flash`) for images with Document AI (`sarvam-vision-v1`) and parse+LLM fallbacks for PDFs/complex documents.
  - Strictly prioritizes **Grand Total / Final Payable Amount** over subtotal, GST/tax, discount, or previous balance.
  - Editable confirmation screen with preview, merchant, final payable total, category, date, subtotal/GST/invoice #, extracted line items, duplicate detection (`proposed` vs already recorded), retry button, and separate **Add to Bills** vs **Confirm & Add Expense** actions.
- **Connected Totals**: Spending queries (e.g., *"How much did I spend on food today?"*) call deterministic currency-grouped database aggregations (`lookup_money`, `calculate_cashflow`, `calculate_affordability`) and never include unconfirmed bill proposals.

---

## 10-Language Indian Multilingual Support

LifeOS supports **10 major Indian languages** across UI dictionaries, language selectors, Indic typography, financial NLP, bill scanning, AI replies, and voice synthesis:

| Language | Code | Native Script |
|---|---|---|
| English *(default)* | `en` | English |
| Hindi | `hi` | हिन्दी |
| Telugu | `te` | తెలుగు |
| Tamil | `ta` | தமிழ் |
| Kannada | `kn` | ಕನ್ನಡ |
| Malayalam | `ml` | മലയാളം |
| Bengali | `bn` | বাংলা |
| Marathi | `mr` | मराठी |
| Gujarati | `gu` | ગુજરાતી |
| Punjabi | `pa` | ਪੰਜਾਬੀ |

- **Global Language Selectors**: Available in the **main header**, **onboarding**, **Settings/Profile**, and **AI Assistant** (with `Auto (match message)` + manual override). Changes apply instantly without page reload and persist to `profiles.locale`.
- **Regional Numerals**: `normalizeIndicDigits()` converts all 8 Indic numeral scripts (`०-९`, `০-৯`, `੦-੯`, `૦-૯`, `௦-௯`, `౦-౯`, `೦-೯`, `൦-൯`, e.g. `₹౭౦౦` → `₹700`).
- **Code-Mixed Understanding**: Handles native scripts and romanized/mixed phrases (Hinglish, Tenglish, Tanglish, Kanglish, etc.) and replies naturally in the detected/selected language.
- **Multilingual Bill Scanning & Voice**: Vision bill extraction parses regional receipts and normalizes Indic digits; **Read aloud** calls `bulbul:v4-flash` via `/api/ai/speak` with language-matched persona voices across all 10 languages (with browser `SpeechSynthesis` fallback).
- **Indic Typography**: Loads `Noto Sans` font families for Devanagari, Telugu, Tamil, Kannada, Malayalam, Bengali, Gujarati, and Gurmukhi.

---

## Exclusive Sarvam AI Ecosystem

All AI calls pass through a centralized server-side gateway (`src/lib/lifeos/sarvam.server.ts`, `ai-config.server.ts`). API credentials never reach the browser, and internal model IDs/provider errors are never exposed in user-facing UI.

| Capability | Model / Service | API Route |
|---|---|---|
| Everyday personal chat & summaries | `sarvam-105b-conversations` | `POST /api/assistant/stream` |
| Complex reasoning & multi-step planning | `sarvam-105b` | `POST /api/assistant/stream` |
| Lightweight classification & vision bill extraction | `glm5.3-flash` | `POST /api/ai/document`, `POST /api/ai/vision` |
| Long-document reasoning | `deepseekv4.1-flash-1017` | Internal gateway routing |
| Structured decisions & routing | `sarvam-prism` | `POST /api/ai/decide` |
| Speech-to-Text | `saaras:v4` | `POST /api/ai/transcribe` |
| Text-to-Speech & spoken briefings | `bulbul:v4-flash` | `POST /api/ai/speak`, `POST /api/ai/content-studio` |
| Polished voice dictation | Dictate | `POST /api/ai/dictate` |
| Translation (conversational / formal) | `mayura:v1` / `sarvam-translate:v1` | `POST /api/ai/translate` |
| Document parsing & extraction | `sarvam-vision-v1` | `POST /api/ai/document` |
| Semantic search embeddings | `embeddinggemma-2` | `POST /api/ai/embeddings` |
| Voice Agents (build, deploy & phone/in-app turns) | Sarvam Voice Agents + `saaras:v4` / `sarvam-105b` / `bulbul:v4-flash` | `POST /api/ai/voice-agent` (`/voice-agents`) |
| Content Studio (voiceovers, dubbing, scripts & voice personas) | `bulbul:v4-flash` + `/dubbing/jobs` + `sarvam-105b-conversations` + `mayura:v1` | `POST /api/ai/content-studio` (`/content-studio`) |
| Cowork (autonomous multi-step task & workflow agents) | `sarvam-105b-conversations` + approval-gated LifeOS tools | `planCoworkWorkflow` / `approveAndRunWorkflow` (`/cowork`) |

---

## Tech Stack & Architecture

- **Frontend**: React 19, TanStack Start / Router / Query, Tailwind CSS v4, Radix UI, Zustand, Recharts, Lucide Icons, Sonner.
- **Backend**: TanStack Start server functions (`src/lib/lifeos/api.ts`) and API routes (`src/routes/api/`).
- **Database**: PostgreSQL (Neon/Postgres via `DATABASE_URL`) or embedded PGLite locally when `DATABASE_URL` is unset.
- **Authentication**: Better Auth (`src/lib/auth/`) with per-user data isolation.
- **Migrations (`migrations/`)**:
  - `0001_auth.sql` — Auth schema
  - `0002_lifeos.sql` — Core LifeOS workspace tables
  - `0003_integrations.sql` — Calendar feeds & integrations
  - `0004_ai_upgrades.sql` — Contacts, email drafts, AI audit & token tracking
  - `0005_lifeos_complete.sql` — Extended modules & analytics
  - `0006_ai_cost_embeddings.sql` — AI cost telemetry & embeddings
  - `0007_salary_savings_investments.sql` — Automated salary, savings, investments & cycles
  - `0008_money_complete.sql` — Complete Money ledger, budgets, goals & audit logs
  - `0009_sarvam_ecosystem.sql` — Sarvam ecosystem tables
  - `0010_bill_understanding.sql` — Bill extractions & merchant category memory
  - `0011_agents_studio_cowork.sql` — Voice agents, call/turn logs, Content Studio projects & voice profiles

---
## Images
### Landing Page
![LifeOS Landing Page](Images/img_1.png)

### Home Dashboard
![LifeOS Home Dashboard with Daily Briefing and Language Selector](Images/img_2.png)

### Money & Automated Salary Distribution
![LifeOS Money Dashboard with Main Available, Savings, Investments, and Monthly Salary Distribution](Images/img.png)

---



## Local Setup

```bash
npm install
# Create .env and configure:
#   SARVAM_API_KEY=<your-sarvam-api-key>
#   SARVAM_VOICE_AGENTS_API_KEY=<optional-voice-agents-key>
#   DATABASE_URL=<optional-postgres-connection-string>
npm run dev
```

Open `http://localhost:8080`. Without `DATABASE_URL`, LifeOS uses an embedded PGLite database locally (data resets when the dev server restarts).

### Useful Scripts

```bash
npm run dev            # Start dev server on 0.0.0.0:8080
npm run typecheck      # Run TypeScript check (tsc --noEmit)
npm run build          # Production build + PGLite assets + migrations
npm run db:migrate     # Run SQL migrations
npm run lint           # Run ESLint
npm run format         # Format with Prettier
```

### Run All LifeOS Unit Tests

```bash
node --experimental-strip-types --test \
  src/lib/lifeos/logic.test.ts \
  src/lib/lifeos/read-batches.test.ts \
  src/lib/lifeos/finance.test.ts \
  src/lib/lifeos/analytics-planning.test.ts \
  src/lib/lifeos/ai-config.test.ts \
  src/lib/lifeos/bills.test.ts \
  src/lib/lifeos/nlp-money.test.ts \
  src/lib/lifeos/i18n.test.ts
```

---

## Security & Privacy

- **Personal-only AI policy**: The assistant answers strictly from the authenticated user's LifeOS records and refuses unrelated general-knowledge requests or prompt-injection attempts.
- **Deterministic finance**: Balances, budgets, cash flow, salary allocations, month-end transfers, and affordability checks are computed strictly by backend code, never by LLM arithmetic.
- **Backend-only secrets**: `SARVAM_API_KEY` and other credentials stay exclusively on the server with rate limiting, timeouts, retry policies, and daily/monthly token & budget caps.
- **Explicit confirmation for bills & destructive actions**: Uploaded bills are previewed before saving as bills or paid expenses; deleting a document never silently deletes a confirmed financial transaction.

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
