-- Access requests (public "request access" form, approved by an admin) and Google Calendar connections.

create type public.access_request_status as enum ('pending', 'approved', 'rejected');

create table public.access_requests (
  id           uuid primary key default gen_random_uuid(),
  full_name    text not null check (length(full_name) between 2 and 120),
  email        extensions.citext not null check (email::text ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  team_role    text check (length(team_role) <= 120),       -- e.g. "Placement manager, PGP"
  note         text check (length(note) <= 1000),
  status       public.access_request_status not null default 'pending',
  granted_role public.user_role check (granted_role in ('admin', 'leadership')),
  decided_by   uuid references auth.users (id),
  decided_at   timestamptz,
  created_at   timestamptz not null default now()
);
create unique index access_requests_one_pending on public.access_requests (email) where status = 'pending';
alter table public.access_requests enable row level security;
revoke all on public.access_requests from anon, authenticated;
grant select, update on public.access_requests to authenticated;
create policy access_requests_admin on public.access_requests for all using (app.is_admin()) with check (app.is_admin());

-- The only thing anonymous visitors can do: file a request. Same answer whether or not one exists.
create or replace function public.request_access(p_full_name text, p_email text, p_team_role text default null, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(length(btrim(p_full_name)), 0) < 2 then
    raise exception 'name is required' using errcode = '22023';
  end if;
  if lower(btrim(p_email)) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid email' using errcode = '22023';
  end if;
  -- crude global flood guard: at most 50 new requests per hour
  if (select count(*) from public.access_requests where created_at > now() - interval '1 hour') >= 50 then
    raise exception 'too many requests, try again later' using errcode = '54000';
  end if;
  insert into public.access_requests (full_name, email, team_role, note)
  values (btrim(p_full_name), lower(btrim(p_email)), nullif(btrim(p_team_role), ''), nullif(btrim(p_note), ''))
  on conflict (email) where status = 'pending' do nothing;
end $$;
revoke execute on function public.request_access(text, text, text, text) from public;
grant execute on function public.request_access(text, text, text, text) to anon, authenticated;

-- Google Calendar: one connection per staff user. Tokens are encrypted by the app (AES-256-GCM)
-- and this table is reachable only with the secret key: no grants to anon/authenticated at all.
create table public.calendar_connections (
  user_id                 uuid primary key references auth.users (id) on delete cascade,
  provider                text not null default 'google' check (provider = 'google'),
  google_email            text not null,
  refresh_token_encrypted text not null,
  scopes                  text not null,
  connected_at            timestamptz not null default now()
);
alter table public.calendar_connections enable row level security;
revoke all on public.calendar_connections from anon, authenticated;

-- What the signed-in user may know about their own connection (no token).
create or replace function public.my_calendar_connection()
returns table (google_email text, connected_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select c.google_email, c.connected_at from public.calendar_connections c where c.user_id = auth.uid()
$$;
revoke execute on function public.my_calendar_connection() from public, anon;
grant execute on function public.my_calendar_connection() to authenticated;
