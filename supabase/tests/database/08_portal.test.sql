begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

create function pg_temp.login(p uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(p::text, ''), true);
  perform set_config('role', 'authenticated', true);
end $$;
create function pg_temp.d(n int) returns date language sql as $$ select (now() at time zone 'Asia/Kolkata')::date + n $$;
create temp table pick (id uuid, starts_at timestamptz);
grant all on pick to authenticated, anon;

-- Asha
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$ select public.interviewer_save_availability('{"session_length_min":50}') $$, '22023', null, 'odd session length is refused');
select throws_ok($$ select public.interviewer_save_availability('{"weekly_hours":{"mon":[["9am","12:00"]]}}') $$, '22023', null, 'bad time format is refused');
select cmp_ok(public.interviewer_save_availability(
  '{"session_length_min":45,"min_notice_hours":24,"weekly_hours":{"mon":[["09:00","12:00"]],"tue":[["09:00","12:00"]],"wed":[["09:00","12:00"]],
    "thu":[["09:00","12:00"]],"fri":[["09:00","12:00"]],"sat":[["09:00","12:00"]],"sun":[["09:00","12:00"]]}}'), '>', 40,
  'saving weekly hours opens slots');
select is((select count(*)::int from public.availability_slots
           where interviewer_id = '40000000-0000-0000-0000-000000000001' and source = 'rule'
             and ((starts_at at time zone 'Asia/Kolkata')::time < '09:00' or (ends_at at time zone 'Asia/Kolkata')::time > '12:00')),
          0, 'every generated slot sits inside the weekly hours (IST)');
select is((select count(*)::int from public.availability_slots
           where interviewer_id = '40000000-0000-0000-0000-000000000001' and source = 'rule'
             and (starts_at at time zone 'Asia/Kolkata')::date = pg_temp.d(5)), 4, 'a 3 hour window holds four 45 minute slots');

select lives_ok($$ select public.interviewer_set_override(pg_temp.d(5), true) $$, 'block a whole day');
select is((select count(*)::int from public.availability_slots
           where interviewer_id = '40000000-0000-0000-0000-000000000001' and source = 'rule' and status = 'open'
             and (starts_at at time zone 'Asia/Kolkata')::date = pg_temp.d(5)), 0, 'blocked day has no open slots');
select public.interviewer_set_override(pg_temp.d(5), false, '[["18:00","19:30"]]');
select is((select count(*)::int from public.availability_slots
           where interviewer_id = '40000000-0000-0000-0000-000000000001' and source = 'rule' and status = 'open'
             and (starts_at at time zone 'Asia/Kolkata')::date = pg_temp.d(5)), 2, 'custom hours for one date replace the weekly hours');
select public.interviewer_clear_override(pg_temp.d(5));
select is((select count(*)::int from public.availability_slots
           where interviewer_id = '40000000-0000-0000-0000-000000000001' and source = 'rule' and status = 'open'
             and (starts_at at time zone 'Asia/Kolkata')::date = pg_temp.d(5)), 4, 'clearing the date brings the weekly hours back');

insert into pick select id, starts_at from public.availability_slots
  where interviewer_id = '40000000-0000-0000-0000-000000000001' and source = 'rule' and status = 'open' order by starts_at limit 1;
select public.interviewer_withdraw_slot((select id from pick));
select public.interviewer_save_availability(jsonb_build_object('weekly_hours', (select weekly_hours from public.interviewers where id = '40000000-0000-0000-0000-000000000001')));
select is((select count(*)::int from public.availability_slots
           where interviewer_id = '40000000-0000-0000-0000-000000000001' and status = 'open' and starts_at = (select starts_at from pick)),
          0, 'a removed time stays removed after saving again');
select lives_ok($$ select public.interviewer_restore_slot((select id from pick)) $$, 'a removed time can be reopened');
select ok(jsonb_array_length(public.interviewer_week(pg_temp.d(0), 14)->'slots') > 0, 'week view lists slots');
select ok((public.interviewer_dashboard()->>'open_slots')::int > 0 and public.interviewer_dashboard() ? 'month_done', 'dashboard shows counts');
select throws_ok($$ select public.interviewer_update_profile('{"full_name":"Asha","phone":"1","designation":"x","organisation":"y","linkedin_url":"nope"}') $$,
                 '22023', null, 'profile edits are validated');

-- Rohan cannot touch Asha's slots; admins are not interviewers
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select throws_ok($$ select public.interviewer_withdraw_slot((select id from pick)) $$, 'P0001', null, 'cannot remove someone else''s time');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ select public.interviewer_dashboard() $$, '42501', null, 'admin is not an interviewer');

-- public page
reset role;
create temp table slug as select booking_slug s from public.interviewers where id = '40000000-0000-0000-0000-000000000001';
grant select on slug to anon;
update public.interviewers set consent_at = null where id = '40000000-0000-0000-0000-000000000001';
set local role anon;
select is((select public.public_booking_page(s) from slug), null, 'no public page before the interviewer agrees to be listed');
reset role;
update public.interviewers set consent_at = now() where id = '40000000-0000-0000-0000-000000000001';
set local role anon;
select ok((select jsonb_array_length(public.public_booking_page(s)->'slots') > 0 and not (public.public_booking_page(s) ? 'email') from slug), 'public page lists open times and hides contact details');
reset role;
update public.interviewers set status = 'paused' where id = '40000000-0000-0000-0000-000000000001';
select is((select count(*)::int from public.availability_slots
           where interviewer_id = '40000000-0000-0000-0000-000000000001' and source = 'rule' and status = 'open'), 0, 'pausing clears generated times');

select * from finish();
rollback;
