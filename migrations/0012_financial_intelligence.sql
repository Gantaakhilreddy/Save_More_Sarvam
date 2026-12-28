-- 0012_financial_intelligence.sql
-- Adds persistence for Bill & Fee Hunter, Impulse Guard, Bachat Saathi (no card numbers/CVV/PINs),
-- and Bhav (Earnings & Filing Safety Check). All tables are strictly user-isolated with RLS.

create table if not exists bill_audit_reports (
  id bigserial primary key,
  user_id text not null references "user"(id) on delete cascade,
  merchant text not null default '',
  bill_date text not null default '',
  source_kind text not null default 'text',
  masked_preview text not null default '',
  original_total_minor integer not null default 0,
  calculated_total_minor integer not null default 0,
  excess_minor integer not null default 0,
  currency text not null default 'INR',
  status text not null default 'ok',
  issues_json jsonb not null default '[]'::jsonb,
  items_json jsonb not null default '[]'::jsonb,
  fees_json jsonb not null default '[]'::jsonb,
  complaint_text text not null default '',
  linked_txn_id bigint,
  created_at timestamptz not null default now()
);
create index if not exists bill_audit_reports_user_idx on bill_audit_reports(user_id, created_at desc);
alter table bill_audit_reports enable row level security;

create table if not exists impulse_checks (
  id bigserial primary key,
  user_id text not null references "user"(id) on delete cascade,
  item_name text not null,
  amount_minor integer not null,
  currency text not null default 'INR',
  category text not null default 'General',
  scenario text not null default 'general',
  tenure_months integer not null default 0,
  annual_rate real not null default 0,
  emi_minor integer not null default 0,
  total_interest_minor integer not null default 0,
  total_repayment_minor integer not null default 0,
  impulse_risk_score integer not null default 0,
  affordability_score integer not null default 0,
  verdict text not null default 'wait',
  summary text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists impulse_checks_user_idx on impulse_checks(user_id, created_at desc);
alter table impulse_checks enable row level security;

-- Intentionally stores ONLY non-sensitive reward metadata (NO card numbers, CVV, PIN, or OTP).
create table if not exists user_credit_cards (
  id bigserial primary key,
  user_id text not null references "user"(id) on delete cascade,
  card_name text not null,
  issuer text not null default '',
  network text not null default 'Visa',
  reward_type text not null default 'cashback',
  currency text not null default 'INR',
  annual_fee_minor integer not null default 0,
  default_reward_pct real not null default 1.0,
  category_rates_json jsonb not null default '{}'::jsonb,
  monthly_cap_minor integer not null default 0,
  min_spend_minor integer not null default 0,
  fx_fee_pct real not null default 0,
  verified_note text not null default 'User-entered; verify latest issuer terms.',
  created_at timestamptz not null default now()
);
create index if not exists user_credit_cards_user_idx on user_credit_cards(user_id, created_at desc);
alter table user_credit_cards enable row level security;

create table if not exists card_usage_logs (
  id bigserial primary key,
  user_id text not null references "user"(id) on delete cascade,
  card_id bigint not null references user_credit_cards(id) on delete cascade,
  cycle_id text not null,
  category text not null default 'General',
  spend_minor integer not null default 0,
  cashback_minor integer not null default 0,
  points_earned integer not null default 0,
  description text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists card_usage_logs_user_cycle_idx on card_usage_logs(user_id, cycle_id, card_id);
alter table card_usage_logs enable row level security;

create table if not exists filing_analyses (
  id bigserial primary key,
  user_id text not null references "user"(id) on delete cascade,
  company_name text not null,
  ticker text not null default '',
  exchange text not null default 'NSE',
  period text not null default '',
  source_doc_name text not null default '',
  health_score integer not null default 0,
  overall_risk text not null default 'moderate',
  metrics_json jsonb not null default '{}'::jsonb,
  red_flags_json jsonb not null default '[]'::jsonb,
  citations_json jsonb not null default '[]'::jsonb,
  summary text not null default '',
  plain_explanation text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists filing_analyses_user_idx on filing_analyses(user_id, created_at desc);
alter table filing_analyses enable row level security;
