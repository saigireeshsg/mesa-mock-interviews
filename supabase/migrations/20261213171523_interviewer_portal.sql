-- Interviewer portal: Calendly-style weekly hours, date overrides, a personal booking link,
-- and slots generated from those rules (rolling 28 days, refreshed lazily once a day).

alter table public.interviewers
  add column booking_slug       text unique check (booking_slug ~ '^[a-z0-9][a-z0-9-]{2,60}$'),
  add column weekly_hours       jsonb not null default '{}'::jsonb,
  add column slots_generated_on date;

alter table public.availability_slots
  add column source text not null default 'manual' check (source in ('manual', 'rule'));

create table public.availability_overrides (
  interviewer_id uuid not null references public.interviewers (id) on delete cascade,
  on_date        date not null,
  blocked        boolean not null default true,
  ranges         jsonb not null default '[]'::jsonb,
  created_at     timestamptz not null default now(),
  primary key (interviewer_id, on_date),
  check (blocked or jsonb_array_length(ranges) > 0)
);
alter table public.availability_overrides enable row level security;
grant select on public.availability_overrides to authenticated;
create policy overrides_read on public.availability_overrides for select
  using (app.is_staff() or interviewer_id = app.my_interviewer_id());
-- writes go through the RPCs below

-- ---------- booking slug ----------
create function app.make_booking_slug(p_name text) returns text
language sql volatile set search_path = '' as $$
  select left(coalesce(nullif(trim(both '-' from regexp_replace(lower(coalesce(p_name, '')), '[^a-z0-9]+', '-', 'g')), ''), 'interviewer'), 40)
         || '-' || substr(encode(extensions.gen_random_bytes(3), 'hex'), 1, 4)
$$;

create function app.set_booking_slug() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.booking_slug is null then new.booking_slug := app.make_booking_slug(new.full_name); end if;
  return new;
end $$;
create trigger interviewers_booking_slug before insert on public.interviewers
  for each row execute function app.set_booking_slug();

update public.interviewers set booking_slug = app.make_booking_slug(full_name) where booking_slug is null;

-- ---------- hours ----------
-- Shape: {"mon": [["09:00","12:00"], ...], ...}. Validates and normalises; raises on bad input.
create function app.clean_ranges(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare r jsonb; out jsonb := '[]'::jsonb; s time; e time;
begin
  if p is null or jsonb_typeof(p) <> 'array' then return '[]'::jsonb; end if;
  if jsonb_array_length(p) > 6 then raise exception 'at most 6 time ranges a day' using errcode = '22023'; end if;
  for r in select * from jsonb_array_elements(p) loop
    if jsonb_typeof(r) <> 'array' or jsonb_array_length(r) <> 2
       or (r->>0) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or (r->>1) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$|^24:00$' then
      raise exception 'times must look like 09:30' using errcode = '22023';
    end if;
    s := (r->>0)::time; e := case when r->>1 = '24:00' then '23:59:59'::time else (r->>1)::time end;
    if e <= s then raise exception 'end time must be after start time' using errcode = '22023'; end if;
    out := out || jsonb_build_array(jsonb_build_array(r->>0, r->>1));
  end loop;
  return out;
end $$;

create function app.clean_hours(p jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare k text; out jsonb := '{}'::jsonb; v jsonb;
begin
  if p is null or jsonb_typeof(p) <> 'object' then return '{}'::jsonb; end if;
  for k in select jsonb_object_keys(p) loop
    if k not in ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun') then
      raise exception 'unknown day %', k using errcode = '22023';
    end if;
    v := app.clean_ranges(p->k);
    if jsonb_array_length(v) > 0 then out := out || jsonb_build_object(k, v); end if;
  end loop;
  return out;
end $$;

-- Weekly hours win; if none are set yet, fall back to the coarse parts picked at onboarding.
create function app.effective_ranges(i public.interviewers, p_day text) returns jsonb
language sql stable set search_path = '' as $$
  select case
    when i.weekly_hours <> '{}'::jsonb then coalesce(i.weekly_hours->p_day, '[]'::jsonb)
    else coalesce((
      select jsonb_agg(case split_part(w, ':', 2)
                         when 'morning' then '["09:00","12:00"]'::jsonb
                         when 'afternoon' then '["12:00","17:00"]'::jsonb
                         else '["17:00","21:00"]'::jsonb end)
      from unnest(i.weekly_availability) w
      where split_part(w, ':', 1) = p_day and split_part(w, ':', 2) in ('morning', 'afternoon', 'evening')
    ), '[]'::jsonb)
  end
$$;

-- ---------- slot generation ----------
create function app.regenerate_slots(p_iv uuid) returns int
language plpgsql security definer set search_path = '' as $$
declare
  i public.interviewers; o public.availability_overrides;
  d date; today date; ranges jsonb; r jsonb;
  t timestamptz; stop_at timestamptz; earliest timestamptz; len interval; n int := 0;
begin
  select * into i from public.interviewers where id = p_iv for update;
  if i.id is null then return 0; end if;

  delete from public.availability_slots s
  where s.interviewer_id = p_iv and s.source = 'rule' and s.status = 'open' and s.starts_at > now()
    and not exists (select 1 from public.sessions x where x.slot_id = s.id);

  update public.interviewers set slots_generated_on = current_date where id = p_iv;
  if i.status not in ('active', 'profile_complete') then return 0; end if;

  len := make_interval(mins => i.session_length_min);
  earliest := now() + make_interval(hours => i.min_notice_hours);
  today := (now() at time zone i.timezone)::date;

  for k in 0..27 loop
    d := today + k;
    continue when i.away_from is not null and d between i.away_from and coalesce(i.away_until, i.away_from);
    select * into o from public.availability_overrides where interviewer_id = p_iv and on_date = d;
    if o.interviewer_id is not null then
      continue when o.blocked;
      ranges := o.ranges;
    else
      ranges := app.effective_ranges(i, (array['mon','tue','wed','thu','fri','sat','sun'])[extract(isodow from d)::int]);
    end if;

    for r in select * from jsonb_array_elements(ranges) loop
      t := (d + (r->>0)::time) at time zone i.timezone;
      stop_at := case when r->>1 = '24:00' then (d + 1)::timestamp at time zone i.timezone
                      else (d + (r->>1)::time) at time zone i.timezone end;
      while t + len <= stop_at loop
        if t >= earliest and not exists (
          select 1 from public.availability_slots w
          where w.interviewer_id = p_iv and w.status = 'withdrawn' and w.starts_at = t) then
          insert into public.availability_slots (interviewer_id, starts_at, ends_at, source)
          values (p_iv, t, t + len, 'rule') on conflict do nothing;
          if found then n := n + 1; end if;
        end if;
        t := t + len;
      end loop;
    end loop;
  end loop;
  return n;
end $$;

-- The window rolls forward on first use each day (portal or booking page), no cron needed.
create function app.ensure_slots(p_iv uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.interviewers where id = p_iv
             and (slots_generated_on is null or slots_generated_on < current_date)) then
    perform app.regenerate_slots(p_iv);
  end if;
end $$;

create function app.interviewers_regen() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.regenerate_slots(new.id);
  return null;
end $$;
create trigger interviewers_regen
  after update of weekly_hours, weekly_availability, session_length_min, min_notice_hours,
                  away_from, away_until, timezone, status on public.interviewers
  for each row execute function app.interviewers_regen();

create function app.overrides_regen() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform app.regenerate_slots(coalesce(new.interviewer_id, old.interviewer_id));
  return null;
end $$;
create trigger overrides_regen after insert or update or delete on public.availability_overrides
  for each row execute function app.overrides_regen();

-- ---------- interviewer RPCs ----------
create function app.require_interviewer() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := app.my_interviewer_id();
begin
  if v is null then raise exception 'interviewer access only' using errcode = '42501'; end if;
  return v;
end $$;

create function public.interviewer_save_availability(p jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare v uuid := app.require_interviewer(); len int; notice int; cap int;
begin
  len := coalesce(nullif(p->>'session_length_min', '')::int, 45);
  notice := coalesce(nullif(p->>'min_notice_hours', '')::int, 24);
  cap := nullif(p->>'max_sessions_per_month', '')::int;
  if len not in (30, 45, 60, 90) then raise exception 'session length must be 30, 45, 60 or 90 minutes' using errcode = '22023'; end if;
  if notice not between 0 and 336 then raise exception 'notice must be between 0 and 336 hours' using errcode = '22023'; end if;
  if cap is not null and cap not between 0 and 100 then raise exception 'monthly limit must be between 0 and 100' using errcode = '22023'; end if;
  if nullif(p->>'away_from', '')::date > nullif(p->>'away_until', '')::date then
    raise exception 'away dates are reversed' using errcode = '22023';
  end if;
  update public.interviewers i set
    weekly_hours = app.clean_hours(p->'weekly_hours'),
    session_length_min = len,
    min_notice_hours = notice,
    max_sessions_per_month = coalesce(cap, i.max_sessions_per_month),
    timezone = coalesce(nullif(p->>'timezone', ''), i.timezone),
    away_from = nullif(p->>'away_from', '')::date,
    away_until = nullif(p->>'away_until', '')::date
  where i.id = v; -- the interviewers_regen trigger rebuilds the slots
  return (select count(*)::int from public.availability_slots
          where interviewer_id = v and status = 'open' and starts_at > now());
end $$;

create function public.interviewer_set_override(p_date date, p_blocked boolean, p_ranges jsonb default '[]') returns void
language plpgsql security definer set search_path = '' as $$
declare v uuid := app.require_interviewer(); r jsonb := app.clean_ranges(p_ranges);
begin
  if p_date < current_date then raise exception 'pick today or a later date' using errcode = '22023'; end if;
  if not p_blocked and jsonb_array_length(r) = 0 then raise exception 'add at least one time range' using errcode = '22023'; end if;
  insert into public.availability_overrides (interviewer_id, on_date, blocked, ranges)
  values (v, p_date, p_blocked, case when p_blocked then '[]'::jsonb else r end)
  on conflict (interviewer_id, on_date) do update set blocked = excluded.blocked, ranges = excluded.ranges;
end $$;

create function public.interviewer_clear_override(p_date date) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.availability_overrides where interviewer_id = app.require_interviewer() and on_date = p_date;
end $$;

create function public.interviewer_withdraw_slot(p_slot uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.availability_slots set status = 'withdrawn'
  where id = p_slot and interviewer_id = app.require_interviewer() and status = 'open';
  if not found then raise exception 'that time is no longer open' using errcode = 'P0001'; end if;
end $$;

create function public.interviewer_restore_slot(p_slot uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.availability_slots set status = 'open'
  where id = p_slot and interviewer_id = app.require_interviewer() and status = 'withdrawn' and starts_at > now();
  if not found then raise exception 'that time cannot be reopened' using errcode = 'P0001'; end if;
end $$;

-- Home screen numbers and the next sessions, with student names the interviewer is allowed to see.
create function public.interviewer_dashboard() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v uuid := app.require_interviewer(); tz text; month_start timestamptz;
begin
  perform app.ensure_slots(v);
  select timezone into tz from public.interviewers where id = v;
  month_start := date_trunc('month', now() at time zone tz) at time zone tz;
  return jsonb_build_object(
    'month_done', (select count(*) from public.sessions where interviewer_id = v and status = 'completed' and scheduled_at >= month_start),
    'total_done', (select count(*) from public.sessions where interviewer_id = v and status = 'completed'),
    'month_booked', (select count(*) from public.sessions where interviewer_id = v and status in ('scheduled', 'completed') and scheduled_at >= month_start),
    'open_slots', (select count(*) from public.availability_slots where interviewer_id = v and status = 'open' and starts_at > now()),
    'upcoming', coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'scheduled_at', s.scheduled_at, 'duration_min', s.duration_min,
               'format', s.format, 'meeting_url', s.meeting_url, 'student', st.full_name) order by s.scheduled_at)
      from (select * from public.sessions where interviewer_id = v and status = 'scheduled' and scheduled_at > now() - interval '1 hour'
            order by scheduled_at limit 10) s
      join public.students st on st.id = s.student_id), '[]'::jsonb)
  );
end $$;

-- ---------- public booking page ----------
create function public.public_booking_page(p_slug text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare i public.interviewers;
begin
  select * into i from public.interviewers where booking_slug = lower(p_slug);
  if i.id is null or i.status = 'offboarded' then return null; end if;
  perform app.ensure_slots(i.id);
  return jsonb_build_object(
    'id', i.id, 'full_name', i.full_name, 'photo_url', i.photo_url, 'headline', i.headline,
    'designation', i.designation, 'organisation', i.organisation, 'linkedin_url', i.linkedin_url,
    'bio', i.bio, 'highlights', i.highlights, 'functions', i.functions, 'formats', i.formats,
    'target_companies', i.target_companies, 'interview_approach', i.interview_approach,
    'session_length_min', i.session_length_min, 'timezone', i.timezone,
    'accepting', i.status = 'active',
    'slots', case when i.status = 'active' then coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'starts_at', s.starts_at, 'ends_at', s.ends_at) order by s.starts_at)
      from public.availability_slots s
      where s.interviewer_id = i.id and s.status = 'open'
        and s.starts_at > now() + make_interval(hours => i.min_notice_hours)
        and s.starts_at < now() + interval '21 days'), '[]'::jsonb) else '[]'::jsonb end);
end $$;

-- ---------- shared profile writer ----------
-- One place validates and writes the profile, used by the onboarding link and by the interviewer later.
create function app.apply_profile(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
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
    weekly_availability = case when p ? 'weekly_availability' then app.text_array(p, 'weekly_availability', 21) else i.weekly_availability end,
    session_length_min  = coalesce(nullif(p->>'session_length_min', '')::int, i.session_length_min),
    min_notice_hours    = coalesce(nullif(p->>'min_notice_hours', '')::int, i.min_notice_hours),
    away_from           = case when p ? 'away_from' then nullif(p->>'away_from', '')::date else i.away_from end,
    away_until          = case when p ? 'away_until' then nullif(p->>'away_until', '')::date else i.away_until end,
    onboarded_at        = coalesce(i.onboarded_at, now()),
    status              = case when i.status in ('invited', 'pending_approval') then 'profile_complete' else i.status end
  where i.id = p_id;
end $$;

create or replace function public.onboarding_submit(p_token text, p jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare l public.interviewer_onboarding_links;
begin
  l := app.onboarding_link(p_token);
  if l.id is null then raise exception 'this link has expired; ask the placement team for a new one' using errcode = '28000'; end if;
  if coalesce((p->>'consent')::boolean, false) is not true then
    raise exception 'please accept the consent to continue' using errcode = '22023';
  end if;
  perform app.apply_profile(l.interviewer_id, p);
  update public.interviewers set consent_at = coalesce(consent_at, now()), onboarded_at = now() where id = l.interviewer_id;
  update public.interviewer_onboarding_links set submitted_at = now() where id = l.id;
  return l.interviewer_id;
end $$;

create function public.interviewer_update_profile(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.apply_profile(app.require_interviewer(), p);
end $$;

-- The onboarding page needs to know whether to offer "create a password".
create or replace function public.onboarding_profile(p_token text) returns jsonb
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
    'has_login', i.user_id is not null,
    'submitted_at', l.submitted_at, 'expires_at', l.expires_at)
  into v from public.interviewers i where i.id = l.interviewer_id;
  return v;
end $$;

revoke execute on function app.make_booking_slug(text), app.clean_ranges(jsonb), app.clean_hours(jsonb),
  app.regenerate_slots(uuid), app.ensure_slots(uuid), app.apply_profile(uuid, jsonb), app.require_interviewer() from public;
revoke execute on function public.interviewer_save_availability(jsonb), public.interviewer_set_override(date, boolean, jsonb),
  public.interviewer_clear_override(date), public.interviewer_withdraw_slot(uuid), public.interviewer_restore_slot(uuid),
  public.interviewer_dashboard(), public.interviewer_update_profile(jsonb), public.public_booking_page(text) from public;
grant execute on function public.interviewer_save_availability(jsonb), public.interviewer_set_override(date, boolean, jsonb),
  public.interviewer_clear_override(date), public.interviewer_withdraw_slot(uuid), public.interviewer_restore_slot(uuid),
  public.interviewer_dashboard(), public.interviewer_update_profile(jsonb) to authenticated;
grant execute on function public.public_booking_page(text) to anon, authenticated;

-- Generate the first 28 days for everyone already set up.
select app.regenerate_slots(id) from public.interviewers where status in ('active', 'profile_complete');
