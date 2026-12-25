-- LifeOS Automated Salary, Savings, Investments, Month-End Transfer & Savings Goals

-- 1. Extend transactions with ledger accounts, cycle IDs, references, and idempotency keys
alter table transactions add column if not exists account text not null default 'main';
alter table transactions add column if not exists counterparty_account text not null default '';
alter table transactions add column if not exists direction text not null default '';
alter table transactions add column if not exists cycle_id text not null default '';
alter table transactions add column if not exists reference text not null default '';
alter table transactions add column if not exists idempotency_key text;

create unique index if not exists transactions_user_idem_idx
  on transactions (user_id, idempotency_key)
  where idempotency_key is not null;

create index if not exists transactions_user_cycle_idx
  on transactions (user_id, cycle_id, kind);

-- 2. User-defined monthly salary, savings, investment & emergency reserve config
create table if not exists finance_configs (
  user_id text primary key,
  monthly_salary_minor bigint not null default 0,
  salary_day integer not null default 1,
  currency text not null default 'INR',
  destination_account text not null default 'main',
  auto_salary_enabled boolean not null default true,
  monthly_savings_minor bigint not null default 0,
  monthly_investment_minor bigint not null default 0,
  emergency_reserve_minor bigint not null default 0,
  auto_month_end_transfer boolean not null default true,
  goal_allocation_mode text not null default 'priority', -- 'priority' | 'percent' | 'equal'
  updated_at timestamptz not null default now()
);

-- 3. Persistent separated account balances (main / savings / investments)
create table if not exists finance_accounts (
  id serial primary key,
  user_id text not null,
  account text not null, -- 'main' | 'savings' | 'investments'
  currency text not null default 'INR',
  balance_minor bigint not null default 0,
  updated_at timestamptz not null default now(),
  unique (user_id, account, currency)
);
create index if not exists finance_accounts_user_idx on finance_accounts (user_id);

-- 4. Monthly processing cycle ledger (guarantees at-most-once execution per month)
create table if not exists finance_cycles (
  id serial primary key,
  user_id text not null,
  cycle_id text not null, -- 'YYYY-MM'
  currency text not null default 'INR',
  salary_credited_minor bigint not null default 0,
  salary_credited_at timestamptz,
  savings_allocated_minor bigint not null default 0,
  savings_allocated_at timestamptz,
  investment_allocated_minor bigint not null default 0,
  investment_allocated_at timestamptz,
  month_end_transferred_minor bigint not null default 0,
  month_end_transferred_at timestamptz,
  status text not null default 'open', -- 'open' | 'closed'
  detail text not null default '',
  unique (user_id, cycle_id)
);
create index if not exists finance_cycles_user_idx on finance_cycles (user_id, cycle_id desc);

-- 5. Dedicated Savings Goals with progress bars and allocation percentages
create table if not exists savings_goals (
  id serial primary key,
  user_id text not null,
  name text not null,
  description text not null default '',
  target_amount_minor bigint not null default 0,
  current_amount_minor bigint not null default 0,
  currency text not null default 'INR',
  target_date date,
  priority text not null default 'med', -- 'low' | 'med' | 'high'
  status text not null default 'active', -- 'active' | 'paused' | 'completed'
  allocation_pct integer not null default 0, -- 0..100
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists savings_goals_user_idx on savings_goals (user_id, status);

-- 6. Savings goal contribution history (prevents double-counting across goals)
create table if not exists savings_goal_contributions (
  id serial primary key,
  user_id text not null,
  goal_id integer not null references savings_goals (id) on delete cascade,
  amount_minor bigint not null,
  currency text not null default 'INR',
  source text not null default 'manual', -- 'manual' | 'monthly_savings' | 'month_end_savings'
  cycle_id text not null default '',
  note text not null default '',
  transaction_id integer references transactions (id) on delete set null,
  contributed_on date not null,
  idempotency_key text,
  created_at timestamptz not null default now()
);
create unique index if not exists savings_goal_contrib_idem_idx
  on savings_goal_contributions (user_id, idempotency_key)
  where idempotency_key is not null;
create index if not exists savings_goal_contrib_goal_idx
  on savings_goal_contributions (user_id, goal_id, contributed_on desc);
