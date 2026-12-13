-- R15-R25: booking rules, outcomes, feedback, payable rule and payout export.
begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

create function pg_temp.login(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), true);
  perform set_config('role', 'authenticated', true);
end $$;

create temp table ids as
select
  (select id from public.students where roll_no = 'PGP26001') as aarav,
  (select id from public.students where roll_no = 'PGP26002') as diya,
  (select id from public.students where roll_no = 'PGP26003') as kabir,
  (select id from public.availability_slots where interviewer_id = '40000000-0000-0000-0000-000000000002'
     order by starts_at limit 1) as rohan_slot1,
  (select id from public.availability_slots where interviewer_id = '40000000-0000-0000-0000-000000000002'
     order by starts_at offset 1 limit 1) as rohan_slot2,
  (select id from public.availability_slots where interviewer_id = '40000000-0000-0000-0000-000000000001'
     order by starts_at offset 1 limit 1) as asha_slot1,
  (select id from public.availability_slots where interviewer_id = '40000000-0000-0000-0000-000000000001'
     order by starts_at offset 2 limit 1) as asha_slot3;
grant select on ids to authenticated;
create temp table out (k text primary key, id uuid);
grant all on out to authenticated;

-- admin books Aarav with paid founder Rohan for a case interview
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
insert into out select 'paid', (public.book_session((select rohan_slot1 from ids), (select aarav from ids), 'case')).id;
select results_eq(
  $$ select is_paid, rate_amount, currency::text from public.sessions where id = (select id from out where k = 'paid') $$,
  $$ values (true, 3000.00::numeric(10,2), 'INR') $$,
  'paid session snapshots the format rate');
select is((select status::text from public.availability_slots where id = (select rohan_slot1 from ids)), 'booked', 'slot is booked');
select throws_ok($$ select public.book_session((select rohan_slot1 from ids), (select diya from ids), 'case') $$,
                 'P0001', 'slot is not open', 'a slot cannot be double-booked');
select throws_ok($$ select public.book_session((select rohan_slot2 from ids), (select aarav from ids), 'guesstimate') $$,
                 'P0001', 'interviewer does not take format guesstimate', 'format must match the interviewer');

-- students book only for themselves
select pg_temp.login('00000000-0000-0000-0000-0000000000d1');
select throws_ok($$ select public.book_session((select asha_slot1 from ids), (select diya from ids), 'case') $$,
                 '42501', null, 'student cannot book for someone else');
select lives_ok($$ insert into out select 'self', (public.book_session((select asha_slot1 from ids), (select aarav from ids), 'behavioural')).id $$,
                'student can self-book');
select throws_ok($$ select public.book_session((select asha_slot3 from ids), (select aarav from ids), 'case', true) $$,
                 '42501', 'only admins can override quota', 'students cannot override quota');

-- quota and opt-out
reset role;
update public.cohorts set mock_quota = 2 where name = 'PGP 2026-27';
update public.enrollments set placement_status = 'opted_out', opted_out_reason = 'Family business'
 where student_id = (select kabir from ids);
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ select public.book_session((select asha_slot3 from ids), (select aarav from ids), 'case') $$,
                 'P0001', 'mock quota exhausted', 'quota blocks a third booking');
select lives_ok($$ select public.book_session((select asha_slot3 from ids), (select aarav from ids), 'case', true) $$,
                'admin can override quota');
select throws_ok($$ select public.book_session((select rohan_slot2 from ids), (select kabir from ids), 'case') $$,
                 'P0001', 'student has opted out of placements', 'opted-out students cannot be booked');

-- outcome: not before the session starts
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select throws_ok($$ select public.mark_session((select id from out where k = 'paid'), 'completed') $$,
                 'P0001', 'session has not started yet', 'cannot complete a future session');
reset role;
update public.sessions set scheduled_at = date_trunc('month', now()) + interval '1 hour'
 where id = (select id from out where k = 'paid');
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select lives_ok($$ select public.mark_session((select id from out where k = 'paid'), 'completed') $$, 'interviewer marks completed');

-- payable rule: completed is not enough, feedback must exist
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.payable_sessions), 0, 'no feedback, not payable');

select pg_temp.login('00000000-0000-0000-0000-0000000000c1');  -- Asha is not this session's interviewer
select throws_ok(
  $$ insert into public.feedback (session_id, communication, structure, role_knowledge, problem_solving, self_presentation,
                                  strengths, top_fixes, verdict, submitted_by)
     values ((select id from out where k = 'paid'), 3, 3, 3, 3, 3, 'x', '{y}', 'ready', auth.uid()) $$,
  '42501', null, 'only the session''s interviewer can submit feedback');

select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select throws_ok(
  $$ insert into public.feedback (session_id, communication, structure, role_knowledge, problem_solving, self_presentation,
                                  strengths, top_fixes, verdict, submitted_by)
     values ((select id from out where k = 'paid'), 3, 3, 3, 3, 3, 'x', '{a,b,c,d}', 'ready', auth.uid()) $$,
  '23514', null, 'at most 3 fixes');
select lives_ok(
  $$ insert into public.feedback (session_id, communication, structure, role_knowledge, problem_solving, self_presentation,
                                  strengths, top_fixes, verdict, submitted_by)
     values ((select id from out where k = 'paid'), 3, 4, 2, 3, 3, 'Sharp market sizing', '{Slow down,Summarise first}', 'almost', auth.uid()) $$,
  'interviewer submits rubric');

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select results_eq(
  $$ select full_name, pan, sessions, gross from public.payout_export(now()::date) $$,
  $$ values ('Rohan Gupta', 'ABCDE1234F', 1, 3000.00::numeric) $$,
  'payout export lists the payable session with PAN');

select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$ select * from public.payout_export(now()::date) $$, '42501', 'admin only', 'leadership cannot export payouts');

-- late cancel: within 12h of start
reset role;
update public.sessions set scheduled_at = now() + interval '2 hours' where id = (select id from out where k = 'self');
select pg_temp.login('00000000-0000-0000-0000-0000000000d1');
select is((public.cancel_session((select id from out where k = 'self'), 'Clashes with class')).late_cancel, true,
          'cancelling inside 12h is a late cancel');
select is((select status::text from public.availability_slots where id = (select asha_slot1 from ids)), 'open',
          'cancelled future slot reopens');

select * from finish();
rollback;
