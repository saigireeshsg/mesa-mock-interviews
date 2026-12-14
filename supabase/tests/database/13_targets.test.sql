begin;
select plan(2);
select has_table('public', 'student_targets', 'student_targets exists');
select ok((select relrowsecurity from pg_class where oid = 'public.student_coach'::regclass), 'student_coach has RLS');
select * from finish();
rollback;
