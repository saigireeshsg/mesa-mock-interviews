-- Admins can set the same scheduling fields interviewers fill on their onboarding link.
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
    away_until          = case when p ? 'away_until' then nullif(p->>'away_until', '')::date else i.away_until end
  where i.id = p_id;
  if not found then raise exception 'unknown interviewer' using errcode = 'P0002'; end if;
end $$;
