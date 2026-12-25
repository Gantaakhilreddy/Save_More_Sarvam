-- AI upgrades: Contact Book for automated emailing + daily token spend caps.

create table if not exists contacts (
  id serial primary key,
  user_id text not null,
  name text not null,
  email text not null default '',
  role text not null default '',
  relationship text not null default '',
  preferred_tone text not null default 'professional',
  signature text not null default '',
  notes text not null default '',
  source text not null default 'user',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists contacts_user_idx on contacts (user_id, name);

alter table plans add column if not exists ai_token_daily integer not null default 25000;
update plans set ai_token_daily = 25000 where id = 'free';
update plans set ai_token_daily = 150000 where id = 'plus';
update plans set ai_token_daily = 500000 where id = 'pro';
update plans set ai_token_daily = 500000 where id = 'family';

alter table ai_usage add column if not exists prompt_tokens integer not null default 0;
alter table ai_usage add column if not exists completion_tokens integer not null default 0;
alter table ai_usage add column if not exists total_tokens integer not null default 0;
