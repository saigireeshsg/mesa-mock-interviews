begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

-- the connector's door is server-only
select ok(not has_function_privilege('authenticated', 'public.mcp_rpc(uuid, text, jsonb, boolean)', 'execute'), 'signed-in users cannot call the connector door');

insert into public.availability_slots (id, interviewer_id, starts_at, ends_at)
values ('60000000-0000-0000-0000-0000000000f1', '40000000-0000-0000-0000-000000000001', now() + interval '3 days', now() + interval '3 days 45 minutes'),
       ('60000000-0000-0000-0000-0000000000f2', '40000000-0000-0000-0000-000000000001', now() + interval '4 days', now() + interval '4 days 45 minutes');
create temp table k (name text primary key, v text);
insert into k select 'student', id::text from public.students where user_id = '00000000-0000-0000-0000-0000000000d1';
create function pg_temp.claude(p_fn text, p_args jsonb, p_dry boolean default false) returns jsonb language sql as $$
  select public.mcp_rpc('00000000-0000-0000-0000-0000000000a1', p_fn, p_args, p_dry) $$;
create function pg_temp.book() returns jsonb language sql as $$
  select pg_temp.claude('book_session', jsonb_build_object('p_slot', '60000000-0000-0000-0000-0000000000f1',
    'p_student', (select v from k where name = 'student'), 'p_format', 'case')) $$;
create function pg_temp.last_change() returns bigint language sql as $$
  select max(change_id) from public.audit_log where source = 'claude' and undo_of is null $$;

select throws_ok($$ select public.mcp_rpc('00000000-0000-0000-0000-0000000000d1', 'admin_today', '{}') $$, '42501', null, 'students cannot use the connector');
select throws_ok($$ select pg_temp.claude('payout_export', '{}') $$, '22023', null, 'only listed actions run');

select ok(jsonb_array_length(pg_temp.claude('book_session', jsonb_build_object('p_slot', '60000000-0000-0000-0000-0000000000f1',
  'p_student', (select v from k where name = 'student'), 'p_format', 'case'), true)->'would_change') > 0, 'dry run shows what would change');
select is((select count(*)::int from public.sessions), 0, 'dry run leaves nothing behind');

insert into k select 'mock', pg_temp.book()->'result'->>'id';
select is((select source from public.audit_log where change_id = pg_temp.last_change() limit 1), 'claude', 'writes are tagged as Claude');

select pg_temp.claude('cancel_session', jsonb_build_object('p_session', (select v from k where name = 'mock'), 'p_reason', 'test'));
insert into k values ('cancel', pg_temp.last_change()::text);
select pg_temp.claude('mcp_undo', jsonb_build_object('p_change', (select v from k where name = 'cancel')));
select is((select status::text from public.sessions where id = (select v from k where name = 'mock')::uuid), 'scheduled', 'undo brings a cancelled mock back');
select is((select status::text from public.availability_slots where id = '60000000-0000-0000-0000-0000000000f1'), 'booked', 'and books its time again');
select throws_ok($$ select pg_temp.claude('mcp_undo', jsonb_build_object('p_change', (select v from k where name = 'cancel'))) $$, 'P0001', null, 'a change is undone once');

select pg_temp.claude('reschedule_session', jsonb_build_object('p_session', (select v from k where name = 'mock'), 'p_slot', '60000000-0000-0000-0000-0000000000f2'));
select pg_temp.claude('mcp_undo', jsonb_build_object('p_change', pg_temp.last_change()));
select is((select status::text from public.sessions where id = (select v from k where name = 'mock')::uuid), 'scheduled', 'undoing a move restores the original booking');
select is((select status::text from public.availability_slots where id = '60000000-0000-0000-0000-0000000000f2'), 'open', 'and frees the time it moved to');

select ok((select bool_or((c->>'undone')::boolean) from jsonb_array_elements(pg_temp.claude('mcp_changes', '{"p_limit": 10}')) c), 'history shows which changes were undone');
select ok(pg_temp.claude('mcp_add_interviewer', '{"p_full_name": "Neha Kapoor", "p_email": "neha@example.com"}')->'result' ? 'onboarding_token', 'adding an interviewer returns an onboarding link');
select ok((pg_temp.claude('mcp_practice', '{}')->'totals'->>'students')::int > 0, 'who is practising covers active students');
insert into public.feedback (session_id, communication, structure, role_knowledge, problem_solving, self_presentation, strengths, top_fixes, verdict)
values ((select v from k where name = 'mock')::uuid, 3, 4, 3, 3, 4, 'clear', '{"numbers"}', 'almost');
select is((pg_temp.claude('mcp_scorecard', jsonb_build_object('p_session', (select v from k where name = 'mock')))->'overall'->>'score')::numeric, 3.4, 'scorecard gives the mean of the five attributes out of 4');
select pg_temp.claude('mcp_set_target', '{"p_mocks_per_student": 8, "p_target_score": 3.5}');
select is((pg_temp.claude('mcp_summary', '{}')->'cohorts'->0->>'target_mocks_per_student')::int, 8, 'summary measures cohorts against the target');
select pg_temp.claude('mcp_undo', jsonb_build_object('p_change', pg_temp.last_change()));
select is((select mocks_per_student from public.mock_targets where cohort_id is null), 6, 'target changes can be undone');
select * from finish();
rollback;
