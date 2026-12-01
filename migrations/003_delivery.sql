alter table emails add column if not exists attempts int not null default 1;
alter table emails add column if not exists retry_of uuid;
alter table emails add column if not exists html_body text;
create table if not exists system_state (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table system_state enable row level security;
