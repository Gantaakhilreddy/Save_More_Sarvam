-- External calendar connections (Google Calendar / Outlook via ICS feed or OAuth)
-- and automated email drafts created by the assistant or automations.

create table if not exists calendar_connections (
  id serial primary key,
  user_id text not null,
  provider text not null, -- 'google' | 'outlook'
  label text not null default '',
  feed_url text not null default '',
  enabled boolean not null default true,
  last_synced_at timestamptz,
  last_error text not null default '',
  event_count integer not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, provider)
);
create index if not exists calendar_connections_user_idx on calendar_connections (user_id);

-- Track external UID so repeated ICS syncs update instead of duplicating events.
alter table events add column if not exists external_uid text not null default '';
create index if not exists events_user_ext_uid_idx on events (user_id, external_uid);

create table if not exists email_drafts (
  id serial primary key,
  user_id text not null,
  recipient_name text not null default '',
  recipient_email text not null default '',
  subject text not null default '',
  body text not null default '',
  tone text not null default 'professional',
  provider text not null default 'gmail', -- 'gmail' | 'outlook' | 'mailto'
  status text not null default 'draft', -- 'draft' | 'sent'
  source text not null default 'ai',
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists email_drafts_user_idx on email_drafts (user_id, created_at desc);
