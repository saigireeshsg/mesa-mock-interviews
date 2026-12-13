-- Company and college logos, plus an education list on the interviewer profile.
-- Logos resolve by name: an explicit logo_url wins, else the site's icon from its domain, else initials in the UI.
create table public.organizations (
  name       extensions.citext primary key,
  kind       text not null default 'company' check (kind in ('company', 'college')),
  domain     text check (domain ~ '^[a-z0-9.-]+\.[a-z]{2,}$'),
  logo_url   text check (logo_url ~ '^https://'),
  created_at timestamptz not null default now()
);
alter table public.organizations enable row level security;
grant select on public.organizations to authenticated;
grant insert, update, delete on public.organizations to authenticated;
create policy organizations_read on public.organizations for select using (auth.uid() is not null);
create policy organizations_admin on public.organizations for all using (app.is_admin()) with check (app.is_admin());

insert into public.organizations (name, kind, domain, logo_url) values
  ('SIYA AI', 'company', 'heysiya.tech', 'https://media.licdn.com/dms/image/v2/D560BAQGsxv2tXeCUDw/company-logo_200_200/B56Zy4NWKkKQAI-/0/1772617032999/heysiya_ai_logo?e=2147483647&v=beta&t=gDvgdt8s_M_vLY81jPZKhbqJ7a1m7ox5W1sqDLYaov4'),
  ('BITS Pilani', 'college', 'bits-pilani.ac.in', 'https://media.licdn.com/dms/image/v2/D4D0BAQHJcHjUCqWVbA/company-logo_200_200/company-logo_200_200/0/1695033146996/birla_institute_of_technology_and_science_pilani_logo?e=2147483647&v=beta&t=JhjyESgm_4zilr-lfPoapMebbhl902XQZV7HL_x6dx8'),
  ('Interview Kickstart', 'company', 'interviewkickstart.com', null),
  ('Mesa School of Business', 'college', 'mesaschool.co', null),
  ('Razorpay', 'company', 'razorpay.com', null), ('CRED', 'company', 'cred.club', null),
  ('Swiggy', 'company', 'swiggy.com', null), ('Zepto', 'company', 'zeptonow.com', null),
  ('Flipkart', 'company', 'flipkart.com', null), ('Zomato', 'company', 'zomato.com', null),
  ('Meesho', 'company', 'meesho.com', null), ('PhonePe', 'company', 'phonepe.com', null),
  ('Paytm', 'company', 'paytm.com', null), ('Groww', 'company', 'groww.in', null),
  ('Unacademy', 'company', 'unacademy.com', null), ('Ola', 'company', 'olacabs.com', null),
  ('Uber', 'company', 'uber.com', null), ('Google', 'company', 'google.com', null),
  ('Microsoft', 'company', 'microsoft.com', null), ('Amazon', 'company', 'amazon.com', null),
  ('McKinsey', 'company', 'mckinsey.com', null), ('BCG', 'company', 'bcg.com', null),
  ('Bain', 'company', 'bain.com', null), ('Snabbit', 'company', 'snabbit.co', null),
  ('Atlan', 'company', 'atlan.com', null),
  ('IIT Bombay', 'college', 'iitb.ac.in', null), ('IIT Delhi', 'college', 'iitd.ac.in', null),
  ('IIT Madras', 'college', 'iitm.ac.in', null), ('IIM Ahmedabad', 'college', 'iima.ac.in', null),
  ('IIM Bangalore', 'college', 'iimb.ac.in', null), ('IIM Calcutta', 'college', 'iimcal.ac.in', null),
  ('ISB', 'college', 'isb.edu', null)
on conflict (name) do nothing;

alter table public.interviewers add column education text[] not null default '{}';

create function app.apply_education(p_id uuid, p jsonb) returns void
language sql security definer set search_path = '' as $$
  update public.interviewers set education = app.text_array(p, 'education', 5) where id = p_id and p ? 'education';
$$;
revoke execute on function app.apply_education(uuid, jsonb) from public;

create or replace function public.interviewer_update_profile(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v uuid := app.require_interviewer();
begin
  perform app.apply_profile(v, p);
  perform app.apply_education(v, p);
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
  perform app.apply_education(l.interviewer_id, p);
  update public.interviewers set consent_at = coalesce(consent_at, now()), onboarded_at = now() where id = l.interviewer_id;
  update public.interviewer_onboarding_links set submitted_at = now() where id = l.id;
  return l.interviewer_id;
end $$;

create or replace function public.admin_update_profile_extras(p_id uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_admin();
  if p ? 'away_from' and p ? 'away_until' and nullif(p->>'away_from', '')::date > nullif(p->>'away_until', '')::date then
    raise exception 'away dates are reversed' using errcode = '22023';
  end if;
  update public.interviewers i set
    headline            = case when p ? 'headline' then nullif(btrim(p->>'headline'), '') else i.headline end,
    bio                 = case when p ? 'bio' then nullif(btrim(p->>'bio'), '') else i.bio end,
    past_companies      = case when p ? 'past_companies' then app.text_array(p, 'past_companies') else i.past_companies end,
    target_companies    = case when p ? 'target_companies' then app.text_array(p, 'target_companies', 30) else i.target_companies end,
    target_roles        = case when p ? 'target_roles' then app.text_array(p, 'target_roles') else i.target_roles end,
    highlights          = case when p ? 'highlights' then app.text_array(p, 'highlights', 5) else i.highlights end,
    interview_approach  = case when p ? 'interview_approach' then nullif(btrim(p->>'interview_approach'), '') else i.interview_approach end,
    scheduling_link     = case when p ? 'scheduling_link' then nullif(btrim(p->>'scheduling_link'), '') else i.scheduling_link end,
    photo_url           = case when p ? 'photo_url' then nullif(p->>'photo_url', '') else i.photo_url end,
    timezone            = case when p ? 'timezone' then coalesce(nullif(p->>'timezone', ''), i.timezone) else i.timezone end,
    weekly_availability = case when p ? 'weekly_availability' then app.text_array(p, 'weekly_availability', 21) else i.weekly_availability end,
    session_length_min  = case when p ? 'session_length_min' then coalesce(nullif(p->>'session_length_min', '')::int, i.session_length_min) else i.session_length_min end,
    min_notice_hours    = case when p ? 'min_notice_hours' then coalesce(nullif(p->>'min_notice_hours', '')::int, i.min_notice_hours) else i.min_notice_hours end,
    away_from           = case when p ? 'away_from' then nullif(p->>'away_from', '')::date else i.away_from end,
    away_until          = case when p ? 'away_until' then nullif(p->>'away_until', '')::date else i.away_until end,
    education           = case when p ? 'education' then app.text_array(p, 'education', 5) else i.education end
  where i.id = p_id;
  if not found then raise exception 'unknown interviewer' using errcode = 'P0002'; end if;
end $$;

-- public page shows where they work and studied
create or replace function public.public_booking_page(p_slug text) returns jsonb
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
    'past_companies', i.past_companies, 'education', i.education,
    'orgs', coalesce((select jsonb_object_agg(o.name::text, jsonb_build_object('domain', o.domain, 'logo_url', o.logo_url))
                      from public.organizations o
                      where o.name = any (array_append(i.past_companies || i.education, i.organisation)::extensions.citext[])), '{}'::jsonb),
    'session_length_min', i.session_length_min, 'timezone', i.timezone,
    'accepting', i.status = 'active',
    'slots', case when i.status = 'active' then coalesce((
      select jsonb_agg(jsonb_build_object('id', s.id, 'starts_at', s.starts_at, 'ends_at', s.ends_at) order by s.starts_at)
      from public.availability_slots s
      where s.interviewer_id = i.id and s.status = 'open'
        and s.starts_at > now() + make_interval(hours => i.min_notice_hours)
        and s.starts_at < now() + interval '21 days'), '[]'::jsonb) else '[]'::jsonb end);
end $$;
