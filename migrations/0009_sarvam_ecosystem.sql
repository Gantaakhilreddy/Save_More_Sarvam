-- LifeOS Sarvam AI Ecosystem Telemetry, Collaborative Workflows & Content Audio Jobs

-- 1. Developer/admin-only AI usage & cost telemetry (zero sensitive prompt/user content stored)
create table if not exists ai_telemetry (
  id serial primary key,
  user_id text not null,
  feature text not null, -- 'chat' | 'prism_decision' | 'stt' | 'dictate' | 'tts' | 'translate' | 'doc_parse' | 'doc_extract' | 'doc_classify' | 'doc_split' | 'embedding' | 'voice_agent' | 'dubbing'
  model_id text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  audio_seconds numeric(10, 2) not null default 0,
  chars_generated integer not null default 0,
  doc_pages integer not null default 0,
  estimated_cost_micros bigint not null default 0,
  status text not null default 'ok', -- 'ok' | 'error'
  duration_ms integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists ai_telemetry_created_idx on ai_telemetry (created_at desc);
create index if not exists ai_telemetry_model_idx on ai_telemetry (model_id, feature);
create index if not exists ai_telemetry_user_idx on ai_telemetry (user_id, created_at desc);

-- 2. LifeOS-native collaborative multi-step workflows (replaces Cowork where no public API exists)
create table if not exists ai_workflows (
  id serial primary key,
  user_id text not null,
  title text not null,
  goal text not null default '',
  steps_json text not null default '[]',
  status text not null default 'awaiting_approval', -- 'draft' | 'awaiting_approval' | 'running' | 'completed' | 'cancelled'
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists ai_workflows_user_idx on ai_workflows (user_id, status);

-- 3. Content Studio generated audio / dubbing jobs
create table if not exists content_audio_jobs (
  id serial primary key,
  user_id text not null,
  kind text not null default 'briefing_audio', -- 'briefing_audio' | 'note_narration' | 'doc_summary_audio' | 'dubbing'
  title text not null,
  source_ref text not null default '',
  language_code text not null default 'en-IN',
  external_job_id text not null default '',
  status text not null default 'pending', -- 'pending' | 'completed' | 'error'
  created_at timestamptz not null default now()
);
create index if not exists content_audio_jobs_user_idx on content_audio_jobs (user_id, created_at desc);
