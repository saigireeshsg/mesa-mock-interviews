-- R4/R5 and the PRD acceptance criterion:
-- "80-row CSV with 3 bad rows imports 77, reports 3 with reasons".
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);

create function pg_temp.login(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), true);
  perform set_config('role', 'authenticated', true);
end $$;

-- 80 rows into a fresh cohort; rows 10, 20, 30 are bad
create temp table csv as
select jsonb_agg(
  case n
    when 10 then jsonb_build_object('roll_no', 'T' || n, 'full_name', 'Student ' || n, 'email', 'not-an-email')
    when 20 then jsonb_build_object('roll_no', 'T' || n, 'full_name', 'Student ' || n, 'email', 's' || n || '@x.test', 'group', 'Z')
    when 30 then jsonb_build_object('roll_no', 'T' || n, 'email', 's' || n || '@x.test')
    else jsonb_build_object('roll_no', 'T' || n, 'full_name', 'Student ' || n, 'email', 's' || n || '@x.test',
                            'group', case when n % 2 = 0 then 'A' else 'B' end)
  end order by n) as rows
from generate_series(1, 80) n;
grant select on csv to authenticated;

insert into public.cohorts (id, program_id, name, start_date, end_date)
values ('20000000-0000-0000-0000-0000000000ff', '10000000-0000-0000-0000-000000000001', 'PGP Test', '2027-08-01', '2028-07-31');
insert into public."groups" (cohort_id, name) values
  ('20000000-0000-0000-0000-0000000000ff', 'A'), ('20000000-0000-0000-0000-0000000000ff', 'B');

-- non-admins are refused
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');  -- leadership
select throws_ok(
  $$ select * from public.import_students('20000000-0000-0000-0000-0000000000ff', (select rows from csv), true) $$,
  '42501', 'admin only', 'leadership cannot import');

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');  -- admin

create temp table preview as
select * from public.import_students('20000000-0000-0000-0000-0000000000ff', (select rows from csv), true);

select is((select count(*)::int from preview where action = 'insert'), 77, 'dry run: 77 rows would insert');
select results_eq(
  $$ select row_no, error from preview where action = 'error' order by row_no $$,
  $$ values (10, 'invalid email'), (20, 'unknown group "Z"'),
            (30, 'missing required field (roll_no, full_name, email)') $$,
  'dry run: 3 errors with reasons');
select is((select count(*)::int from public.students where roll_no like 'T%'), 0, 'dry run writes nothing');

select is(
  (select count(*)::int from public.import_students('20000000-0000-0000-0000-0000000000ff', (select rows from csv), false)
   where action = 'insert'), 77, 'real run imports 77');
select is((select count(*)::int from public.enrollment_groups eg
           join public.enrollments e on e.id = eg.enrollment_id
           where e.cohort_id = '20000000-0000-0000-0000-0000000000ff'), 77, 'group memberships created');

-- re-import is idempotent and updates in place
select is(
  (select count(*)::int from public.import_students('20000000-0000-0000-0000-0000000000ff', (select rows from csv), false)
   where action = 'update'), 77, 're-import reports updates');
select is((select count(*)::int from public.students where roll_no like 'T%'), 77, 're-import creates no duplicates');

-- a student active in another cohort is not silently moved
select is(
  (select error from public.import_students('20000000-0000-0000-0000-0000000000ff',
     '[{"roll_no":"PGP26001","full_name":"Aarav Shah","email":"aarav@students.mesa.test"}]'::jsonb, true)),
  'student is active in another cohort; change that enrollment first',
  'cross-cohort move is refused');

select * from finish();
rollback;
