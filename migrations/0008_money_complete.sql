-- LifeOS Money Page Complete Upgrade Migration (additive & backward-compatible)

-- 1. Salary configuration description & effective cycle scope
alter table finance_configs add column if not exists salary_description text not null default 'Salary';
alter table finance_configs add column if not exists effective_from_cycle text not null default '';

-- 2. Historical cycle snapshots (closed months never recalculate from today's config)
alter table finance_cycles add column if not exists other_allocated_minor bigint not null default 0;
alter table finance_cycles add column if not exists total_expenses_minor bigint not null default 0;
alter table finance_cycles add column if not exists closing_balance_minor bigint not null default 0;

-- 3. User-defined other recurring allocations (Rent, Insurance, Emergency fund, Education, Family, custom)
create table if not exists recurring_allocations (
  id serial primary key,
  user_id text not null,
  name text not null,
  category text not null default 'General',
  amount_minor bigint not null default 0,
  currency text not null default 'INR',
  cadence text not null default 'monthly', -- 'monthly' | 'weekly' | 'yearly'
  priority integer not null default 1,
  destination_account text not null default 'main', -- 'main' | 'savings' | 'investments'
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists recurring_allocations_user_idx on recurring_allocations (user_id, enabled, priority);

-- 4. Savings goal category
alter table savings_goals add column if not exists category text not null default 'Personal';

-- 5. Budget warning thresholds
alter table budgets add column if not exists warning_pct integer not null default 70;
alter table budgets add column if not exists critical_pct integer not null default 90;

-- 6. Bill lifecycle status, payment account & reminders
alter table bills add column if not exists status text not null default 'upcoming'; -- 'upcoming' | 'paid' | 'cancelled'
alter table bills add column if not exists payment_account text not null default 'main';
alter table bills add column if not exists last_paid_on date;
alter table bills add column if not exists reminder_days integer not null default 3;
alter table bills add column if not exists notes text not null default '';

-- 7. Transaction status
alter table transactions add column if not exists status text not null default 'completed';

-- 8. Financial audit trail (tracks create/edit/delete/auto-cycle/bill/goal operations)
create table if not exists finance_audit_logs (
  id serial primary key,
  user_id text not null,
  action text not null,
  entity_type text not null,
  entity_id text not null default '',
  detail text not null default '',
  amount_minor bigint,
  currency text not null default 'INR',
  created_at timestamptz not null default now()
);
create index if not exists finance_audit_logs_user_idx on finance_audit_logs (user_id, created_at desc);
