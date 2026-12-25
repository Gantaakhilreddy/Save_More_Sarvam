-- LifeOS AI Automatic Bill Understanding, Duplicate Detection & Merchant Category Memory

-- 1. Remembered user-approved merchant → category preferences
create table if not exists merchant_categories (
  id serial primary key,
  user_id text not null,
  merchant_key text not null,
  merchant_name text not null,
  category text not null,
  updated_at timestamptz not null default now(),
  unique (user_id, merchant_key)
);
create index if not exists merchant_categories_user_idx on merchant_categories (user_id);

-- 2. Structured bill & receipt extractions linked to documents, bills & transactions
-- Deleting a document sets document_id to NULL and NEVER deletes confirmed financial records.
create table if not exists bill_extractions (
  id serial primary key,
  user_id text not null,
  document_id integer references documents (id) on delete set null,
  provider text not null default '',
  bill_title text not null default '',
  invoice_number text not null default '',
  subtotal_minor bigint,
  tax_minor bigint,
  total_payable_minor bigint,
  currency text not null default 'INR',
  invoice_date date,
  due_date date,
  payment_date date,
  payment_status text not null default 'unknown', -- 'unpaid' | 'paid' | 'unknown'
  category text not null default 'Other',
  description text not null default '',
  recurrence_hint text not null default '', -- '' | 'weekly' | 'monthly' | 'yearly'
  line_items_json text not null default '[]',
  confidence text not null default 'medium', -- 'high' | 'medium' | 'low'
  status text not null default 'proposed', -- 'proposed' | 'saved_bill' | 'saved_expense' | 'dismissed'
  linked_bill_id integer references bills (id) on delete set null,
  linked_transaction_id integer references transactions (id) on delete set null,
  duplicate_warning text not null default '',
  recurring_suggestion text not null default '',
  raw_extracted_json text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists bill_extractions_user_idx on bill_extractions (user_id, created_at desc);
create index if not exists bill_extractions_dup_idx on bill_extractions (user_id, provider, invoice_number);
