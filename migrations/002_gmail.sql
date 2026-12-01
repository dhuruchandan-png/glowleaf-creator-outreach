create table if not exists oauth_tokens (
  provider text primary key,
  email text not null,
  refresh_token text not null,
  access_token text,
  expires_at timestamptz,
  scopes text,
  last_poll_at timestamptz,
  connected_at timestamptz not null default now()
);
alter table oauth_tokens enable row level security;
alter table messages drop constraint if exists messages_source_check;
alter table messages add constraint messages_source_check check (source in ('resend','simulated','gmail'));
