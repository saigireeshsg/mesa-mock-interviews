begin;
create extension if not exists pgtap with schema extensions;
select plan(5);

create function pg_temp.login(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), true);
  perform set_config('role', 'authenticated', true);
end $$;

-- Aarav (student d1)
select pg_temp.login('00000000-0000-0000-0000-0000000000d1');
select is((public.student_home()->'student'->>'full_name'), 'Aarav Shah', 'student sees their own home');
select ok((public.student_home()->'cohort'->>'quota')::int > 0, 'home shows the mock quota');
select ok(jsonb_typeof(public.student_match()) = 'array', 'student gets a list of interviewers to book');
select ok(not exists (select 1 from jsonb_array_elements(public.student_match()) j where j ? 'email'), 'match list hides contact details');

-- an interviewer is not a student
reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$ select public.student_home() $$, '42501', null, 'interviewers cannot open the student home');

select * from finish();
rollback;
