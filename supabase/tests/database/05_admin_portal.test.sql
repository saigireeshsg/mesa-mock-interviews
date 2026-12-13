begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

create function pg_temp.login(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), true);
  perform set_config('role', 'authenticated', true);
end $$;

-- staff invite bootstraps an admin on first sign-in
insert into public.staff_invites (email, role, full_name) values ('head@mesa.test', 'admin', 'Head of Placements');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e1', 'head@mesa.test');
select is((select role::text from public.profiles where id = '00000000-0000-0000-0000-0000000000e1'), 'admin',
          'staff invite grants admin on first sign-in');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000e2', 'stranger@x.test');
select is((select count(*)::int from public.profiles where id = '00000000-0000-0000-0000-0000000000e2'), 0,
          'unknown emails get no role');
-- either order: auth user first, invite second
insert into public.staff_invites (email, role) values ('Stranger@X.test', 'admin');
select is((select role::text from public.profiles where id = '00000000-0000-0000-0000-0000000000e2'), 'admin',
          'invite after the auth user exists grants the role');

select pg_temp.login('00000000-0000-0000-0000-0000000000e1');
create temp table saved as
select * from public.admin_save_interviewer(null,
  '{"full_name":"Neha Jain","email":"Neha@Startup.test","kind":"founder","is_internal":false,
    "functions":["Product"],"formats":["case","product_sense"],"modes":["online","campus"],"max_sessions_per_month":"6"}'::jsonb,
  array['10000000-0000-0000-0000-000000000001'::uuid]);
select results_eq($$ select email::text, functions, max_sessions_per_month, status::text from saved $$,
                  $$ values ('neha@startup.test', '{Product}'::text[], 6, 'invited') $$, 'admin creates interviewer');
select is((select count(*)::int from public.interviewer_programs where interviewer_id = (select id from saved)), 1, 'programs linked');
select lives_ok($$ select public.admin_save_interviewer((select id from saved),
  '{"full_name":"Neha J","email":"neha@startup.test","functions":["Growth"]}'::jsonb, '{}') $$, 'admin edits interviewer');
select throws_ok($$ select public.admin_save_interviewer(null, '{"full_name":"Dup","email":"asha@mesa.test"}'::jsonb) $$,
                 '23505', 'an interviewer with this email already exists', 'duplicate email is a clear error');

select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$ select public.admin_save_interviewer(null, '{"full_name":"X","email":"x@x.test"}'::jsonb) $$,
                 '42501', 'admin only', 'interviewers cannot use admin save');

select * from finish();
rollback;
