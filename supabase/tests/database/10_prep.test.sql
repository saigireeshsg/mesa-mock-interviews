begin;
create extension if not exists pgtap with schema extensions;
select plan(7);

create function pg_temp.login(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), true);
  perform set_config('role', 'authenticated', true);
end $$;

reset role;
-- an upcoming mock Aarav <> Asha, and a past one with feedback that Aarav has not agreed to share
insert into public.sessions (id, interviewer_id, student_id, enrollment_id, format, scheduled_at, status)
select x.id::uuid, '40000000-0000-0000-0000-000000000001', s.id, e.id, 'case', x.at, x.st::public.session_status
from public.students s join public.enrollments e on e.student_id = s.id,
  (values ('50000000-0000-0000-0000-0000000000a1', now() + interval '2 days', 'scheduled'),
          ('50000000-0000-0000-0000-0000000000a2', now() - interval '5 days', 'completed')) x(id, at, st)
where s.roll_no = 'PGP26001';
insert into public.feedback (session_id, communication, structure, role_knowledge, problem_solving, self_presentation, strengths, top_fixes, verdict)
values ('50000000-0000-0000-0000-0000000000a2', 2, 2, 3, 2, 3, 'Calm', '{Lead with the answer}', 'not_ready');

select pg_temp.login('00000000-0000-0000-0000-0000000000d1');
select lives_ok($$ select public.set_session_prep('50000000-0000-0000-0000-0000000000a1', 'Product sense', 'How do I size a market fast?') $$, 'student adds what they want from the mock');
select throws_ok($$ select public.set_session_prep('50000000-0000-0000-0000-0000000000a2', 'x', 'y') $$, '42501', null, 'past mocks cannot be edited');

reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is(public.interviewer_session('50000000-0000-0000-0000-0000000000a1')->>'student_focus', 'Product sense', 'interviewer sees the student''s focus');
select is(jsonb_array_length(public.interviewer_session('50000000-0000-0000-0000-0000000000a1')->'history'), 0, 'past feedback hidden without consent');
select ok(jsonb_array_length(public.interviewer_sessions()) >= 2, 'interviewer lists their mocks');

reset role;
insert into public.consents (student_id, share_feedback_ok) select id, true from public.students where roll_no = 'PGP26001'
  on conflict (student_id) do update set share_feedback_ok = true;
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is(jsonb_array_length(public.interviewer_session('50000000-0000-0000-0000-0000000000a1')->'history'), 1, 'past fixes shown once the student agrees');

reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000d2');
select throws_ok($$ select public.interviewer_session('50000000-0000-0000-0000-0000000000a1') $$, '42501', null, 'other students cannot open the prep view');

select * from finish();
rollback;
