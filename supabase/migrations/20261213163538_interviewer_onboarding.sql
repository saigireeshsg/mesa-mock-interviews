-- Interviewer self-onboarding through a personal link, plus the profile fields students see.
create extension if not exists pgcrypto with schema extensions;

alter table public.interviewers
  add column if not exists photo_url           text,
  add column if not exists headline            text check (char_length(headline) <= 120),
  add column if not exists bio                 text check (char_length(bio) <= 1200),
  add column if not exists past_companies      text[] not null default '{}',
  add column if not exists target_companies    text[] not null default '{}',
  add column if not exists target_roles        text[] not null default '{}',
  add column if not exists highlights          text[] not null default '{}',
  add column if not exists interview_approach  text check (char_length(interview_approach) <= 1200),
  add column if not exists scheduling_link     text,
  add column if not exists weekly_availability text[] not null default '{}',   -- 'mon:evening', 'sat:morning' ...
  add column if not exists session_length_min  int not null default 45 check (session_length_min between 15 and 120),
  add column if not exists min_notice_hours    int not null default 24 check (min_notice_hours between 0 and 336),
  add column if not exists away_from           date,
  add column if not exists away_until          date,
  add column if not exists consent_at          timestamptz,
  add column if not exists onboarded_at        timestamptz;

-- One active link per interviewer. Only the SHA-256 of the token is stored.
create table public.interviewer_onboarding_links (
  id              uuid primary key default gen_random_uuid(),
  interviewer_id  uuid not null references public.interviewers (id) on delete cascade,
  token_hash      bytea not null unique,
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null default now() + interval '14 days',
  submitted_at    timestamptz
);
create index on public.interviewer_onboarding_links (interviewer_id, created_at desc);
alter table public.interviewer_onboarding_links enable row level security;
revoke all on public.interviewer_onboarding_links from anon, authenticated;
grant select on public.interviewer_onboarding_links to authenticated;
create policy onboarding_links_admin on public.interviewer_onboarding_links for select using (app.is_admin());

create function app.onboarding_link(p_token text) returns public.interviewer_onboarding_links
language sql stable security definer set search_path = '' as $$
  select l.* from public.interviewer_onboarding_links l
   where l.token_hash = extensions.digest(coalesce(p_token, ''), 'sha256') and l.expires_at > now()
$$;

create function app.text_array(p jsonb, k text, max_items int default 20) returns text[]
language sql immutable set search_path = '' as $$
  select coalesce(array_agg(btrim(x)) filter (where btrim(x) <> ''), '{}')
    from (select x from jsonb_array_elements_text(coalesce(p->k, '[]')) x limit max_items) s
$$;

-- Admin: issue a fresh link (older ones stop working). Returns the raw token once.
create function public.admin_create_onboarding_link(p_interviewer uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  perform app.require_admin();
  if not exists (select 1 from public.interviewers where id = p_interviewer) then
    raise exception 'unknown interviewer' using errcode = 'P0002';
  end if;
  update public.interviewer_onboarding_links set expires_at = now()
   where interviewer_id = p_interviewer and expires_at > now();
  insert into public.interviewer_onboarding_links (interviewer_id, token_hash, created_by)
  values (p_interviewer, extensions.digest(v_token, 'sha256'), auth.uid());
  return v_token;
end $$;

-- Public: what the form shows. Null when the link is unknown or expired.
create function public.onboarding_profile(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare l public.interviewer_onboarding_links; v jsonb;
begin
  l := app.onboarding_link(p_token);
  if l.id is null then return null; end if;
  select jsonb_build_object(
    'interviewer_id', i.id, 'full_name', i.full_name, 'email', i.email, 'phone', i.phone, 'linkedin_url', i.linkedin_url,
    'photo_url', i.photo_url, 'city', i.city, 'timezone', i.timezone, 'organisation', i.organisation,
    'designation', i.designation, 'years_experience', i.years_experience, 'headline', i.headline, 'bio', i.bio,
    'past_companies', i.past_companies, 'functions', i.functions, 'formats', i.formats, 'levels', i.levels,
    'sectors', i.sectors, 'target_companies', i.target_companies, 'target_roles', i.target_roles,
    'highlights', i.highlights, 'interview_approach', i.interview_approach, 'languages', i.languages,
    'modes', i.modes, 'max_sessions_per_month', i.max_sessions_per_month, 'scheduling_link', i.scheduling_link,
    'weekly_availability', i.weekly_availability, 'session_length_min', i.session_length_min,
    'min_notice_hours', i.min_notice_hours, 'away_from', i.away_from, 'away_until', i.away_until,
    'submitted_at', l.submitted_at, 'expires_at', l.expires_at)
  into v from public.interviewers i where i.id = l.interviewer_id;
  return v;
end $$;

-- Public: the interviewer submits (or edits, until the link expires). Email cannot be changed here.
create function public.onboarding_submit(p_token text, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare l public.interviewer_onboarding_links;
begin
  l := app.onboarding_link(p_token);
  if l.id is null then raise exception 'this link has expired; ask the placement team for a new one' using errcode = '28000'; end if;
  if coalesce((p->>'consent')::boolean, false) is not true then
    raise exception 'please accept the consent to continue' using errcode = '22023';
  end if;
  if coalesce(btrim(p->>'full_name'), '') = '' or coalesce(btrim(p->>'phone'), '') = ''
     or coalesce(btrim(p->>'designation'), '') = '' or coalesce(btrim(p->>'organisation'), '') = '' then
    raise exception 'name, phone, current role and company are required' using errcode = '22023';
  end if;
  if coalesce(p->>'linkedin_url', '') !~* '^https?://([a-z]+\.)?linkedin\.com/' then
    raise exception 'add your LinkedIn profile URL' using errcode = '22023';
  end if;
  if coalesce(p->>'photo_url', '') <> '' and (p->>'photo_url') !~ '^https://' then
    raise exception 'invalid photo url' using errcode = '22023';
  end if;
  if coalesce(p->>'scheduling_link', '') <> '' and (p->>'scheduling_link') !~ '^https://' then
    raise exception 'scheduling link must start with https://' using errcode = '22023';
  end if;
  if cardinality(app.text_array(p, 'functions')) = 0 or cardinality(app.text_array(p, 'formats')) = 0 then
    raise exception 'pick at least one function and one interview format' using errcode = '22023';
  end if;
  if nullif(p->>'away_from', '')::date > nullif(p->>'away_until', '')::date then
    raise exception 'away dates are reversed' using errcode = '22023';
  end if;

  update public.interviewers i set
    full_name           = btrim(p->>'full_name'),
    phone               = btrim(p->>'phone'),
    linkedin_url        = btrim(p->>'linkedin_url'),
    photo_url           = coalesce(nullif(p->>'photo_url', ''), i.photo_url),
    city                = nullif(btrim(p->>'city'), ''),
    timezone            = coalesce(nullif(p->>'timezone', ''), i.timezone),
    organisation        = btrim(p->>'organisation'),
    designation         = btrim(p->>'designation'),
    years_experience    = nullif(p->>'years_experience', '')::int,
    headline            = nullif(btrim(p->>'headline'), ''),
    bio                 = nullif(btrim(p->>'bio'), ''),
    past_companies      = app.text_array(p, 'past_companies'),
    functions           = app.text_array(p, 'functions'),
    formats             = app.text_array(p, 'formats'),
    levels              = app.text_array(p, 'levels'),
    sectors             = app.text_array(p, 'sectors'),
    target_companies    = app.text_array(p, 'target_companies', 30),
    target_roles        = app.text_array(p, 'target_roles'),
    highlights          = app.text_array(p, 'highlights', 5),
    interview_approach  = nullif(btrim(p->>'interview_approach'), ''),
    languages           = app.text_array(p, 'languages'),
    modes               = coalesce((select array_agg(x::public.session_mode) from jsonb_array_elements_text(p->'modes') x), '{online}'),
    max_sessions_per_month = coalesce(nullif(p->>'max_sessions_per_month', '')::int, i.max_sessions_per_month),
    scheduling_link     = nullif(btrim(p->>'scheduling_link'), ''),
    weekly_availability = app.text_array(p, 'weekly_availability', 21),
    session_length_min  = coalesce(nullif(p->>'session_length_min', '')::int, i.session_length_min),
    min_notice_hours    = coalesce(nullif(p->>'min_notice_hours', '')::int, i.min_notice_hours),
    away_from           = nullif(p->>'away_from', '')::date,
    away_until          = nullif(p->>'away_until', '')::date,
    consent_at          = coalesce(i.consent_at, now()),
    onboarded_at        = now(),
    status              = case when i.status in ('invited', 'pending_approval') then 'profile_complete' else i.status end
  where i.id = l.interviewer_id;

  update public.interviewer_onboarding_links set submitted_at = now() where id = l.id;
  return l.interviewer_id;
end $$;

-- Admin edits: new profile fields change only when the payload carries them.
create or replace function public.admin_update_profile_extras(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  update public.interviewers i set
    headline           = case when p ? 'headline' then nullif(btrim(p->>'headline'), '') else i.headline end,
    bio                = case when p ? 'bio' then nullif(btrim(p->>'bio'), '') else i.bio end,
    past_companies     = case when p ? 'past_companies' then app.text_array(p, 'past_companies') else i.past_companies end,
    target_companies   = case when p ? 'target_companies' then app.text_array(p, 'target_companies', 30) else i.target_companies end,
    target_roles       = case when p ? 'target_roles' then app.text_array(p, 'target_roles') else i.target_roles end,
    highlights         = case when p ? 'highlights' then app.text_array(p, 'highlights', 5) else i.highlights end,
    interview_approach = case when p ? 'interview_approach' then nullif(btrim(p->>'interview_approach'), '') else i.interview_approach end,
    scheduling_link    = case when p ? 'scheduling_link' then nullif(btrim(p->>'scheduling_link'), '') else i.scheduling_link end,
    photo_url          = case when p ? 'photo_url' then nullif(p->>'photo_url', '') else i.photo_url end
  where i.id = p_id;
  if not found then raise exception 'unknown interviewer' using errcode = 'P0002'; end if;
end $$;

revoke execute on function public.admin_create_onboarding_link(uuid), public.onboarding_profile(text),
  public.onboarding_submit(text, jsonb), public.admin_update_profile_extras(uuid, jsonb) from public;
grant execute on function public.admin_create_onboarding_link(uuid), public.admin_update_profile_extras(uuid, jsonb) to authenticated;
grant execute on function public.onboarding_profile(text), public.onboarding_submit(text, jsonb) to anon, authenticated;

-- Public bucket for interviewer profile photos (students see them). Uploads go through the server only.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not present; skipping photo bucket';
    return;
  end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('interviewer-photos', 'interviewer-photos', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
  on conflict (id) do nothing;
end $$;
