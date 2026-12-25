# LifeOS — Feature Audit

Audit date: 2026-12-25 (baseline prior to master upgrade).

Status definitions:
- **Fully functional**: End-to-end UI → API → DB → UI verified.
- **Partially functional**: Works for core path, missing advanced workflows or sub-features.
- **UI only**: Rendered interface with incomplete backend persistence.
- **Backend only**: Server logic exists without full UI wiring.
- **Broken**: Runtime or correctness bug present.
- **Missing**: Not yet implemented.
- **Requires credentials**: Built up to external credential boundary.
- **Requires external integration**: Needs third-party cloud service setup.

| Module / Feature | Existing Implementation | Baseline Status | Missing Components | Planned Changes | Dependencies | Test Coverage | Completion Target |
|---|---|---|---|---|---|---|---|
| **Home Dashboard** | `home.tsx`, `composeBriefing`, status strip, widget toggle | Partially functional | Financial health summary, proactive insights, weekly/monthly counts, quick actions | Add cross-module insights, financial health card, quick-capture links | `finance.ts`, `analytics.ts` | Live QA | Upgrade |
| **My Day** | `day.tsx`, drag-and-drop & tap-to-schedule, current-time indicator | Partially functional | Auto-schedule, free-time detection, break buffers, missed-task rescheduler, evening review | Integrate `planning.ts` free-slot & auto-schedule engine | `planning.ts` | Live QA | Upgrade |
| **Calendar** | `calendar.tsx`, Month/Week/Day, ICS feed sync/import/export, push links | Partially functional | Event colors/categories, calendar search, sync history log, explicit 1-way vs 2-way labeling | Add `calendar_sync_runs`, search, category/color, clearer sync labels | OAuth creds for 2-way live sync | Unit (`integrations.ts`) + QA | Upgrade |
| **Tasks** | `tasks.tsx`, List/Board/Calendar, FLIP glide-to-bottom, filters/sort, subtasks | Partially functional | Start date, estimated duration, project link, dependencies, templates, duplicate, bulk done, analytics | Extend schema + UI controls while keeping green animations | `projects` table | Live QA | Upgrade |
| **Projects** | None | Missing | Full module linking tasks, docs, events, notes, health & progress | Create `projects` schema, API, and `/projects` page | `0005_lifeos_complete.sql` | New tests | Build |
| **Memory** | `memory.tsx`, folders, tags, pinning, AI summary | Partially functional | Archive/trash/recovery, Markdown rendering, action-item extraction, meeting note flag | Add archive/trash/restore, Markdown toggle, extract actions | `0005_lifeos_complete.sql` | Live QA | Upgrade |
| **Documents** | `documents.tsx`, upload, text/image preview, expiry, AI summary | Partially functional | PDF preview, Sarvam Vision OCR, activity log, tags editor, structured extraction preview | Add PDF `<object>`/`<iframe>`, Sarvam Vision OCR trigger, activity table | `SARVAM_API_KEY` for OCR | Live QA | Upgrade |
| **Money** | `money.tsx`, income/expense ledger, lazy bar chart, budgets, bills, mark paid | Partially functional | Subcategories, payment method, merchant, refunds/transfers, filters, CSV export, financial intelligence | Add deterministic `finance.ts` + UI panel + CSV export + filters | None | New unit tests | Upgrade |
| **Goals & Habits** | `goals.tsx`, progress bars, AI roadmap, habits & streaks | Partially functional | Categories, weekly/monthly targets, goal-to-task conversion, habit consistency stats | Extend schema + goal-to-task action + consistency % | `0005_lifeos_complete.sql` | Live QA | Upgrade |
| **Travel** | `travel.tsx`, trips, packing/itinerary/doc checklists | Partially functional | Companions, transport, accommodation, booking refs, trip expenses | Add `trip_expenses` + metadata fields + summary | `0005_lifeos_complete.sql` | Live QA | Upgrade |
| **AI Engine (Sarvam Migration)** | `ai.server.ts` currently uses **Gemini** (`GEMINI_API_KEY`) | Partially functional (wrong provider) | Complete removal of Gemini; exclusive **Sarvam AI** (`sarvam-105b`, `saaras:v4`, `bulbul:v3`, Vision, Translate) | Replace Gemini completely with `sarvam.server.ts` + expanded tool registry + audit logs | `SARVAM_API_KEY` | Unit tests + mock tests | Migrate |
| **AI Voice & Multimodal** | Browser SpeechRecognition/Synthesis, image/PDF base64 for Gemini | Partially functional | Sarvam Saaras STT route, Sarvam Bulbul TTS route, Sarvam Translate route, Sarvam Vision OCR route | Implement server routes up to `SARVAM_API_KEY` boundary with clean fallback | `SARVAM_API_KEY` | Unit + API checks | Upgrade |
| **AI Safety & Audit** | `ai-guard.server.ts` (rate limit, circuit breaker, injection, token caps) | Partially functional | Persistent `ai_audit_logs`, explicit risk classification (`read`/`low`/`consequential`) | Add `ai_audit_logs` table + risk labels + monthly usage view | `0005_lifeos_complete.sql` | Unit tests | Upgrade |
| **Email Drafts** | `email-draft-card.tsx`, editable draft, Gmail/Outlook/mailto launch | Partially functional | Distinct `drafted` / `opened` / `user_confirmed_sent` statuses, email template library | Never mark sent on open; track `opened_at` & `sent_status`; add templates | SMTP/OAuth for verified send | Live QA | Upgrade |
| **Contact Book** | `automations.tsx` Contacts tab, auto-fill in emails | Partially functional | First/last name, org, phone, category, favorite, duplicate detection | Extend `contacts` table + full fields + duplicate check | `0005_lifeos_complete.sql` | Live QA | Upgrade |
| **Automations** | `automations.tsx`, 6 templates, run history, session-triggered run | Partially functional | 12 predefined automations, backend idempotency/dedupe keys, notification prefs | Expand templates + dedupe keys + `/api/cron/automations` backend endpoint | External cron scheduler in prod | Live QA | Upgrade |
| **Global Search (`Ctrl K`)** | `shell.tsx`, searches pages/tasks/events/memories | Partially functional | Search docs, transactions, goals, habits, contacts, trips, email drafts, projects | Expand `Ctrl K` index & keyboard navigation | None | Live QA | Upgrade |
| **Personal Analytics** | None | Missing | Unified performance view (tasks, habits, goals, savings, budget adherence) | Build `analytics.ts` + `/analytics` route | None | New unit tests | Build |
| **Household Sharing** | `settings.tsx` Family plan create/join/leave, shared tasks/events/reminders | Partially functional | Household dashboard summary, explicit member list, clear private-by-default boundary | Add member/activity summary & enforce privacy predicates | None | Auth tests | Upgrade |
| **Plans & Billing** | `billing.tsx`, 4 plans with limit switching | Requires credentials | Real payment processor checkout & webhooks | Enforce feature limits + clearly mark checkout unavailable until Stripe/Razorpay configured | Stripe/Razorpay creds | Live QA | Keep honest |
| **Admin Panel** | `admin.tsx`, counts, plan limits, support queue | Partially functional | Token consumption metrics, AI audit count, integration health summary | Extend `loadAdmin` safely (counts only, zero private content) | None | Live QA | Upgrade |
| **Settings & Privacy** | `settings.tsx`, profile, integrations, export JSON, delete account | Partially functional | Notification prefs, Sarvam AI status, security/AI audit log summary, CSV/full exports | Remove Gemini reference, add notification prefs & security activity | None | Live QA | Upgrade |
| **Documentation Suite** | `README.md`, `AGENTS.md` | Missing | Full engineering & migration docs | Create all 12 requested markdown docs | None | Review | Build |
| **External OAuth / SMTP / Hosted DB** | `.ics` sync, compose links, embedded PGLite | Requires credentials | `DATABASE_URL`, `GOOGLE_CLIENT_ID/SECRET`, `MICROSOFT_CLIENT_ID/SECRET`, `SMTP_*`, `SARVAM_API_KEY` | Document env setup in `.env.example` & `DEPLOYMENT.md` | External accounts | N/A | Documented |
