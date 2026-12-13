begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

select is(
  (select count(*)::int from pg_tables
   where schemaname = 'public' and not rowsecurity),
  0, 'every public table has RLS enabled');

select is(
  (select count(*)::int from information_schema.role_table_grants
   where table_schema = 'public' and grantee = 'anon'),
  0, 'anon has no table privileges');

select ok(
  not has_function_privilege('anon', 'public.import_students(uuid, jsonb, boolean)', 'execute'),
  'anon cannot call RPCs');

select ok(
  not has_column_privilege('authenticated', 'public.students', 'roll_no', 'update'),
  'roll_no is not user-editable');

select ok(
  has_column_privilege('authenticated', 'public.students', 'phone', 'update'),
  'students can edit their own phone (row gated by RLS)');

select ok(
  (select count(*) from pg_views where schemaname = 'public'
     and viewname in ('enrollment_coverage', 'cohort_coverage', 'cohort_rubric_averages', 'payable_sessions')
     and definition is not null) = 4
  and (select bool_and(coalesce(c.reloptions::text like '%security_invoker=true%', false))
       from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind = 'v'
         and c.relname in ('enrollment_coverage', 'cohort_coverage', 'cohort_rubric_averages', 'payable_sessions')),
  'all reporting views are security_invoker');

select * from finish();
rollback;
