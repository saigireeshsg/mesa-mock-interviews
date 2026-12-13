-- One call for the interviewer's week calendar: every slot with who booked it.
create function public.interviewer_week(p_from date, p_days int default 7) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v uuid := app.require_interviewer(); tz text;
begin
  perform app.ensure_slots(v);
  select timezone into tz from public.interviewers where id = v;
  return jsonb_build_object(
    'slots', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', s.id, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'status', s.status,
               'student', st.full_name, 'format', x.format, 'meeting_url', x.meeting_url) order by s.starts_at)
      from public.availability_slots s
      left join public.sessions x on x.slot_id = s.id and x.status <> 'cancelled'
      left join public.students st on st.id = x.student_id
      where s.interviewer_id = v
        and s.starts_at >= (p_from::timestamp at time zone tz)
        and s.starts_at < ((p_from + least(greatest(p_days, 1), 31))::timestamp at time zone tz)), '[]'::jsonb),
    'blocked_days', coalesce((
      select jsonb_agg(o.on_date order by o.on_date) from public.availability_overrides o
      where o.interviewer_id = v and o.blocked and o.on_date >= p_from and o.on_date < p_from + least(greatest(p_days, 1), 31)), '[]'::jsonb)
  );
end $$;
revoke execute on function public.interviewer_week(date, int) from public;
grant execute on function public.interviewer_week(date, int) to authenticated;

-- Booking page: once a month hits the interviewer's limit, that month's times disappear.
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
        and s.starts_at < now() + interval '21 days'
        and (select count(*) from public.sessions x
             where x.interviewer_id = i.id and x.status in ('scheduled', 'completed', 'no_show_student')
               and date_trunc('month', x.scheduled_at at time zone 'Asia/Kolkata')
                 = date_trunc('month', s.starts_at at time zone 'Asia/Kolkata')) < i.max_sessions_per_month
      ), '[]'::jsonb) else '[]'::jsonb end);
end $$;
