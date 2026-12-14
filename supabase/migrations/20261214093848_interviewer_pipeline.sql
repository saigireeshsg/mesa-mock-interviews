-- Interviewer Mocks list: each mock's stage, from note-taker to scorecard to the student's rating.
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
      'has_feedback', f.session_id is not null,
      'feedback_at', f.submitted_at, 'feedback_source', f.source,
      'notetaker', s.recall_bot_id is not null,
      'notes', n.status, 'has_draft', n.draft is not null, 'notes_ready_at', n.ready_at,
      'rated', r.session_id is not null) order by s.scheduled_at desc)
    from public.sessions s
    join public.students st on st.id = s.student_id
    join public.enrollments e on e.id = s.enrollment_id
    join public.cohorts c on c.id = e.cohort_id
    join public.programs p on p.id = c.program_id
    left join public.feedback f on f.session_id = s.id
    left join public.mock_notes n on n.session_id = s.id
    left join public.student_ratings r on r.session_id = s.id
    where s.interviewer_id = v_iv and s.status <> 'cancelled'), '[]'::jsonb);
end $$;
