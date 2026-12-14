-- Instant mocks for testing: a student can start a 15-minute mock with an interviewer who allows it, right now.
alter table public.interviewers add column if not exists instant_ok boolean not null default false;
update public.interviewers set instant_ok = true where id = '4169d31c-87fc-4965-a706-a74f2b69f596'; -- Sai Gireesh (test interviewer)

create or replace function public.instant_session(p_interviewer uuid, p_format text default null)
returns public.sessions language plpgsql security definer set search_path = '' as $$
declare
  v_student uuid := app.my_student_id();
  v_iv public.interviewers;
  v_enr public.enrollments;
  v_start timestamptz := date_trunc('minute', now());
  v_end timestamptz := date_trunc('minute', now()) + interval '15 minutes';
  v_slot uuid;
  v_sess public.sessions;
begin
  if v_student is null then raise exception 'only students can start an instant mock' using errcode = '42501'; end if;
  select * into v_iv from public.interviewers where id = p_interviewer;
  if v_iv.id is null or not v_iv.instant_ok or v_iv.status <> 'active' then
    raise exception 'this interviewer does not take instant mocks' using errcode = 'P0001';
  end if;
  select * into v_enr from public.enrollments where student_id = v_student and status = 'active';
  if v_enr.id is null then raise exception 'student has no active enrollment' using errcode = 'P0001'; end if;
  if exists (select 1 from public.sessions s where s.interviewer_id = v_iv.id and s.status = 'scheduled'
             and tstzrange(s.scheduled_at, s.scheduled_at + make_interval(mins => s.duration_min)) && tstzrange(v_start, v_end)) then
    raise exception 'they are in another mock right now. Try again in a few minutes' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.sessions s where s.student_id = v_student and s.status = 'scheduled'
             and tstzrange(s.scheduled_at, s.scheduled_at + make_interval(mins => s.duration_min)) && tstzrange(v_start, v_end)) then
    raise exception 'you already have a mock at this time' using errcode = 'P0001';
  end if;
  -- Make room: open times overlapping the next 15 minutes are withdrawn.
  update public.availability_slots set status = 'withdrawn'
   where interviewer_id = v_iv.id and status = 'open' and tstzrange(starts_at, ends_at) && tstzrange(v_start, v_end);
  insert into public.availability_slots (interviewer_id, starts_at, ends_at, status)
  values (v_iv.id, v_start, v_end, 'booked') returning id into v_slot;
  insert into public.sessions (slot_id, interviewer_id, student_id, enrollment_id, format, scheduled_at, duration_min, mode, quota_override, booked_by)
  values (v_slot, v_iv.id, v_student, v_enr.id,
          coalesce(nullif(btrim(p_format), ''), v_iv.formats[1], 'behavioural'), v_start, 15, 'online', true, auth.uid())
  returning * into v_sess;
  return v_sess;
end $$;
revoke all on function public.instant_session(uuid, text) from public, anon;
grant execute on function public.instant_session(uuid, text) to authenticated;
