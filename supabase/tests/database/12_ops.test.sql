begin;
create extension if not exists pgtap with schema extensions;
select plan(7);
create function pg_temp.login(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), true);
  perform set_config('role', 'authenticated', true);
end $$;

reset role;
-- two open slots with Asha, 3 and 4 days out
insert into public.availability_slots (id, interviewer_id, starts_at, ends_at)
values ('60000000-0000-0000-0000-0000000000e1', '40000000-0000-0000-0000-000000000001', now() + interval '3 days', now() + interval '3 days 45 minutes'),
       ('60000000-0000-0000-0000-0000000000e2', '40000000-0000-0000-0000-000000000001', now() + interval '4 days', now() + interval '4 days 45 minutes');

select pg_temp.login('00000000-0000-0000-0000-0000000000d1');
create temp table t as select (public.book_session('60000000-0000-0000-0000-0000000000e1', app.my_student_id(), 'case')).id as old;
select ok((select old from t) is not null, 'student books a slot');
reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000d1');
select lives_ok($$ select public.reschedule_session((select old from t), '60000000-0000-0000-0000-0000000000e2') $$, 'student moves a mock to another open time');
reset role;
select is((select status::text from public.sessions where id = (select old from t)), 'cancelled', 'old booking is closed');
select is((select status::text from public.availability_slots where id = '60000000-0000-0000-0000-0000000000e1'), 'open', 'old time opens up again');

select pg_temp.login('00000000-0000-0000-0000-0000000000d1');
select throws_ok($$ select public.admin_today() $$, '42501', null, 'students cannot open the placement queue');
reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select ok((public.interviewer_demand() ? 'waiting'), 'interviewer sees how many students are waiting');
reset role;
select ok(app.metrics(now() - interval '30 days', now()) ? 'useful', 'metrics compute');
select * from finish();
rollback;
