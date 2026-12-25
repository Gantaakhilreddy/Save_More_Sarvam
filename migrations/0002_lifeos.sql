-- LifeOS personal records. Every row is scoped to user_id in server functions.
-- The database role owns these tables, so authorization is enforced in the
-- server layer (authMiddleware + user_id predicates), not by a bypassable policy.

create table if not exists plans (
  id text primary key,
  name text not null,
  price_label text not null,
  blurb text not null,
  ai_daily integer not null,
  memory_limit integer not null,
  automation_limit integer not null,
  doc_limit integer not null,
  task_limit integer not null
);

insert into plans (id, name, price_label, blurb, ai_daily, memory_limit, automation_limit, doc_limit, task_limit) values
  ('free', 'Free', '$0', 'A clear day, basic tasks, and a small daily conversation with the assistant.', 12, 30, 2, 5, 200),
  ('plus', 'Plus', '$12 / month', 'A larger memory, more automations, and room to plan the whole week.', 80, 400, 12, 40, 2000),
  ('pro', 'Pro', '$24 / month', 'Document intelligence, a deep memory, and advanced planning.', 200, 4000, 40, 250, 10000),
  ('family', 'Family', '$29 / month', 'Everything in Pro, plus a shared household calendar and reminders.', 200, 4000, 40, 250, 10000)
on conflict (id) do nothing;

create table if not exists households (
  id text primary key,
  name text not null,
  code text not null unique,
  owner_id text not null,
  created_at timestamptz not null default now()
);

create table if not exists profiles (
  user_id text primary key,
  preferred_name text not null default '',
  timezone text not null default 'UTC',
  currency text not null default 'USD',
  locale text not null default 'en',
  theme text not null default 'system',
  focus_areas text not null default '[]',
  onboarded boolean not null default false,
  plan_id text not null default 'free' references plans (id),
  is_admin boolean not null default false,
  household_id text references households (id) on delete set null,
  widgets text not null default '["briefing","schedule","tasks","reminders","bills","goals","documents"]',
  briefing_day text not null default '',
  briefing_text text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists profiles_household_idx on profiles (household_id);

create table if not exists tasks (
  id serial primary key,
  user_id text not null,
  title text not null,
  notes text not null default '',
  status text not null default 'todo',
  priority text not null default 'med',
  due_at timestamptz,
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  category text not null default '',
  recurrence text not null default '',
  visibility text not null default 'private',
  source text not null default 'user',
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists tasks_user_idx on tasks (user_id, status);

create table if not exists subtasks (
  id serial primary key,
  task_id integer not null references tasks (id) on delete cascade,
  user_id text not null,
  title text not null,
  done boolean not null default false,
  position integer not null default 0
);
create index if not exists subtasks_user_idx on subtasks (user_id, task_id);

create table if not exists events (
  id serial primary key,
  user_id text not null,
  title text not null,
  location text not null default '',
  notes text not null default '',
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  all_day boolean not null default false,
  recurrence text not null default '',
  reminder_minutes integer,
  visibility text not null default 'private',
  source text not null default 'user',
  created_at timestamptz not null default now()
);
create index if not exists events_user_idx on events (user_id, starts_at);

create table if not exists reminders (
  id serial primary key,
  user_id text not null,
  title text not null,
  remind_at timestamptz not null,
  done boolean not null default false,
  visibility text not null default 'private',
  source text not null default 'user',
  created_at timestamptz not null default now()
);
create index if not exists reminders_user_idx on reminders (user_id, remind_at);

create table if not exists memories (
  id serial primary key,
  user_id text not null,
  title text not null,
  body text not null default '',
  folder text not null default 'Inbox',
  tags text not null default '',
  pinned boolean not null default false,
  source text not null default 'user',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists memories_user_idx on memories (user_id);

create table if not exists documents (
  id serial primary key,
  user_id text not null,
  filename text not null,
  mime text not null default '',
  size_bytes integer not null default 0,
  text_content text not null default '',
  data_url text not null default '',
  tags text not null default '',
  category text not null default 'Personal',
  expires_on date,
  summary text not null default '',
  source text not null default 'user',
  created_at timestamptz not null default now()
);
create index if not exists documents_user_idx on documents (user_id);

create table if not exists transactions (
  id serial primary key,
  user_id text not null,
  kind text not null,
  amount_minor integer not null,
  currency text not null,
  category text not null default 'General',
  note text not null default '',
  occurred_on date not null,
  source text not null default 'user',
  created_at timestamptz not null default now()
);
create index if not exists transactions_user_idx on transactions (user_id, occurred_on);

create table if not exists budgets (
  id serial primary key,
  user_id text not null,
  category text not null,
  amount_minor integer not null,
  currency text not null,
  month text not null,
  unique (user_id, category, month, currency)
);

create table if not exists bills (
  id serial primary key,
  user_id text not null,
  name text not null,
  amount_minor integer not null,
  currency text not null,
  cadence text not null default 'monthly',
  next_due date not null,
  category text not null default 'Bills',
  active boolean not null default true,
  source text not null default 'user'
);
create index if not exists bills_user_idx on bills (user_id, next_due);

create table if not exists goals (
  id serial primary key,
  user_id text not null,
  title text not null,
  details text not null default '',
  deadline date,
  status text not null default 'active',
  progress integer not null default 0,
  source text not null default 'user',
  created_at timestamptz not null default now()
);
create index if not exists goals_user_idx on goals (user_id);

create table if not exists milestones (
  id serial primary key,
  goal_id integer not null references goals (id) on delete cascade,
  user_id text not null,
  title text not null,
  done boolean not null default false,
  due_on date
);

create table if not exists habits (
  id serial primary key,
  user_id text not null,
  title text not null,
  cadence text not null default 'daily',
  source text not null default 'user',
  created_at timestamptz not null default now()
);

create table if not exists habit_logs (
  id serial primary key,
  habit_id integer not null references habits (id) on delete cascade,
  user_id text not null,
  logged_on date not null,
  unique (habit_id, logged_on)
);

create table if not exists trips (
  id serial primary key,
  user_id text not null,
  title text not null,
  destination text not null default '',
  starts_on date,
  ends_on date,
  budget_minor integer not null default 0,
  currency text not null,
  notes text not null default '',
  status text not null default 'planning',
  source text not null default 'user',
  created_at timestamptz not null default now()
);

create table if not exists trip_items (
  id serial primary key,
  trip_id integer not null references trips (id) on delete cascade,
  user_id text not null,
  kind text not null,
  title text not null,
  detail text not null default '',
  done boolean not null default false
);

create table if not exists automations (
  id serial primary key,
  user_id text not null,
  name text not null,
  trigger_type text not null,
  config text not null default '{}',
  enabled boolean not null default true,
  last_run_at timestamptz,
  last_error text not null default '',
  source text not null default 'user',
  created_at timestamptz not null default now()
);

create table if not exists automation_runs (
  id serial primary key,
  automation_id integer references automations (id) on delete cascade,
  user_id text not null,
  status text not null,
  detail text not null default '',
  ran_at timestamptz not null default now()
);

create table if not exists conversations (
  id serial primary key,
  user_id text not null,
  title text not null default 'New conversation',
  created_at timestamptz not null default now()
);

create table if not exists messages (
  id serial primary key,
  conversation_id integer not null references conversations (id) on delete cascade,
  user_id text not null,
  role text not null,
  content text not null,
  meta text not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists messages_conv_idx on messages (conversation_id, id);

create table if not exists notifications (
  id serial primary key,
  user_id text not null,
  title text not null,
  body text not null default '',
  href text not null default '',
  read boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists notifications_user_idx on notifications (user_id, read);

create table if not exists support_requests (
  id serial primary key,
  user_id text not null,
  email text not null default '',
  subject text not null,
  body text not null,
  status text not null default 'open',
  created_at timestamptz not null default now()
);

create table if not exists audit_logs (
  id serial primary key,
  user_id text not null,
  action text not null,
  detail text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists audit_user_idx on audit_logs (user_id, created_at);

create table if not exists ai_usage (
  user_id text not null,
  day date not null,
  count integer not null default 0,
  primary key (user_id, day)
);
