-- R3 and the AC "a student cannot open another student's feedback by changing a URL".
begin;
create extension if not exists pgtap with schema extensions;
select plan(16);

create function pg_temp.login(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), true);
  perform set_config('role', 'authenticated', true);
end $$;

-- fixtures as postgres: a completed session Diya <> Asha with feedback
reset role;
insert into public.sessions (id, interviewer_id, student_id, enrollment_id, format, scheduled_at, status)
select '50000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', s.id, e.id,
       'case', now() - interval '1 day', 'completed'
from public.students s join public.enrollments e on e.student_id = s.id where s.roll_no = 'PGP26002';
insert into public.feedback (session_id, communication, structure, role_knowledge, problem_solving, self_presentation,
                             strengths, top_fixes, verdict)
values ('50000000-0000-0000-0000-000000000001', 3, 2, 3, 3, 4, 'Clear structure', '{Quantify impact}', 'almost');
insert into public.consents (student_id, recording_ok) select id, true from public.students where roll_no = 'PGP26002';

-- student Aarav
select pg_temp.login('00000000-0000-0000-0000-0000000000d1');
select results_eq($$ select roll_no from public.students $$, $$ values ('PGP26001') $$, 'student sees only self');
select is((select count(*)::int from public.feedback), 0, 'student cannot read another student''s feedback');
select is((select count(*)::int from public.feedback where session_id = '50000000-0000-0000-0000-000000000001'), 0,
          'even by guessing the session id');
select is((select count(*)::int from public.consents), 0, 'student cannot read other consents');
select is((select count(*)::int from public.interviewer_commercials), 0, 'student cannot read commercials');
select lives_ok($$ update public.students set phone = '+91 90000 00000' $$, 'student can edit own phone');
select throws_ok($$ update public.students set roll_no = 'HACK' $$, '42501', null, 'student cannot edit roll_no');
select is((select count(*)::int from public.students where phone is not null), 1, 'update touched only own row');
select throws_ok(
  $$ insert into public.sessions (interviewer_id, student_id, enrollment_id, format, scheduled_at)
     values ('40000000-0000-0000-0000-000000000001', app.my_student_id(),
             (select id from public.enrollments limit 1), 'case', now()) $$,
  '42501', null, 'sessions cannot be written directly');

-- student Diya sees her own feedback
select pg_temp.login('00000000-0000-0000-0000-0000000000d2');
select is((select count(*)::int from public.feedback), 1, 'student reads own feedback');

-- interviewer Asha: only students she has a session with
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select results_eq($$ select roll_no from public.students $$, $$ values ('PGP26002') $$, 'interviewer sees only booked students');
select is((select count(*)::int from public.consents), 0, 'interviewers never see consents');
select throws_ok($$ update public.interviewers set is_paid = true $$, '42501', null, 'interviewer cannot mark self paid');

-- paid interviewer Rohan cannot read even his own PAN row
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select is((select count(*)::int from public.interviewer_commercials), 0, 'PAN is admin-only');

-- leadership: read everything, write nothing
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.students), 5, 'leadership reads all students');
select throws_ok($$ insert into public.programs (code, name, type, duration_months) values ('XX', 'X', 'full_time', 6) $$,
                 '42501', null, 'leadership cannot write');

select * from finish();
rollback;
