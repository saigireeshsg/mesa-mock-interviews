begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

create function pg_temp.login(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), true);
  perform set_config('role', 'authenticated', true);
end $$;

reset role;
insert into public.sessions (id, interviewer_id, student_id, enrollment_id, format, scheduled_at, status)
select '50000000-0000-0000-0000-0000000000b1', '40000000-0000-0000-0000-000000000001', s.id, e.id, 'case', now() - interval '2 hours', 'completed'
from public.students s join public.enrollments e on e.student_id = s.id where s.roll_no = 'PGP26001';
insert into public.mock_notes (session_id, status, analysis, ready_at) values ('50000000-0000-0000-0000-0000000000b1', 'ready', '{"fix_next":["x"]}', now());

select pg_temp.login('00000000-0000-0000-0000-0000000000d1');
select is(public.student_notes() #> '{50000000-0000-0000-0000-0000000000b1,analysis}', 'null'::jsonb, 'student gets the notes at once but not the AI analysis before the interviewer approves');
select is((select count(*)::int from public.mock_notes), 0, 'student cannot read notes directly');

reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select lives_ok($$ select public.approve_notes('50000000-0000-0000-0000-0000000000b1') $$, 'interviewer approves');

reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000d1');
select is(public.student_notes() #> '{50000000-0000-0000-0000-0000000000b1,analysis,fix_next,0}', '"x"'::jsonb, 'student sees the analysis once approved');

select * from finish();
rollback;
