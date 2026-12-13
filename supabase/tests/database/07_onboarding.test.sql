begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

create function pg_temp.login(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), true);
  perform set_config('role', 'authenticated', true);
end $$;

create temp table tok (t text);
grant all on tok to authenticated, anon;

select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$ select public.admin_create_onboarding_link('40000000-0000-0000-0000-000000000003') $$,
                 '42501', null, 'leadership cannot create onboarding links');

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
insert into tok select public.admin_create_onboarding_link('40000000-0000-0000-0000-000000000003');
select is(length((select t from tok)), 48, 'admin gets a 48-char token');

reset role;
set local role anon;
select is((public.onboarding_profile((select t from tok)))->>'email', 'meera@cxo.test', 'link prefills the email');
select is(public.onboarding_profile('nope'), null, 'unknown token shows nothing');
select throws_ok($$ select * from public.interviewer_onboarding_links $$, '42501', null, 'anon cannot read links');
select throws_ok($$ select public.onboarding_submit((select t from tok), '{"full_name":"Meera Pillai","consent":false}') $$,
                 '22023', null, 'consent is required');
select throws_ok($$ select public.onboarding_submit((select t from tok),
  '{"full_name":"Meera Pillai","phone":"+91 98","designation":"COO","organisation":"Northwind","linkedin_url":"https://example.com/x",
    "functions":["Ops"],"formats":["case"],"consent":true}') $$, '22023', null, 'LinkedIn URL is checked');
select lives_ok($$ select public.onboarding_submit((select t from tok),
  '{"full_name":"Meera Pillai","phone":"+91 98000 00000","designation":"COO","organisation":"Northwind",
    "linkedin_url":"https://www.linkedin.com/in/meera","functions":["Ops","Strategy"],"formats":["case"],
    "highlights":["Scaled ops to 40 cities","",""],"target_companies":["Swiggy","Zepto"],
    "weekly_availability":["sat:morning","wed:evening"],"consent":true}') $$, 'interviewer submits the form');

reset role;
select results_eq(
  $$ select status::text, highlights, target_companies, weekly_availability, onboarded_at is not null, consent_at is not null
       from public.interviewers where id = '40000000-0000-0000-0000-000000000003' $$,
  $$ values ('profile_complete', '{"Scaled ops to 40 cities"}'::text[], '{Swiggy,Zepto}'::text[], '{sat:morning,wed:evening}'::text[], true, true) $$,
  'profile saved, blanks dropped, status moves to profile complete');

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select public.admin_create_onboarding_link('40000000-0000-0000-0000-000000000003');
reset role;
select is(public.onboarding_profile((select t from tok)), null, 'issuing a new link retires the old one');

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ select public.admin_update_profile_extras('40000000-0000-0000-0000-000000000001',
  '{"weekly_availability":["mon:evening"],"session_length_min":"60","min_notice_hours":"48"}') $$, 'admin sets availability');
reset role;
select results_eq($$ select weekly_availability, session_length_min, min_notice_hours, headline from public.interviewers
                     where id = '40000000-0000-0000-0000-000000000001' $$,
                  $$ values ('{mon:evening}'::text[], 60, 48, null::text) $$, 'only the keys sent change');

select * from finish();
rollback;
