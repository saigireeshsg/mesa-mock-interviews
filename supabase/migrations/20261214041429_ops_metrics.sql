-- Placement ops + metrics: Today queue, all mocks, students, insights (NSM tree), interviewer demand, reschedule.

-- A late cancel uses up a mock, as the student UI has always said.
create or replace function app.enrollment_mocks_used(p_enrollment uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.sessions s
  where s.enrollment_id = p_enrollment
    and (s.status in ('scheduled', 'completed', 'no_show_student') or (s.status = 'cancelled' and s.late_cancel))
$$;

-- NSM and L1 drivers for a window. Useful mock = held, feedback within 24h of its end, rated useful 4+.
create or replace function app.metrics(p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  with s as (
    select x.*, f.submitted_at as fb_at, r.usefulness
    from public.sessions x
    left join public.feedback f on f.session_id = x.id
    left join public.student_ratings r on r.session_id = x.id
    where x.scheduled_at >= p_from and x.scheduled_at < p_to and x.scheduled_at < now()
  ), k as (
    select
      count(*) filter (where status <> 'cancelled' or late_cancel) as booked,
      count(*) filter (where status = 'completed') as held,
      count(*) filter (where status in ('completed', 'no_show_student', 'no_show_interviewer')) as due,
      count(*) filter (where status = 'completed' and fb_at <= scheduled_at + make_interval(mins => duration_min) + interval '24 hours') as ontime,
      count(*) filter (where usefulness is not null) as rated,
      count(*) filter (where usefulness >= 4) as rated_useful,
      count(*) filter (where status = 'completed' and usefulness >= 4
                       and fb_at <= scheduled_at + make_interval(mins => duration_min) + interval '24 hours') as useful
    from s)
  select jsonb_build_object('useful', useful, 'booked', booked, 'held', held,
    'show_rate', case when due > 0 then round(100.0 * held / due) end,
    'ontime_rate', case when held > 0 then round(100.0 * ontime / held) end,
    'useful_rate', case when rated > 0 then round(100.0 * rated_useful / rated) end)
  from k
$$;

create or replace function public.admin_today() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_staff();
  return jsonb_build_object(
    'week', app.metrics(now() - interval '7 days', now()),
    'last_week', app.metrics(now() - interval '14 days', now() - interval '7 days'),
    'feedback_overdue', coalesce((select jsonb_agg(j order by j->>'scheduled_at') from (
      select jsonb_build_object('id', x.id, 'scheduled_at', x.scheduled_at, 'student', st.full_name, 'interviewer', iv.full_name,
        'hours', floor(extract(epoch from now() - (x.scheduled_at + make_interval(mins => x.duration_min))) / 3600)) j
      from public.sessions x join public.students st on st.id = x.student_id join public.interviewers iv on iv.id = x.interviewer_id
      where x.status in ('scheduled', 'completed') and x.scheduled_at + make_interval(mins => x.duration_min) + interval '24 hours' < now()
        and not exists (select 1 from public.feedback f where f.session_id = x.id)
      order by x.scheduled_at limit 20) q), '[]'),
    'awaiting', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'full_name', i.full_name, 'status', i.status, 'since', i.updated_at) order by i.updated_at)
      from public.interviewers i where i.status in ('invited', 'profile_complete', 'pending_approval')), '[]'),
    'no_slots', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'full_name', i.full_name) order by i.full_name)
      from public.interviewers i where i.status = 'active'
        and not exists (select 1 from public.availability_slots a where a.interviewer_id = i.id and a.status = 'open'
                        and a.starts_at > now() and a.starts_at < now() + interval '14 days')), '[]'),
    'idle_count', (select count(*) from public.enrollments e where e.status = 'active' and e.placement_status <> 'opted_out'
        and not exists (select 1 from public.sessions x where x.student_id = e.student_id
                        and (x.status = 'scheduled' and x.scheduled_at > now() or x.scheduled_at > now() - interval '30 days' and x.status <> 'cancelled'))),
    'idle', coalesce((select jsonb_agg(j) from (
      select jsonb_build_object('id', st.id, 'full_name', st.full_name, 'cohort', c.name,
        'last_at', (select max(x.scheduled_at) from public.sessions x where x.student_id = st.id and x.status = 'completed')) j
      from public.enrollments e join public.students st on st.id = e.student_id join public.cohorts c on c.id = e.cohort_id
      where e.status = 'active' and e.placement_status <> 'opted_out'
        and not exists (select 1 from public.sessions x where x.student_id = e.student_id
                        and (x.status = 'scheduled' and x.scheduled_at > now() or x.scheduled_at > now() - interval '30 days' and x.status <> 'cancelled'))
      order by st.full_name limit 8) q), '[]'),
    'today', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'scheduled_at', x.scheduled_at, 'student', st.full_name,
        'interviewer', iv.full_name, 'meeting_url', x.meeting_url) order by x.scheduled_at)
      from public.sessions x join public.students st on st.id = x.student_id join public.interviewers iv on iv.id = x.interviewer_id
      where x.status = 'scheduled' and (x.scheduled_at at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date), '[]')
  );
end $$;

-- Every mock with what its lifecycle rail needs.
create or replace function public.admin_mocks(p_tab text default 'upcoming') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_staff();
  return coalesce((select jsonb_agg(j) from (
    select jsonb_build_object('id', x.id, 'scheduled_at', x.scheduled_at, 'duration_min', x.duration_min, 'format', x.format,
      'status', x.status, 'meeting_url', x.meeting_url, 'has_focus', x.student_focus is not null,
      'student', st.full_name, 'cohort', c.name, 'interviewer', iv.full_name,
      'notes', n.status, 'has_feedback', f.session_id is not null, 'rated', r.session_id is not null, 'verdict', f.verdict) j
    from public.sessions x
    join public.students st on st.id = x.student_id
    join public.enrollments e on e.id = x.enrollment_id join public.cohorts c on c.id = e.cohort_id
    join public.interviewers iv on iv.id = x.interviewer_id
    left join public.feedback f on f.session_id = x.id
    left join public.student_ratings r on r.session_id = x.id
    left join public.mock_notes n on n.session_id = x.id
    where case p_tab
      when 'upcoming' then x.status = 'scheduled' and x.scheduled_at + make_interval(mins => x.duration_min) > now()
      when 'feedback' then x.status in ('scheduled', 'completed') and x.scheduled_at + make_interval(mins => x.duration_min) <= now() and f.session_id is null
      when 'done' then f.session_id is not null or x.status in ('no_show_student', 'no_show_interviewer')
      else x.status = 'cancelled' end
    order by case when p_tab = 'upcoming' then extract(epoch from x.scheduled_at) else -extract(epoch from x.scheduled_at) end
    limit 300) q), '[]');
end $$;

create or replace function public.admin_students() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_staff();
  return coalesce((select jsonb_agg(j order by j->>'cohort', j->>'full_name') from (
    select jsonb_build_object('id', st.id, 'full_name', st.full_name, 'roll_no', st.roll_no, 'cohort', c.name, 'program', p.code,
      'signed_in', st.user_id is not null, 'resume', cp.resume_path is not null, 'roles', coalesce(cp.target_roles, '{}'),
      'quota', app.enrollment_quota(e.id), 'used', app.enrollment_mocks_used(e.id),
      'done', (select count(*) from public.sessions x where x.student_id = st.id and x.status = 'completed'),
      'upcoming', (select min(x.scheduled_at) from public.sessions x where x.student_id = st.id and x.status = 'scheduled' and x.scheduled_at > now()),
      'last_at', (select max(x.scheduled_at) from public.sessions x where x.student_id = st.id and x.status = 'completed'),
      'verdicts', coalesce((select jsonb_agg(f.verdict order by x.scheduled_at) from public.sessions x join public.feedback f on f.session_id = x.id
                   where x.student_id = st.id), '[]')) j
    from public.enrollments e join public.students st on st.id = e.student_id
    join public.cohorts c on c.id = e.cohort_id join public.programs p on p.id = c.program_id
    left join public.career_profiles cp on cp.student_id = st.id
    where e.status = 'active') q), '[]');
end $$;

-- NSM by week for 8 weeks, plus the L2 inputs over the last 30 days.
create or replace function public.admin_insights() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare w date := date_trunc('week', now() at time zone 'Asia/Kolkata')::date;
begin
  perform app.require_staff();
  return jsonb_build_object(
    'weeks', (select jsonb_agg(jsonb_build_object('week', d, 'm', app.metrics(d::timestamp at time zone 'Asia/Kolkata', (d + 7)::timestamp at time zone 'Asia/Kolkata')) order by d)
              from generate_series(w - 49, w, interval '7 days') g(t), lateral (select g.t::date d) z),
    'l2', jsonb_build_object(
      'open_slots_14d', (select count(*) from public.availability_slots a join public.interviewers i on i.id = a.interviewer_id
                         where i.status = 'active' and a.status = 'open' and a.starts_at > now() and a.starts_at < now() + interval '14 days'),
      'active_students', (select count(*) from public.enrollments e where e.status = 'active' and e.placement_status <> 'opted_out'),
      'booked_30d', (select count(distinct x.student_id) from public.sessions x where x.created_at > now() - interval '30 days' and x.status <> 'cancelled'),
      'late_cancels_30d', (select count(*) from public.sessions x where x.status = 'cancelled' and x.late_cancel and x.scheduled_at > now() - interval '30 days'),
      'student_no_shows_30d', (select count(*) from public.sessions x where x.status = 'no_show_student' and x.scheduled_at > now() - interval '30 days'),
      'interviewer_no_shows_30d', (select count(*) from public.sessions x where x.status = 'no_show_interviewer' and x.scheduled_at > now() - interval '30 days'),
      'median_hours_to_feedback', (select round((percentile_cont(0.5) within group (order by extract(epoch from f.submitted_at - x.scheduled_at) / 3600))::numeric, 1)
                                   from public.sessions x join public.feedback f on f.session_id = x.id where x.scheduled_at > now() - interval '30 days'),
      'notes_ready_30d', (select count(*) from public.mock_notes n join public.sessions x on x.id = n.session_id where n.status = 'ready' and x.scheduled_at > now() - interval '30 days'),
      'held_30d', (select count(*) from public.sessions x where x.status = 'completed' and x.scheduled_at > now() - interval '30 days'),
      'avg_useful', (select round(avg(r.usefulness), 1) from public.student_ratings r join public.sessions x on x.id = r.session_id where x.scheduled_at > now() - interval '30 days'),
      'ready_share', (select round(100.0 * count(*) filter (where lv = 'ready') / nullif(count(*), 0)) from (
          select (select f.verdict from public.sessions x join public.feedback f on f.session_id = x.id where x.student_id = e.student_id order by x.scheduled_at desc limit 1) lv
          from public.enrollments e where e.status = 'active' and e.placement_status <> 'opted_out') v)
    ));
end $$;

-- What students want from this interviewer, for the Hours page.
create or replace function public.interviewer_demand() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_iv public.interviewers;
begin
  select * into v_iv from public.interviewers where id = app.my_interviewer_id();
  if v_iv.id is null then raise exception 'not an interviewer' using errcode = '42501'; end if;
  return jsonb_build_object(
    'open_14d', (select count(*) from public.availability_slots a where a.interviewer_id = v_iv.id and a.status = 'open' and a.starts_at > now() and a.starts_at < now() + interval '14 days'),
    'booked_14d', (select count(*) from public.sessions x where x.interviewer_id = v_iv.id and x.status = 'scheduled' and x.scheduled_at > now() and x.scheduled_at < now() + interval '14 days'),
    'waiting', (select count(*) from public.enrollments e join public.cohorts c on c.id = e.cohort_id join public.programs p on p.id = c.program_id
                where e.status = 'active' and e.placement_status <> 'opted_out'
                  and (cardinality(v_iv.levels) = 0 or (case p.code when 'PGP' then 'pgp' when 'UG' then 'ug_intern' else 'ascend_senior' end) = any (v_iv.levels))
                  and app.enrollment_mocks_used(e.id) < app.enrollment_quota(e.id)
                  and not exists (select 1 from public.sessions x where x.student_id = e.student_id and x.status = 'scheduled' and x.scheduled_at > now())));
end $$;

-- Move a mock to another open time with the same interviewer. Free if more than 12 hours ahead.
create or replace function public.reschedule_session(p_session uuid, p_slot uuid) returns public.sessions
language plpgsql security definer set search_path = '' as $$
declare v public.sessions; v_new public.sessions; v_slot_iv uuid;
begin
  select * into v from public.sessions where id = p_session;
  if v.id is null or not coalesce(app.is_admin() or v.student_id = app.my_student_id(), false) then
    raise exception 'not your mock' using errcode = '42501';
  end if;
  if v.status <> 'scheduled' then raise exception 'Only booked mocks can be moved' using errcode = 'P0001'; end if;
  if v.scheduled_at - now() < interval '12 hours' then
    raise exception 'Less than 12 hours to go. Cancel instead, or ask the interviewer' using errcode = 'P0001';
  end if;
  select interviewer_id into v_slot_iv from public.availability_slots where id = p_slot;
  if v_slot_iv is distinct from v.interviewer_id then raise exception 'Pick a time with the same interviewer' using errcode = 'P0001'; end if;
  perform public.cancel_session(v.id, 'Rescheduled');
  v_new := public.book_session(p_slot, v.student_id, v.format, v.quota_override);
  update public.sessions set student_focus = v.student_focus, student_questions = v.student_questions,
         meeting_url = v.meeting_url, calendar_event_id = v.calendar_event_id, calendar_owner = v.calendar_owner
   where id = v_new.id returning * into v_new;
  update public.sessions set calendar_event_id = null where id = v.id;
  return v_new;
end $$;

revoke all on function public.admin_today(), public.admin_mocks(text), public.admin_students(), public.admin_insights(),
  public.interviewer_demand(), public.reschedule_session(uuid, uuid) from public, anon;
grant execute on function public.admin_today(), public.admin_mocks(text), public.admin_students(), public.admin_insights(),
  public.interviewer_demand(), public.reschedule_session(uuid, uuid) to authenticated;
revoke execute on function app.metrics(timestamptz, timestamptz) from public;
