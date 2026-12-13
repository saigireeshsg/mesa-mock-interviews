begin;
create extension if not exists pgtap with schema extensions;
select plan(1);

set local role authenticated;
select throws_ok($$ select * from public.calendar_connections $$, '42501', null, 'tokens table is unreachable from the API');

select * from finish();
rollback;
