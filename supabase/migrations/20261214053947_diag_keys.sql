-- Short-lived keys for support-only diagnostics (/api/diag/meet). Only the service role reads it.
create table public.app_diag_keys (hash text primary key, expires_at timestamptz not null);
alter table public.app_diag_keys enable row level security;
revoke all on public.app_diag_keys from anon, authenticated;
