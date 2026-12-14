-- Mock prep and feedback: what the student wants from a mock, the interviewer's prep view,
-- and raw notes / dictation kept with the scored feedback.

alter table public.sessions
  add column student_focus text check (length(student_focus) <= 500),
  add column student_questions text check (length(student_questions) <= 1500);

alter table public.feedback
  add column raw_notes text check (length(raw_notes) <= 20000),
  add column source text not null default 'typed' check (source in ('typed', 'dictation'));

-- Student sets or edits what they want from an upcoming mock.
create or replace function public.set_session_prep(p_session uuid, p_focus text, p_questions text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform app.require_student();
  update public.sessions
     set student_focus = nullif(trim(p_focus), ''), student_questions = nullif(trim(p_questions), '')
   where id = p_session and student_id = app.my_student_id() and status = 'scheduled';
  if not found then raise exception 'You can only edit your own upcoming mocks' using errcode = '42501'; end if;
end $$;

-- Interviewer's list of their mocks.
create or replace function public.interviewer_sessions()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_iv uuid := app.my_interviewer_id();
begin
  if v_iv is null then raise exception 'not an interviewer' using errcode = '42501'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id, 'scheduled_at', s.scheduled_at, 'duration_min', s.duration_min, 'format', s.format,
      'status', s.status, 'meeting_url', s.meeting_url, 'student_focus', s.student_focus,
      'student', jsonb_build_object('full_name', st.full_name, 'program', p.code, 'cohort', c.name),
      'has_feedback', f.session_id is not null) order by s.scheduled_at desc)
    from public.sessions s
    join public.students st on st.id = s.student_id
    join public.enrollments e on e.id = s.enrollment_id
    join public.cohorts c on c.id = e.cohort_id
    join public.programs p on p.id = c.program_id
    left join public.feedback f on f.session_id = s.id
    where s.interviewer_id = v_iv and s.status <> 'cancelled'), '[]'::jsonb);
end $$;

-- Everything an interviewer needs before and after one mock.
-- Earlier interviewers' fixes are shown only if the student agreed to share feedback.
create or replace function public.interviewer_session(p_session uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v public.sessions; v_share boolean;
begin
  select * into v from public.sessions where id = p_session;
  if v.id is null or not coalesce(v.interviewer_id = app.my_interviewer_id() or app.is_staff(), false) then
    raise exception 'not your mock' using errcode = '42501';
  end if;
  select coalesce(share_feedback_ok, false) into v_share from public.consents where student_id = v.student_id;
  return (
    select jsonb_build_object(
      'id', v.id, 'scheduled_at', v.scheduled_at, 'duration_min', v.duration_min, 'format', v.format,
      'status', v.status, 'meeting_url', v.meeting_url,
      'student_focus', v.student_focus, 'student_questions', v.student_questions,
      'student', jsonb_build_object('id', st.id, 'full_name', st.full_name, 'roll_no', st.roll_no, 'linkedin_url', st.linkedin_url,
        'program', p.name, 'cohort', c.name, 'term', e.current_term),
      'career', (select jsonb_build_object('target_roles', cp.target_roles, 'target_sectors', cp.target_sectors,
        'work_experience_months', cp.work_experience_months, 'last_company', cp.last_company, 'resume_path', cp.resume_path)
        from public.career_profiles cp where cp.student_id = st.id),
      'mocks_done', (select count(*) from public.sessions x where x.student_id = st.id and x.status = 'completed' and x.scheduled_at < v.scheduled_at),
      'history_shared', coalesce(v_share, false),
      'history', case when coalesce(v_share, false) then coalesce((
        select jsonb_agg(jsonb_build_object('scheduled_at', x.scheduled_at, 'format', x.format, 'verdict', f.verdict,
          'top_fixes', f.top_fixes, 'avg', round((f.communication + f.structure + f.role_knowledge + f.problem_solving + f.self_presentation) / 5.0, 1))
          order by x.scheduled_at desc)
        from public.sessions x join public.feedback f on f.session_id = x.id
        where x.student_id = st.id and x.id <> v.id and x.scheduled_at < v.scheduled_at), '[]'::jsonb) else '[]'::jsonb end,
      'feedback', (select to_jsonb(f) - 'submitted_by' from public.feedback f where f.session_id = v.id)
    )
    from public.students st
    join public.enrollments e on e.id = v.enrollment_id
    join public.cohorts c on c.id = e.cohort_id
    join public.programs p on p.id = c.program_id
    where st.id = v.student_id);
end $$;

revoke all on function public.set_session_prep(uuid, text, text), public.interviewer_sessions(), public.interviewer_session(uuid) from public, anon;
grant execute on function public.set_session_prep(uuid, text, text), public.interviewer_sessions(), public.interviewer_session(uuid) to authenticated;
