-- Local/dev seed. Fixed UUIDs so tests and docs can refer to them.
-- Logins (magic link via local Inbucket): admin@mesa.test, lead@mesa.test, asha@mesa.test, rohan@founders.test, and any student email below.

-- staff accounts (admins are never auto-created by the signup trigger)
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@mesa.test'),
  ('00000000-0000-0000-0000-0000000000b1', 'lead@mesa.test');
insert into public.profiles (id, role, email, full_name) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin', 'admin@mesa.test', 'Placement Admin'),
  ('00000000-0000-0000-0000-0000000000b1', 'leadership', 'lead@mesa.test', 'Program Lead');

-- programs > cohorts > groups
insert into public.programs (id, code, name, type, duration_months, default_mock_quota) values
  ('10000000-0000-0000-0000-000000000001', 'PGP', 'PGP in Startup Leadership', 'full_time', 12, 12),
  ('10000000-0000-0000-0000-000000000002', 'UG',  'UG in Business Management & Entrepreneurship', 'full_time', 48, 6),
  ('10000000-0000-0000-0000-000000000003', 'ASC', 'PGP Ascend', 'part_time', 12, 4);

insert into public.cohorts (id, program_id, name, start_date, end_date, placement_window_start, placement_window_end, status) values
  ('20000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'PGP 2026-27', '2026-08-01', '2027-07-31', '2027-01-15', '2027-05-31', 'active'),
  ('20000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'UG 2027-31',  '2027-08-01', '2031-05-31', null, null, 'planned'),
  ('20000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003', 'Ascend C5',   '2026-10-01', '2027-09-30', null, null, 'active');

insert into public."groups" (id, cohort_id, kind, name) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'section', 'A'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 'section', 'B');

-- students: imported exactly as the admin UI would, through the import RPC
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
select * from public.import_students('20000000-0000-0000-0000-000000000001', '[
  {"roll_no":"PGP26001","full_name":"Aarav Shah","email":"aarav@students.mesa.test","superset_id":"SS-9001","group":"A"},
  {"roll_no":"PGP26002","full_name":"Diya Rao","email":"diya@students.mesa.test","superset_id":"SS-9002","group":"A"},
  {"roll_no":"PGP26003","full_name":"Kabir Mehta","email":"kabir@students.mesa.test","superset_id":"SS-9003","group":"B"},
  {"roll_no":"PGP26004","full_name":"Isha Kulkarni","email":"isha@students.mesa.test","superset_id":"SS-9004","group":"B"}
]'::jsonb, false);
select * from public.import_students('20000000-0000-0000-0000-000000000003', '[
  {"roll_no":"ASC5001","full_name":"Vikram Nair","email":"vikram@students.mesa.test"}
]'::jsonb, false);

-- interviewers
insert into public.interviewers (id, full_name, email, organisation, designation, kind, is_internal, functions, formats, levels, is_paid, status, max_sessions_per_month) values
  ('40000000-0000-0000-0000-000000000001', 'Asha Iyer',   'asha@mesa.test',      'Mesa School of Business', 'Career Coach', 'coach',   true,  '{Product,Founder''s Office}', '{behavioural,case}', '{pgp,ug_intern}', false, 'active', 20),
  ('40000000-0000-0000-0000-000000000002', 'Rohan Gupta', 'rohan@founders.test', 'Acme Labs', 'Founder & CEO',        'founder', false, '{Product,Growth}',             '{case,product_sense}', '{pgp,ascend_senior}', false, 'active', 4),
  ('40000000-0000-0000-0000-000000000003', 'Meera Pillai','meera@cxo.test',      'Northwind', 'COO',                  'cxo',     false, '{Ops,Strategy}',               '{case}', '{ascend_senior}', false, 'invited', 2);

insert into public.interviewer_programs (interviewer_id, program_id) values
  ('40000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001'),
  ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001'),
  ('40000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000003'),
  ('40000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000003');

insert into public.interviewer_commercials (interviewer_id, pan, finance_vendor_id, contract_signed_on) values
  ('40000000-0000-0000-0000-000000000002', 'ABCDE1234F', 'VEND-0042', '2026-12-01');
insert into public.interviewer_rates (interviewer_id, format, amount) values
  ('40000000-0000-0000-0000-000000000002', '*', 2500),
  ('40000000-0000-0000-0000-000000000002', 'case', 3000);
select public.admin_update_interviewer('40000000-0000-0000-0000-000000000002', p_is_paid => true);

-- interviewer logins (trigger links them to their roster rows)
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000c1', 'asha@mesa.test'),
  ('00000000-0000-0000-0000-0000000000c2', 'rohan@founders.test'),
  ('00000000-0000-0000-0000-0000000000d1', 'aarav@students.mesa.test'),
  ('00000000-0000-0000-0000-0000000000d2', 'diya@students.mesa.test');

-- open slots over the next two weeks (relative to seed time)
insert into public.availability_slots (interviewer_id, starts_at, ends_at, mode)
select iv, d + t, d + t + interval '45 minutes', 'online'
from unnest(array['40000000-0000-0000-0000-000000000001'::uuid, '40000000-0000-0000-0000-000000000002'::uuid]) iv,
     generate_series(date_trunc('day', now()) + interval '2 days', date_trunc('day', now()) + interval '14 days', interval '3 days') d,
     unnest(array[interval '10 hours', interval '15 hours']) t;

select set_config('request.jwt.claim.sub', '', false);
