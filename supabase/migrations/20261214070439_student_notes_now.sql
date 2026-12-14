-- Students get the transcript and summary as soon as they are ready; the AI analysis still waits for the interviewer (or 24 hours).
create or replace function public.student_notes()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_st uuid := app.require_student();
begin
  return coalesce((
    select jsonb_object_agg(n.session_id, jsonb_build_object(
      'status', n.status, 'summary', n.summary, 'transcript', n.transcript, 'ready_at', n.ready_at, 'approved_at', n.approved_at,
      'analysis', case when n.approved_at is not null or n.ready_at < now() - interval '24 hours' then n.analysis end))
    from public.mock_notes n join public.sessions s on s.id = n.session_id
    where s.student_id = v_st and n.status = 'ready'), '{}'::jsonb);
end $$;
