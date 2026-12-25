-- LifeOS Master Upgrade Schema (additive & backward-compatible with all existing data)

-- 1. Projects (cross-module grouping for tasks, documents, events, and notes)
create table if not exists projects (
  id serial primary key,
  user_id text not null,
  name text not null,
  description text not null default '',
  status text not null default 'active', -- 'active' | 'paused' | 'done' | 'archived'
  priority text not null default 'med',
  deadline date,
  progress integer not null default 0,
  color text not null default '#245b87',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists projects_user_idx on projects (user_id, status);

-- 2. Task enhancements
alter table tasks add column if not exists start_at timestamptz;
alter table tasks add column if not exists estimated_minutes integer;
alter table tasks add column if not exists actual_minutes integer;
alter table tasks add column if not exists project_id integer references projects (id) on delete set null;
alter table tasks add column if not exists depends_on_task_id integer references tasks (id) on delete set null;
alter table tasks add column if not exists is_template boolean not null default false;

create table if not exists task_history (
  id serial primary key,
  task_id integer not null references tasks (id) on delete cascade,
  user_id text not null,
  action text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists task_history_user_idx on task_history (user_id, task_id);

-- 3. Calendar enhancements & sync history
alter table events add column if not exists category text not null default 'General';
alter table events add column if not exists color text not null default '';
alter table events add column if not exists project_id integer references projects (id) on delete set null;

create table if not exists calendar_sync_runs (
  id serial primary key,
  user_id text not null,
  provider text not null, -- 'google' | 'outlook'
  sync_mode text not null default 'ics_one_way', -- 'ics_one_way' | 'ics_import' | 'oauth_two_way'
  status text not null, -- 'ok' | 'error'
  imported_count integer not null default 0,
  updated_count integer not null default 0,
  detail text not null default '',
  ran_at timestamptz not null default now()
);
create index if not exists calendar_sync_runs_user_idx on calendar_sync_runs (user_id, ran_at desc);

-- 4. Memory enhancements (archive, trash/recovery, meeting flag, linking)
alter table memories add column if not exists archived boolean not null default false;
alter table memories add column if not exists deleted_at timestamptz;
alter table memories add column if not exists is_meeting boolean not null default false;
alter table memories add column if not exists project_id integer references projects (id) on delete set null;

-- 5. Document enhancements (versioning, OCR/extraction, activity log)
alter table documents add column if not exists version integer not null default 1;
alter table documents add column if not exists ocr_status text not null default 'none'; -- 'none' | 'pending' | 'done' | 'error'
alter table documents add column if not exists extracted_json text not null default '';
alter table documents add column if not exists project_id integer references projects (id) on delete set null;

create table if not exists document_activity (
  id serial primary key,
  document_id integer not null references documents (id) on delete cascade,
  user_id text not null,
  action text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists document_activity_user_idx on document_activity (user_id, document_id);

-- 6. Money enhancements
alter table transactions add column if not exists subcategory text not null default '';
alter table transactions add column if not exists payment_method text not null default '';
alter table transactions add column if not exists merchant text not null default '';
alter table transactions add column if not exists recurrence text not null default '';

-- 7. Goals & Habits enhancements
alter table goals add column if not exists category text not null default 'Personal';
alter table goals add column if not exists weekly_target text not null default '';
alter table goals add column if not exists monthly_target text not null default '';
alter table goals add column if not exists target_amount_minor integer;
alter table goals add column if not exists current_amount_minor integer;

alter table habits add column if not exists frequency text not null default 'daily';
alter table habits add column if not exists scheduled_time text not null default '';

-- 8. Travel enhancements & trip expenses
alter table trips add column if not exists companions text not null default '';
alter table trips add column if not exists transport text not null default '';
alter table trips add column if not exists accommodation text not null default '';
alter table trips add column if not exists booking_refs text not null default '';

create table if not exists trip_expenses (
  id serial primary key,
  trip_id integer not null references trips (id) on delete cascade,
  user_id text not null,
  title text not null,
  category text not null default 'General',
  amount_minor integer not null default 0,
  currency text not null default 'USD',
  spent_on date not null default current_date,
  created_at timestamptz not null default now()
);
create index if not exists trip_expenses_user_idx on trip_expenses (user_id, trip_id);

-- 9. Contacts enhancements
alter table contacts add column if not exists first_name text not null default '';
alter table contacts add column if not exists last_name text not null default '';
alter table contacts add column if not exists organization text not null default '';
alter table contacts add column if not exists phone text not null default '';
alter table contacts add column if not exists category text not null default 'General';
alter table contacts add column if not exists favorite boolean not null default false;

-- 10. Email draft honest status tracking (drafted | opened | user_confirmed_sent | verified_sent)
alter table email_drafts add column if not exists send_status text not null default 'drafted';
alter table email_drafts add column if not exists opened_at timestamptz;
alter table email_drafts add column if not exists template_name text not null default '';

-- Backfill send_status from legacy status column
update email_drafts set send_status = 'user_confirmed_sent' where status = 'sent' and send_status = 'drafted';

-- 11. Notification preferences & deduplication
alter table profiles add column if not exists notification_prefs text not null default '{"bills":true,"tasks":true,"calendar":true,"goals":true,"budgets":true,"proactive":true,"emailDrafts":true}';
alter table profiles add column if not exists ai_voice_lang text not null default 'en-IN';
alter table profiles add column if not exists ai_voice_speaker text not null default 'shubh';

alter table notifications add column if not exists priority text not null default 'normal'; -- 'low' | 'normal' | 'high'
alter table notifications add column if not exists category text not null default 'general';
alter table notifications add column if not exists dedupe_key text not null default '';
create index if not exists notifications_dedupe_idx on notifications (user_id, dedupe_key);

-- 12. AI Audit & Safety Log (tracks every tool call + risk tier + outcome)
create table if not exists ai_audit_logs (
  id serial primary key,
  user_id text not null,
  action text not null,
  risk_level text not null default 'read', -- 'read' | 'low' | 'consequential'
  outcome text not null default 'ok', -- 'ok' | 'denied' | 'error' | 'awaiting_confirmation'
  detail text not null default '',
  tokens integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists ai_audit_user_idx on ai_audit_logs (user_id, created_at desc);

-- 13. Household activity log
create table if not exists household_activity (
  id serial primary key,
  household_id text not null references households (id) on delete cascade,
  user_id text not null,
  action text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists household_activity_idx on household_activity (household_id, created_at desc);
