-- Demo data is flagged so it can be removed in one call: select app.wipe_demo();
alter table public.cohorts      add column if not exists is_demo boolean not null default false;
alter table public.students     add column if not exists is_demo boolean not null default false;
alter table public.interviewers add column if not exists is_demo boolean not null default false;

create or replace function app.wipe_demo() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s int; st int; iv int; c int;
begin
  -- Free any real interviewer's slot that a demo booking was holding.
  update public.availability_slots a set status = 'open'
  from public.sessions x join public.students p on p.id = x.student_id
  where x.slot_id = a.id and p.is_demo and a.status = 'booked'
    and not exists (select 1 from public.interviewers i where i.id = a.interviewer_id and i.is_demo);
  delete from public.sessions x
  where x.student_id in (select id from public.students where is_demo)
     or x.interviewer_id in (select id from public.interviewers where is_demo);
  get diagnostics s = row_count;
  delete from public.students where is_demo;      get diagnostics st = row_count;
  delete from public.interviewers where is_demo;  get diagnostics iv = row_count;
  delete from public.cohorts where is_demo;       get diagnostics c = row_count;
  return jsonb_build_object('sessions', s, 'students', st, 'interviewers', iv, 'cohorts', c);
end $$;
revoke execute on function app.wipe_demo() from public;
