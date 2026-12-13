begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

set local role anon;
select lives_ok($$ select public.request_access('Priya Menon', 'Priya@Mesa.test', 'Placement manager', 'PGP team') $$,
                'anonymous visitor can request access');
select lives_ok($$ select public.request_access('Priya Menon', 'priya@mesa.test') $$, 'duplicate pending request is silently ignored');
select throws_ok($$ select public.request_access('P', 'nope') $$, '22023', null, 'validation');
select throws_ok($$ select * from public.access_requests $$, '42501', null, 'anon cannot read requests');
reset role;
select is((select count(*)::int from public.access_requests where email = 'priya@mesa.test'), 1, 'one pending request');

set local role authenticated;
select throws_ok($$ select * from public.calendar_connections $$, '42501', null, 'tokens table is unreachable from the API');

select * from finish();
rollback;
