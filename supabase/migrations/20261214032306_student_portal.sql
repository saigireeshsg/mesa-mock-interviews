-- Student portal: one call for home, one for "who should I practise with".

create or replace function app.require_student() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := app.my_student_id();
begin
  if v is null then raise exception 'not a student' using errcode = '42501'; end if;
  return v;
end $$;

-- Functions a student is aiming for, read from their target roles.
create or replace function app.student_functions(p_student uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(distinct f), '{}') from public.career_profiles c, unnest(c.target_roles) r,
  lateral (values
    (case when r ~* 'product' then 'Product' end),
    (case when r ~* 'founder|chief of staff' then 'Founder''s Office' end),
    (case when r ~* 'vc|venture|invest' then 'VC' end),
    (case when r ~* 'growth' then 'Growth' end),
    (case when r ~* 'market' then 'Marketing' end),
    (case when r ~* 'strategy|analyst' then 'Strategy' end),
    (case when r ~* 'consult' then 'Consulting' end),
    (case when r ~* 'sales|business development' then 'Sales' end),
    (case when r ~* 'operation|category' then 'Ops' end)) v(f)
  where c.student_id = p_student and f is not null
$$;

create or replace function public.student_home() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := app.require_student(); e public.enrollments;
begin
  select * into e from public.enrollments where student_id = v and status = 'active' order by created_at desc limit 1;
  return jsonb_build_object(
    'student', (select jsonb_build_object('full_name', s.full_name, 'roll_no', s.roll_no, 'email', s.email) from public.students s where s.id = v),
    'career', (select jsonb_build_object('target_roles', c.target_roles, 'target_sectors', c.target_sectors, 'last_company', c.last_company)
               from public.career_profiles c where c.student_id = v),
    'cohort', (select jsonb_build_object('name', c.name, 'program', p.name, 'program_code', p.code,
                 'quota', app.enrollment_quota(e.id), 'used', app.enrollment_mocks_used(e.id),
                 'window_start', c.placement_window_start, 'window_end', c.placement_window_end)
               from public.cohorts c join public.programs p on p.id = c.program_id where c.id = e.cohort_id),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', x.id, 'scheduled_at', x.scheduled_at, 'duration_min', x.duration_min, 'format', x.format, 'status', x.status,
        'meeting_url', x.meeting_url, 'cancel_reason', x.cancel_reason, 'late_cancel', x.late_cancel,
        'interviewer', jsonb_build_object('full_name', i.full_name, 'designation', i.designation, 'organisation', i.organisation,
                         'photo_url', i.photo_url, 'booking_slug', i.booking_slug, 'interview_approach', i.interview_approach),
        'feedback', (select jsonb_build_object('communication', f.communication, 'structure', f.structure, 'role_knowledge', f.role_knowledge,
                       'problem_solving', f.problem_solving, 'self_presentation', f.self_presentation, 'strengths', f.strengths,
                       'top_fixes', f.top_fixes, 'verdict', f.verdict, 'submitted_at', f.submitted_at)
                     from public.feedback f where f.session_id = x.id),
        'rated', exists (select 1 from public.student_ratings r where r.session_id = x.id)
      ) order by x.scheduled_at desc)
      from public.sessions x join public.interviewers i on i.id = x.interviewer_id
      where x.student_id = v), '[]'::jsonb)
  );
end $$;

-- Interviewers a student can book, best fit first, with their next open time.
create or replace function public.student_match() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := app.require_student(); lvl text; want text[];
begin
  select case p.code when 'PGP' then 'pgp' when 'UG' then 'ug_intern' else 'ascend_senior' end into lvl
  from public.enrollments e join public.cohorts c on c.id = e.cohort_id join public.programs p on p.id = c.program_id
  where e.student_id = v and e.status = 'active' order by e.created_at desc limit 1;
  want := app.student_functions(v);
  return coalesce((
    select jsonb_agg(row order by (row->>'fit')::int desc, row->>'next_slot' nulls last)
    from (
      select jsonb_build_object(
        'id', i.id, 'booking_slug', i.booking_slug, 'full_name', i.full_name, 'designation', i.designation,
        'organisation', i.organisation, 'photo_url', i.photo_url, 'headline', i.headline, 'kind', i.kind,
        'functions', i.functions, 'formats', i.formats, 'interview_approach', i.interview_approach,
        'fit', (select count(*) from unnest(i.functions) f where f = any (want)) + case when i.kind = 'coach' then 0 else 0 end,
        'met', (select count(*) from public.sessions x where x.interviewer_id = i.id and x.student_id = v and x.status = 'completed'),
        'next_slot', (select min(s.starts_at) from public.availability_slots s
                      where s.interviewer_id = i.id and s.status = 'open'
                        and s.starts_at > now() + make_interval(hours => i.min_notice_hours) and s.starts_at < now() + interval '21 days'),
        'open_count', (select count(*) from public.availability_slots s
                       where s.interviewer_id = i.id and s.status = 'open'
                         and s.starts_at > now() + make_interval(hours => i.min_notice_hours) and s.starts_at < now() + interval '21 days')
      ) as row
      from public.interviewers i
      where i.status = 'active' and i.consent_at is not null and (lvl is null or lvl = any (i.levels) or cardinality(i.levels) = 0)
    ) t), '[]'::jsonb);
end $$;

revoke execute on function app.require_student(), app.student_functions(uuid) from public;
revoke execute on function public.student_home(), public.student_match() from public;
grant execute on function public.student_home(), public.student_match() to authenticated;
