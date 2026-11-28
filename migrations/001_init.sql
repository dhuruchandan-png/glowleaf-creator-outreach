create table if not exists campaigns (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  file_name text,
  status text not null check (status in ('ACTIVE','COMPLETE','REJECTED')),
  errors jsonb not null default '[]',
  warnings jsonb not null default '[]',
  deadline_at timestamptz,
  summary_text text,
  summary_sent_at timestamptz,
  completed_at timestamptz
);
create table if not exists creators (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  creator_id text not null, name text, email text not null, niche text,
  standard_fee int not null, max_fee int not null
);
create table if not exists invitations (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns(id) on delete cascade,
  row_order int not null,
  invite_id text not null,
  creator_ref uuid references creators(id) on delete cascade,
  campaign_name text, deliverables text, post_deadline text, manager_email text,
  status text not null check (status in ('AWAITING_REPLY','CONFIRMED','DECLINED','NO_RESPONSE','ESCALATED')),
  current_offer int, agreed_fee int,
  max_offer_used boolean not null default false,
  clarification_used boolean not null default false,
  reminder_used boolean not null default false,
  do_not_contact boolean not null default false,
  awaiting_since timestamptz, final_reason text, escalation_reason text,
  version int not null default 0,
  updated_at timestamptz not null default now(),
  unique (campaign_id, invite_id)
);
create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  invitation_id uuid references invitations(id) on delete cascade,
  campaign_id uuid,
  direction text not null default 'in',
  source text check (source in ('resend','simulated')),
  provider_id text unique,
  from_email text, subject text, body text,
  received_at timestamptz not null default now(),
  handled boolean not null default false,
  ignored_reason text
);
create table if not exists classifications (
  id uuid primary key default gen_random_uuid(),
  message_id uuid not null references messages(id) on delete cascade,
  source text check (source in ('llm','fallback')),
  raw jsonb, intent text, fee int, fee_quote text,
  extra_requests text[], opt_out boolean, guard_notes text[],
  created_at timestamptz not null default now()
);
create table if not exists emails (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid, invitation_id uuid,
  kind text, to_email text, delivered_to text, subject text, text_body text,
  mode text, status text, provider_id text, error text,
  created_at timestamptz not null default now()
);
create table if not exists events (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid, invitation_id uuid, type text,
  from_status text, to_status text, detail jsonb,
  created_at timestamptz not null default now()
);
create unique index if not exists emails_one_summary
  on emails (campaign_id, to_email) where kind = 'SUMMARY' and status in ('sent','logged','redirected');
create index if not exists invitations_campaign on invitations (campaign_id, row_order);
create index if not exists emails_campaign on emails (campaign_id, created_at);
create index if not exists events_campaign on events (campaign_id, created_at);
create index if not exists messages_campaign on messages (campaign_id, received_at);
-- Server-side access only (owner role). RLS on with no policies denies any other role.
alter table campaigns enable row level security;
alter table creators enable row level security;
alter table invitations enable row level security;
alter table messages enable row level security;
alter table classifications enable row level security;
alter table emails enable row level security;
alter table events enable row level security;
