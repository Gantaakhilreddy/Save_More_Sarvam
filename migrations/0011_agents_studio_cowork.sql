-- LifeOS Voice Agents, Content Studio Projects & Enhanced Cowork Workflows

-- 1. Autonomous Conversational Voice Agents
create table if not exists voice_agents (
  id serial primary key,
  user_id text not null,
  name text not null,
  description text not null default '',
  language_code text not null default 'en-IN',
  speaker text not null default 'shubh_en_narration',
  system_prompt text not null default '',
  external_app_id text not null default '',
  capabilities_json text not null default '["tasks","calendar","money","reminders"]',
  deployed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists voice_agents_user_idx on voice_agents (user_id, created_at desc);

-- 2. Voice Agent Conversation & Call Logs
create table if not exists voice_agent_logs (
  id serial primary key,
  user_id text not null,
  agent_id integer references voice_agents(id) on delete set null,
  mode text not null default 'in_app', -- 'in_app' | 'outbound_call'
  language_code text not null default 'en-IN',
  transcript text not null default '',
  reply text not null default '',
  status text not null default 'ok', -- 'ok' | 'error'
  created_at timestamptz not null default now()
);
create index if not exists voice_agent_logs_user_idx on voice_agent_logs (user_id, created_at desc);

-- 3. Content Studio Projects & Voice Persona / Cloning Profiles
create table if not exists studio_projects (
  id serial primary key,
  user_id text not null,
  kind text not null default 'script', -- 'script' | 'voiceover' | 'dubbing' | 'voice_profile'
  title text not null,
  source_text text not null default '',
  output_text text not null default '',
  language_code text not null default 'en-IN',
  speaker text not null default 'shubh_en_narration',
  status text not null default 'draft', -- 'draft' | 'ready' | 'pending' | 'error'
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists studio_projects_user_idx on studio_projects (user_id, created_at desc);
