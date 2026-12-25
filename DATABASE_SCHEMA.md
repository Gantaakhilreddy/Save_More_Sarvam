# LifeOS — Database Schema

Migrations live in `migrations/` and auto-apply in lexicographical order:
- `0001_auth.sql` — Better Auth tables (`user`, `session`, `account`, `verification`).
- `0002_lifeos.sql` — Core LifeOS tables (`plans`, `households`, `profiles`, `tasks`, `subtasks`, `events`, `reminders`, `memories`, `documents`, `transactions`, `budgets`, `bills`, `goals`, `milestones`, `habits`, `habit_logs`, `trips`, `trip_items`, `automations`, `automation_runs`, `conversations`, `messages`, `notifications`, `support_requests`, `audit_logs`, `ai_usage`).
- `0003_integrations.sql` — `calendar_connections`, `events.external_uid`, `email_drafts`.
- `0004_ai_upgrades.sql` — `contacts`, `plans.ai_token_daily`, token columns on `ai_usage`.
- `0005_lifeos_complete.sql` — `projects`, `task_history`, `calendar_sync_runs`, `document_activity`, `trip_expenses`, `ai_audit_logs`, `household_activity`, plus additive columns for extended Tasks, Events, Memories (archive/trash), Documents (OCR/version), Money (subcategory/merchant/payment_method), Goals/Habits, Travel metadata, Contacts, Email Drafts (`send_status`, `opened_at`), and Notification preferences.
- `0006_ai_cost_embeddings.sql` — Adds `estimated_cost_micros` on `ai_usage`, `model_id` and `estimated_cost_micros` on `ai_audit_logs`, and `document_embeddings` table (`user_id`, `source_type`, `source_id`, `chunk_index`, `chunk_text`, `embedding_json`, `model_id`) for `embeddinggemma-2` semantic retrieval.

All personal rows are indexed by `user_id` and scoped strictly in server queries via verified `context.userId`.
