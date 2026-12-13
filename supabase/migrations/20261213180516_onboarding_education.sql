-- Onboarding link returns education too, so a resubmit does not wipe it.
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
    'past_companies', i.past_companies, 'education', i.education, 'functions', i.functions, 'formats', i.formats, 'levels', i.levels,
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
