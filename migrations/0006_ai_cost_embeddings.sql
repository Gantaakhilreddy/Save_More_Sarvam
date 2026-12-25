-- LifeOS AI Cost Governance & Semantic Embeddings Migration

-- Track estimated API cost (micro-INR: 1,000,000 = ₹1.00) on daily usage ledger
alter table ai_usage add column if not exists estimated_cost_micros bigint not null default 0;

-- Track routed model ID and estimated cost in AI audit log (server-only visibility)
alter table ai_audit_logs add column if not exists model_id text not null default '';
alter table ai_audit_logs add column if not exists estimated_cost_micros bigint not null default 0;

-- Semantic embeddings store for document & memory retrieval (embeddinggemma-2)
create table if not exists document_embeddings (
  id serial primary key,
  user_id text not null,
  source_type text not null, -- 'document' | 'memory'
  source_id integer not null,
  chunk_index integer not null default 0,
  chunk_text text not null,
  embedding_json text not null,
  model_id text not null default 'embeddinggemma-2',
  updated_at timestamptz not null default now(),
  unique (user_id, source_type, source_id, chunk_index)
);
create index if not exists document_embeddings_user_idx on document_embeddings (user_id, source_type, source_id);
