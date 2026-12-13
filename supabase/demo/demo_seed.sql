-- Demo data that reads like a real term at Mesa. Every row is flagged is_demo (cohorts, students, interviewers);
-- sessions, feedback and ratings hang off those rows. Remove it all with:  select app.wipe_demo();
-- Re-running this file wipes the previous demo first.
-- Emails sit on Mesa's own domain (students.mesaschool.co / panel.mesaschool.co), so nothing can reach an outside inbox.
select app.wipe_demo();

drop table if exists pg_temp.d_iv, pg_temp.d_st;
create temp table d_iv (n text, em text, org text, des text, kind text, internal bool, fn text[], fm text[], lv text[], yrs int, city text,
  past text[], edu text[], head text, bio text, hl text[], tc text[], tr text[], appr text, stat text, cap int, hrs jsonb, tracks text[]);
create temp table d_st (n text, roll text, prog text, track text, last_co text, exp int, roles text[], sectors text[]);

insert into d_iv values
('Aditi Raman','aditi.raman@panel.mesaschool.co','Razorpay','Senior Product Manager','expert',false,'{Product}','{product_sense,case}','{pgp}',8,'Bengaluru','{Flipkart,Swiggy}','{"IIM Ahmedabad"}',
 'Senior PM on Razorpay''s merchant dashboard. Ex-Flipkart, ex-Swiggy.',
 'I have hired about 25 PMs across three companies. Most candidates I reject know the frameworks but never talk to a user in the answer. In our mock I will push you to do that.',
 '{"Hiring manager for 25+ PM roles","Led checkout redesign at Flipkart"}','{Razorpay,CRED,Groww,Swiggy}','{"Associate Product Manager","Product Manager"}',
 'One product sense question for 30 minutes, then 15 minutes of feedback. I will interrupt like a real panel does.','active',6,'{"tue":[["19:30","21:00"]],"sat":[["10:00","12:15"]]}','{pm}'),
('Rohan Kapoor','rohan.kapoor@panel.mesaschool.co','Zepto','Director, Growth','expert',false,'{Growth,Marketing}','{case,guesstimate}','{pgp,ascend_senior}',10,'Mumbai','{Dunzo,Myntra}','{"IIT Delhi"}',
 'Runs city growth at Zepto. Before that, growth at Dunzo and Myntra.',
 'Growth interviews are mostly about numbers and judgement under time pressure. I give you a real problem we faced, with real constraints, and see what you prioritise.',
 '{"Took two new cities from launch to 50k daily orders","Built Dunzo''s first referral engine"}','{Zepto,Swiggy,Blinkit,Myntra}','{"Growth Manager","Category Manager"}',
 'A growth case with a guesstimate inside it. Bring a pen and paper.','active',5,'{"wed":[["19:00","21:15"]],"sun":[["10:00","12:15"]]}','{growth,ops}'),
('Neha Bhatia','neha.bhatia@panel.mesaschool.co','Peak XV Partners','Vice President','expert',false,'{VC}','{case,resume_deep_dive}','{pgp}',7,'Bengaluru','{"McKinsey & Company"}','{"IIM Bangalore"}',
 'Early-stage investor at Peak XV, consumer and fintech. Ex-McKinsey.',
 'VC interviews test whether you can form an opinion and hold it. I will ask you to pitch a company you like, then argue the other side.',
 '{"Part of 6 seed and Series A deals","Ran the analyst hiring loop for two years"}','{"Peak XV Partners","Blume Ventures","Accel"}','{"Investment Analyst","VC Associate"}',
 'Pitch me one startup you would back. I will play the partner who does not believe you.','active',4,'{"thu":[["18:00","19:30"]],"sat":[["11:00","12:30"]]}','{vc}'),
('Siddharth Iyer','siddharth.iyer@panel.mesaschool.co','CRED','Founder''s Office','cxo',false,'{"Founder''s Office",Strategy}','{case,behavioural}','{pgp,ug_intern}',6,'Bengaluru','{"Bain & Company"}','{"IIT Madras"}',
 'Four years in CRED''s founder''s office. Ex-Bain.',
 'The founder''s office role is vague on purpose. I look for people who can take a messy brief, structure it in five minutes and tell me what they would do on day one.',
 '{"Ran 3 zero-to-one bets for the CEO","Interviewed 100+ FO candidates"}','{CRED,Zepto,Razorpay,Groww}','{"Founder''s Office Associate","Chief of Staff"}',
 'A Monday-morning CEO problem. You get 5 minutes to structure, then we go deep.','active',6,'{"mon":[["19:00","21:15"]],"fri":[["19:00","20:30"]]}','{fo,strategy}'),
('Meera Joshi','meera.joshi@panel.mesaschool.co','Stealth B2B SaaS startup','Founder & CEO','founder',false,'{"Founder''s Office",Ops}','{behavioural,case}','{pgp,ascend_senior}',12,'Pune','{Swiggy,Uber}','{"ISB Hyderabad"}',
 'Second-time founder. Ex-Swiggy and Uber operations.',
 'I hire generalists for very small teams, so I test for ownership more than polish. Expect questions about times you were stuck and what you did next.',
 '{"Built and sold a logistics startup in 2022","Early ops hire at Swiggy Pune"}','{"Early-stage startups"}','{"Founder''s Office Associate","Business Operations Lead"}',
 'We walk through one real week at an early startup and what you would fix first.','active',4,'{"sat":[["09:00","11:15"]]}','{fo,ops}'),
('Arjun Malhotra','arjun.malhotra@panel.mesaschool.co','Bain & Company','Principal','expert',false,'{Consulting,Strategy}','{case,guesstimate}','{pgp,ascend_senior}',9,'New Delhi','{"ITC"}','{"ISB Hyderabad","IIT Kanpur"}',
 'Principal at Bain, consumer and retail practice. Interviews on campus every season.',
 'Case interviews are learnable. Most people fail on structure and on doing math out loud. I run the case exactly the way Bain does, then show you where you lost points.',
 '{"200+ case interviews given","Campus recruiting lead for two years"}','{"Bain & Company","BCG","McKinsey & Company","Kearney"}','{Consultant,"Strategy Associate"}',
 'An interviewer-led case with a market sizing and one chart to read.','active',6,'{"tue":[["20:00","21:30"]],"sun":[["17:00","19:15"]]}','{strategy}'),
('Priya Nair','priya.nair@panel.mesaschool.co','Meesho','Product Lead','expert',false,'{Product}','{product_sense,resume_deep_dive}','{pgp,ug_intern}',7,'Bengaluru','{Ola}','{"BITS Pilani"}',
 'Product lead for seller experience at Meesho. Ex-Ola.',
 'I build for users in tier 2 and 3 towns, and I care a lot about whether you can think like a user who is not you. Frameworks are fine. Empathy wins.',
 '{"Shipped seller onboarding used by 10 lakh sellers","Mentor in the Meesho APM program"}','{Meesho,Flipkart,Swiggy}','{"Associate Product Manager","Product Intern"}',
 'Design a product for someone you have never met, then defend one trade-off.','active',6,'{"wed":[["18:00","19:30"]],"sat":[["15:00","17:15"]]}','{pm}'),
('Karan Sethi','karan.sethi@panel.mesaschool.co','Groww','Sales Lead','expert',false,'{Sales}','{sales_roleplay,behavioural}','{ug_intern,pgp}',11,'Bengaluru','{Paytm}','{"SRCC Delhi"}',
 'Leads inside sales for Groww''s partner business. Ex-Paytm.',
 'Sales interviews are role-plays, so I play a real customer who has said no three times already. You will hear the objections our team hears every day.',
 '{"Grew an inside sales team from 5 to 120","Ran sales hiring at Paytm for 3 years"}','{Groww,Razorpay,PhonePe}','{"Business Development Associate","Sales Intern"}',
 'A 20-minute live sales call, then we replay the moments that mattered.','active',5,'{"thu":[["19:00","21:15"]]}','{sales}'),
('Ananya Krishnan','ananya.krishnan@panel.mesaschool.co','Rapido','Founder''s Office Associate','alumni',false,'{"Founder''s Office"}','{behavioural,resume_deep_dive}','{ug_intern,pgp}',2,'Bengaluru','{}','{"Mesa School of Business"}',
 'Mesa PGP 2024-25. Now in Rapido''s founder''s office.',
 'I did 14 mocks before placements and remember what helped. I will go through your resume line by line and ask the follow-ups real interviewers asked me.',
 '{"Placed through Mesa in 2025","Converted 3 of 4 final rounds"}','{Rapido,Zepto,CRED}','{"Founder''s Office Associate"}',
 'Your resume, line by line, and the stories behind each line.','active',8,'{"sun":[["10:00","12:15"]],"wed":[["20:00","21:30"]]}','{fo,pm,growth}'),
('Vikram Desai','vikram.desai@panel.mesaschool.co','Blume Ventures','Principal','expert',false,'{VC}','{case,resume_deep_dive}','{pgp,ascend_senior}',9,'Mumbai','{"Goldman Sachs"}','{"IIM Calcutta"}',
 'Principal at Blume, consumer and fintech. Ex-Goldman Sachs.',
 'I want to see a thesis, not a list of startups. Come with one sector you have an opinion on and we will stress-test it.',
 '{"Board observer at 4 portfolio companies","Ex-investment banking at Goldman"}','{"Blume Ventures","Peak XV Partners","Elevation Capital"}','{"Investment Analyst","VC Associate"}',
 'Build a one-page investment memo on the spot.','active',4,'{"fri":[["18:00","19:30"]]}','{vc}'),
('Sneha Pillai','sneha.pillai@panel.mesaschool.co','Swiggy','Senior Manager, Strategy','expert',false,'{Strategy,Ops}','{case,guesstimate}','{pgp,ug_intern}',6,'Bengaluru','{"Bain & Company"}','{"IIM Lucknow"}',
 'Strategy at Swiggy, Instamart expansion. Ex-Bain.',
 'Strategy roles at startups need structure and speed. I hand you one slide of real-looking data and ask what you would recommend in 15 minutes.',
 '{"Built the Instamart city expansion model","Ex-Bain consumer practice"}','{Swiggy,Zepto,Flipkart}','{"Strategy Associate","Business Analyst"}',
 'A business case with one slide of data. You present, I play the CEO.','active',6,'{"mon":[["18:00","19:30"]],"sat":[["10:00","11:30"]]}','{strategy,ops}'),
('Rahul Verma','rahul.verma@panel.mesaschool.co','Freshworks','Product Marketing Lead','expert',false,'{Marketing,Growth}','{case,behavioural}','{pgp,ascend_senior}',8,'Chennai','{Zoho}','{"MICA Ahmedabad"}',
 'Product marketing at Freshworks for the US mid-market. Ex-Zoho.',
 'Marketing interviews test positioning and storytelling. I will give you a product and a new market and ask how you would launch it.',
 '{"Launched 3 products in the US market","Built the PMM team from 2 to 9"}','{Freshworks,Zoho,Chargebee}','{"Product Marketing Manager","Marketing Associate"}',
 'Position one product for a new market in 20 minutes.','profile_complete',4,'{"thu":[["18:00","19:30"]]}','{growth}'),
('Ishaan Gupta','ishaan.gupta@panel.mesaschool.co','Stealth fintech startup','Co-founder','founder',false,'{"Founder''s Office",Product}','{behavioural,product_sense}','{ug_intern,pgp}',5,'Hyderabad','{Uber}','{"IIT Bombay"}',
 'Co-founder of an early fintech startup. Ex-Uber product.',
 'I hire interns and first PMs. I care about whether you have built anything, even something small, and what you learnt when it broke.',
 '{"Raised a seed round in 2025","Ex-Uber rider product"}','{"Early-stage startups"}','{"Founder''s Office Intern","Product Intern"}',
 'Tell me about something you built and what broke. Then one small product question.','active',4,'{"sat":[["16:00","17:30"]]}','{pm,fo}'),
('Tanvi Shah','tanvi.shah@panel.mesaschool.co','Mesa School of Business','Career Coach','coach',true,'{"Founder''s Office",Strategy}','{hr,behavioural,resume_deep_dive}','{ug_intern,pgp,ascend_senior}',10,'Bengaluru','{"Teach For India"}','{"TISS Mumbai"}',
 'Career coach on Mesa''s placement team.',
 'Most students lose HR rounds on "tell me about yourself" and "why this company". We fix those first, then your resume stories.',
 '{"Coached 300+ students through placements"}','{}','{}',
 'A full HR round, then we rewrite your weakest answer together.','active',10,'{"mon":[["10:00","12:15"]],"wed":[["10:00","12:15"]],"fri":[["10:00","12:15"]]}','{pm,fo,vc,growth,strategy,sales,ops}'),
('Dev Chatterjee','dev.chatterjee@panel.mesaschool.co','Urban Company','Senior Manager, Operations','expert',false,'{Ops}','{case,guesstimate}','{ascend_senior,pgp}',13,'Gurugram','{Delhivery}','{"XLRI Jamshedpur"}',
 'Runs city operations at Urban Company. Ex-Delhivery.',
 'Ops interviews are about what you do when things go wrong at 8 pm on a Saturday. I will give you a fire to put out and then ask how you stop it next time.',
 '{"Runs ops across 12 cities","Set up Delhivery''s first dark store"}','{"Urban Company",Delhivery,Zepto}','{"Operations Manager","Category Manager"}',
 'An ops fire drill, then the fix that stops it happening again.','active',4,'{"sun":[["18:00","19:30"]]}','{ops}');

insert into d_st values
('Aarav Menon','PGP2601','PGP','pm','Deloitte',26,'{"Associate Product Manager"}','{Fintech,SaaS}'),
('Diya Sharma','PGP2602','PGP','fo','EY',18,'{"Founder''s Office Associate"}','{"Consumer tech"}'),
('Kabir Reddy','PGP2603','PGP','vc','Kotak Securities',22,'{"Investment Analyst"}','{"Venture capital",Fintech}'),
('Isha Kulkarni','PGP2604','PGP','pm','Infosys',30,'{"Associate Product Manager","Product Analyst"}','{SaaS,"Consumer tech"}'),
('Vihaan Bose','PGP2605','PGP','strategy','Accenture Strategy',24,'{"Strategy Associate",Consultant}','{"Quick commerce","Consumer tech"}'),
('Saanvi Agarwal','PGP2606','PGP','growth','Unilever',20,'{"Growth Manager"}','{D2C,"Consumer tech"}'),
('Reyansh Pillai','PGP2607','PGP','fo','TCS',28,'{"Founder''s Office Associate","Chief of Staff"}','{Fintech}'),
('Anika Rao','PGP2608','PGP','pm','Zoho',16,'{"Associate Product Manager"}','{SaaS}'),
('Arnav Jain','PGP2609','PGP','strategy','KPMG',19,'{"Strategy Associate"}','{Fintech,"Consumer tech"}'),
('Myra Desai','PGP2610','PGP','vc','Avendus',15,'{"Investment Analyst"}','{"Venture capital"}'),
('Advait Nair','UG2501','UG','fo',null,0,'{"Founder''s Office Intern"}','{"Consumer tech"}'),
('Kiara Mehta','UG2502','UG','pm',null,0,'{"Product Intern"}','{Edtech,SaaS}'),
('Dhruv Saxena','UG2503','UG','sales',null,0,'{"Business Development Intern","Sales Intern"}','{Fintech}'),
('Navya Iyer','UG2504','UG','strategy',null,0,'{"Strategy Intern"}','{"Quick commerce"}'),
('Ayaan Khanna','UG2505','UG','sales',null,0,'{"Sales Intern"}','{SaaS}'),
('Pari Chopra','UG2506','UG','pm',null,0,'{"Product Intern"}','{"Consumer tech"}'),
('Yash Thakur','UG2507','UG','fo',null,0,'{"Founder''s Office Intern"}','{D2C}'),
('Riya Banerjee','UG2508','UG','strategy',null,0,'{"Business Analyst Intern"}','{Fintech}'),
('Shaurya Goel','UG2509','UG','fo',null,0,'{"Founder''s Office Intern"}','{"Consumer tech"}'),
('Tara Sinha','UG2510','UG','pm',null,0,'{"Product Intern"}','{Edtech}'),
('Nikhil Hegde','ASC0401','ASC','ops','Amazon',84,'{"Operations Manager","Category Manager"}','{"Quick commerce",Logistics}'),
('Pooja Venkatesh','ASC0402','ASC','pm','Infosys',96,'{"Product Manager"}','{SaaS}'),
('Aman Bhalla','ASC0403','ASC','growth','HUL',72,'{"Growth Manager","Category Manager"}','{D2C,"Consumer tech"}'),
('Shreya Ghosh','ASC0404','ASC','strategy','ICICI Bank',78,'{"Strategy Manager"}','{Fintech}'),
('Karthik Subramanian','ASC0405','ASC','ops','Delhivery',90,'{"Operations Manager"}','{Logistics}'),
('Neha Arora','ASC0406','ASC','growth','Asian Paints',66,'{"Marketing Manager","Growth Manager"}','{"Consumer tech"}'),
('Rajat Mishra','ASC0407','ASC','vc','Axis Bank',108,'{"VC Associate"}','{"Venture capital",Fintech}'),
('Divya Kamath','ASC0408','ASC','pm','Wipro',80,'{"Product Manager"}','{SaaS,Fintech}'),
('Sameer Qureshi','ASC0409','ASC','strategy','Tata Motors',100,'{"Strategy Manager","Chief of Staff"}','{EV,Mobility}'),
('Lavanya Rao','ASC0410','ASC','ops','Swiggy',70,'{"Operations Manager"}','{"Quick commerce"}');

do $$
declare
  c_pgp uuid; c_ug uuid; c_asc uuid; g_a uuid; g_b uuid;
  x record; sl record; ivr record; s uuid; e uuid; k int; n int; r int; ability int; sc int[]; avg numeric;
  fmt text; at timestamptz; target timestamptz; stat public.session_status; lvl text; fb_pending boolean;
  sai uuid := (select id from public.interviewers where email = 'saigireesh30@gmail.com' and not is_demo);
begin
  insert into public.cohorts (program_id, name, start_date, end_date, placement_window_start, placement_window_end, status, mock_quota, is_demo)
    select id, 'PGP 2026-27' || case when exists (select 1 from public.cohorts c where c.program_id = programs.id and c.name = 'PGP 2026-27') then ' B' else '' end, '2026-06-01', '2027-05-31', '2027-01-10', '2027-04-30', 'active', 12, true from public.programs where code = 'PGP' returning id into c_pgp;
  insert into public.cohorts (program_id, name, start_date, end_date, placement_window_start, placement_window_end, status, mock_quota, is_demo)
    select id, 'UG 2025-29' || case when exists (select 1 from public.cohorts c where c.program_id = programs.id and c.name = 'UG 2025-29') then ' B' else '' end, '2025-08-01', '2029-05-31', '2027-03-01', '2027-05-31', 'active', 6, true from public.programs where code = 'UG' returning id into c_ug;
  insert into public.cohorts (program_id, name, start_date, end_date, placement_window_start, placement_window_end, status, mock_quota, is_demo)
    select id, 'Ascend Cohort 4' || case when exists (select 1 from public.cohorts c where c.program_id = programs.id and c.name = 'Ascend Cohort 4') then ' B' else '' end, '2026-04-04', '2027-03-28', '2026-12-01', '2027-03-31', 'active', 4, true from public.programs where code = 'ASC' returning id into c_asc;
  insert into public."groups" (cohort_id, kind, name) values (c_pgp, 'section', 'A') returning id into g_a;
  insert into public."groups" (cohort_id, kind, name) values (c_pgp, 'section', 'B') returning id into g_b;

  insert into public.interviewers (full_name, email, organisation, designation, kind, is_internal, functions, formats, levels, years_experience, city,
      past_companies, education, headline, bio, highlights, target_companies, target_roles, interview_approach, status, max_sessions_per_month,
      weekly_hours, session_length_min, min_notice_hours, consent_at, onboarded_at, source, last_asked_at, is_demo)
  select v.n, v.em, v.org, v.des, v.kind::public.interviewer_kind, v.internal, v.fn, v.fm, v.lv, v.yrs, v.city, v.past, v.edu, v.head, v.bio, v.hl, v.tc, v.tr, v.appr,
         v.stat::public.interviewer_status, v.cap, v.hrs, 45, 24, now() - interval '70 days', now() - interval '70 days', 'referral',
         now() - make_interval(days => abs(hashtext(v.n)) % 20), true
  from d_iv v;

  insert into public.interviewer_programs (interviewer_id, program_id)
  select i.id, p.id from public.interviewers i join public.programs p
    on (p.code = 'PGP' and 'pgp' = any (i.levels)) or (p.code = 'UG' and 'ug_intern' = any (i.levels)) or (p.code = 'ASC' and 'ascend_senior' = any (i.levels))
  where i.is_demo on conflict do nothing;
  perform app.regenerate_slots(i.id) from public.interviewers i where i.is_demo and i.status = 'active';

  -- Every past time each interviewer was free: their own weekly hours over the last 10 weeks, in 45-minute blocks.
  create temp table cand on commit drop as
  select i.id iv, ((d::date + (rg->>0)::time + make_interval(mins => 45 * j)) at time zone 'Asia/Kolkata') ts
  from public.interviewers i
  cross join generate_series(current_date - 70, current_date - 1, interval '1 day') d
  cross join lateral jsonb_each(i.weekly_hours) w(day, ranges)
  cross join lateral jsonb_array_elements(w.ranges) rg
  cross join generate_series(0, 5) j
  where (i.is_demo or i.id = sai) and to_char(d, 'dy') = w.day
    and (rg->>0)::time + make_interval(mins => 45 * (j + 1)) <= (rg->>1)::time;

  for x in select * from d_st loop
    insert into public.students (roll_no, superset_id, full_name, email, invite_status, invited_at, profile_completed_at, is_demo)
    values (x.roll, 'SS-' || (24000 + abs(hashtext(x.roll)) % 9000), x.n, lower(replace(x.n, ' ', '.')) || '@students.mesaschool.co', 'completed',
            now() - interval '80 days', now() - make_interval(days => 60 + abs(hashtext(x.roll)) % 15), true)
    returning id into s;
    insert into public.enrollments (student_id, cohort_id, current_term, status, placement_status)
    values (s, case x.prog when 'PGP' then c_pgp when 'UG' then c_ug else c_asc end, case x.prog when 'PGP' then 3 when 'UG' then 3 else 3 end, 'active', 'opted_in')
    returning id into e;
    if x.prog = 'PGP' then insert into public.enrollment_groups values (e, case when right(x.roll, 1)::int % 2 = 1 then g_a else g_b end); end if;
    insert into public.career_profiles (student_id, target_roles, target_sectors, work_experience_months, last_company)
    values (s, x.roles, x.sectors, x.exp, x.last_co) on conflict (student_id) do nothing;
    insert into public.consents (student_id, recording_ok, share_feedback_ok, ai_analysis_ok)
    values (s, true, true, abs(hashtext(x.roll)) % 5 <> 0) on conflict do nothing;

    lvl := case x.prog when 'PGP' then 'pgp' when 'UG' then 'ug_intern' else 'ascend_senior' end;
    ability := abs(hashtext(x.roll || 'a')) % 3;               -- 0 weaker, 2 stronger
    n := case x.prog when 'PGP' then 3 + abs(hashtext(x.roll || 'n')) % 3 when 'UG' then 1 + abs(hashtext(x.roll || 'n')) % 2 else 1 + abs(hashtext(x.roll || 'n')) % 3 end;

    for k in 1..n loop
      -- First mock is usually the coach (HR / resume). Later ones go to an expert in the student's target track.
      select i.id, i.formats into ivr from public.interviewers i
      where i.is_demo and i.status in ('active', 'paused') and lvl = any (i.levels)
        and ((k = 1 and x.prog <> 'PGP' and i.kind = 'coach')
          or (k = 1 and x.prog = 'PGP' and i.kind in ('coach', 'alumni'))
          or (k > 1 and i.kind not in ('coach') and (select array_agg(t) from d_iv di, unnest(di.tracks) t where di.em = i.email::text) @> array[x.track]))
      order by md5(x.roll || k || i.id) limit 1;
      if ivr.id is null then
        select i.id, i.formats into ivr from public.interviewers i where i.is_demo and i.kind = 'coach' limit 1;
      end if;
      fmt := case
        when 'hr' = any (ivr.formats) and k = 1 then 'hr'
        when x.track = 'pm' and 'product_sense' = any (ivr.formats) then 'product_sense'
        when x.track = 'sales' and 'sales_roleplay' = any (ivr.formats) then 'sales_roleplay'
        when x.track in ('strategy', 'ops', 'growth') and k % 2 = 0 and 'guesstimate' = any (ivr.formats) then 'guesstimate'
        when 'case' = any (ivr.formats) then 'case'
        else ivr.formats[1] end;

      target := now() - make_interval(days => (n - k) * 11 + 3);
      select c.ts into at from cand c where c.iv = ivr.id order by abs(extract(epoch from c.ts - target)) limit 1;
      continue when at is null;
      delete from cand where iv = ivr.id and ts = at;

      r := abs(hashtext(x.roll || k || 'r')) % 100;
      stat := case when r < 8 then 'no_show_student' when r < 14 then 'cancelled' else 'completed' end;
      insert into public.sessions (interviewer_id, student_id, enrollment_id, format, scheduled_at, duration_min, mode, status, status_changed_at, cancel_reason, late_cancel, created_at)
      values (ivr.id, s, e, fmt, at, 45, 'online', stat, case when stat = 'cancelled' then at - interval '20 hours' else at + interval '50 minutes' end,
              case when stat = 'cancelled' then (array['Clashed with a Superset shortlist test','Interviewer had to travel, rescheduled','Student was unwell'])[1 + r % 3] end,
              stat = 'cancelled' and r % 3 = 0, at - make_interval(days => 4 + r % 6))
      returning id into s;   -- reuse s as the session id; student id is no longer needed in this iteration
      -- (restore student id for the next iteration)
      fb_pending := stat = 'completed' and k = n and at > now() - interval '5 days';
      if stat = 'completed' and not fb_pending then
        sc := array(select least(4, greatest(1, 1 + ability + k / 2 + (abs(hashtext(s::text || d)) % 3) - 1)) from unnest(array['c','s','r','p','x']) d);
        avg := (sc[1] + sc[2] + sc[3] + sc[4] + sc[5]) / 5.0;
        insert into public.feedback (session_id, communication, structure, role_knowledge, problem_solving, self_presentation, strengths, top_fixes, verdict, submitted_at)
        select s, sc[1], sc[2], sc[3], sc[4], sc[5], fb.strength, fb.fixes::text[],
               case when avg < 2.2 then 'not_ready' when avg < 3.2 then 'almost' else 'ready' end::public.readiness_verdict,
               at + make_interval(hours => 2 + abs(hashtext(s::text)) % 30)
        from (select * from (values
          ('product_sense', 0, 'Picked a clear user segment early (first-time UPI users in tier 2 towns) and stayed with it. Good instinct to ask about the business goal before designing.', '{"Spend less time listing pain points, more on picking one","Name one success metric and a guardrail metric","Close with what you would ship first and why"}'),
          ('product_sense', 1, 'Strong structure: user, pain point, solutions, prioritisation, metrics. The idea of a WhatsApp-first flow for sellers was genuinely good and well argued.', '{"Prioritisation felt rushed, use a simple impact vs effort call","Talk about one risk you would test before building"}'),
          ('product_sense', 2, 'Excellent. You talked to the user in your answer, made a real trade-off (speed over coverage) and defended it when I pushed. This would pass most APM panels I have sat on.', '{"Trim the first two minutes, get to the user faster"}'),
          ('case', 0, 'Good energy and you asked smart clarifying questions about the client''s goal. Clear communication throughout.', '{"Lay out your structure before diving into one branch","Do the math out loud, two of your numbers were off by 10x","Summarise with a recommendation, not a recap"}'),
          ('case', 1, 'MECE structure for the profitability case and you found the driver (rising delivery cost per order) quickly. Math was clean.', '{"Use the chart, you skipped the second data series","Lead with the answer in your final summary"}'),
          ('case', 2, 'Very strong case. Hypothesis-driven from minute two, math right first time, and a crisp recommendation with risks. Ready for final rounds.', '{"Slow down slightly when presenting numbers"}'),
          ('guesstimate', 0, 'Comfortable with numbers and did not panic when the first approach got stuck.', '{"Pick top-down or bottom-up and say it upfront","Sanity-check the final number against something you know","Round more aggressively to save time"}'),
          ('guesstimate', 1, 'Clean bottom-up estimate of daily orders for a dark store in Indiranagar. Good segmentation by household type.', '{"State assumptions before calculating","Do a quick sanity check at the end"}'),
          ('guesstimate', 2, 'Fast, structured and the sanity check against Swiggy''s public numbers was a great touch.', '{"Keep the same pace when the interviewer pushes back"}'),
          ('behavioural', 0, 'Genuine, likeable answers. The story about running your college fest logistics had good raw material.', '{"Use STAR, your answers skip the result","Quantify the impact in every story","Prepare a real failure story, not a disguised strength"}'),
          ('behavioural', 1, 'Good stories with numbers behind them. The conflict story with your manager at work was honest and well told.', '{"Shorten answers to about 2 minutes","Link each story back to the role you want"}'),
          ('behavioural', 2, 'Crisp, specific and self-aware. You owned your mistakes without over-apologising. Strong.', '{"Have one more leadership story ready for final rounds"}'),
          ('resume_deep_dive', 0, 'Your resume has strong material, especially the automation project at work.', '{"Know every number on your resume and how you got it","Be ready to explain your career switch in 30 seconds","Cut the generic skills line"}'),
          ('resume_deep_dive', 1, 'Handled follow-ups on every line well. The switch story into product makes sense now.', '{"Lead with impact, then the how","Pick 2 projects to go deep on, not 5"}'),
          ('resume_deep_dive', 2, 'Every line held up under follow-ups. You sound like someone who did the work, not someone describing it.', '{"Keep the 30-second intro exactly as it is"}'),
          ('hr', 0, 'Warm and confident. Good start to placement prep.', '{"Your tell-me-about-yourself runs 3 minutes, cut it to 90 seconds","Research the company before why-this-company, it sounded generic","Have two questions ready for the interviewer"}'),
          ('hr', 1, 'Much tighter intro this time and a specific why-this-company answer.', '{"Prepare a calm answer for salary expectations","Practise the weakness question once more"}'),
          ('hr', 2, 'Polished and natural. Nothing to fix for HR rounds.', '{"Use the same energy in the final round"}'),
          ('sales_roleplay', 0, 'Good opening and you built rapport quickly.', '{"Ask about the customer''s problem before pitching","Do not drop the price at the first objection","Close with a clear next step"}'),
          ('sales_roleplay', 1, 'Handled the "we already use a competitor" objection well by asking what they would change.', '{"Quantify the value in rupees, not features","Summarise and ask for the meeting"}'),
          ('sales_roleplay', 2, 'Excellent discovery and you closed for a follow-up demo naturally. Would hire for an inside sales role.', '{"Talk a little less in the first minute"}')
        ) t(f, band, strength, fixes)) fb
        where fb.f = coalesce(fmt, 'case') and fb.band = least(2, floor((avg - 1) / 1.0))::int;
        if not found then
          insert into public.feedback (session_id, communication, structure, role_knowledge, problem_solving, self_presentation, strengths, top_fixes, verdict, submitted_at)
          values (s, sc[1], sc[2], sc[3], sc[4], sc[5], 'Clear communication and good preparation.', '{"Structure your answer before you start"}', 'almost', at + interval '1 day');
        end if;
        if abs(hashtext(s::text || 'rate')) % 10 < 8 then
          insert into public.student_ratings (session_id, interviewer_rating, usefulness, comment, submitted_at)
          values (s, 4 + abs(hashtext(s::text || 'x')) % 2, 3 + abs(hashtext(s::text || 'y')) % 3,
                  (array[null, 'Really specific feedback, I know exactly what to practise.', 'Tough panel, felt like the real thing.',
                         'Loved the rewrite exercise at the end.', 'Would book again before finals.', null])[1 + abs(hashtext(s::text || 'z')) % 6],
                  at + interval '1 day');
        end if;
      end if;
      s := (select id from public.students where roll_no = x.roll);
    end loop;
  end loop;

  -- Upcoming bookings in real open times: most PGP students (placement season), some UG and Ascend.
  for x in select st.id sid, en.id eid, d.* from d_st d join public.students st on st.roll_no = d.roll join public.enrollments en on en.student_id = st.id
           where (d.prog = 'PGP' and abs(hashtext(d.roll || 'up')) % 10 < 7) or (d.prog <> 'PGP' and abs(hashtext(d.roll || 'up')) % 10 < 4) loop
    lvl := case x.prog when 'PGP' then 'pgp' when 'UG' then 'ug_intern' else 'ascend_senior' end;
    select a.id, a.interviewer_id, a.starts_at, i.formats into sl
    from public.availability_slots a join public.interviewers i on i.id = a.interviewer_id
    where a.status = 'open' and a.starts_at > now() + interval '1 day' and a.starts_at < now() + interval '14 days'
      and i.status = 'active' and i.is_demo and lvl = any (i.levels) and i.kind <> 'coach'
      and (select array_agg(t) from d_iv di, unnest(di.tracks) t where di.em = i.email::text) @> array[x.track]
    order by md5(x.roll || a.id::text) limit 1;
    continue when sl.id is null;
    update public.availability_slots set status = 'booked' where id = sl.id;
    insert into public.sessions (slot_id, interviewer_id, student_id, enrollment_id, format, scheduled_at, duration_min, mode, status, created_at)
    values (sl.id, sl.interviewer_id, x.sid, x.eid,
            case when x.track = 'pm' and 'product_sense' = any (sl.formats) then 'product_sense' when x.track = 'sales' then 'sales_roleplay'
                 when 'case' = any (sl.formats) then 'case' else sl.formats[1] end,
            sl.starts_at, 45, 'online', 'scheduled', now() - make_interval(days => abs(hashtext(x.roll)) % 5));
  end loop;

  -- Sai (real interviewer) gets three past product mocks with PM-track students and two upcoming bookings in his own open times.
  if sai is not null then
    for x in select st.id sid, en.id eid, d.roll from d_st d join public.students st on st.roll_no = d.roll join public.enrollments en on en.student_id = st.id
             where d.roll in ('PGP2601', 'PGP2604', 'PGP2608') loop
      select c.ts into at from cand c where c.iv = sai and c.ts < now() - interval '3 days' order by md5(x.roll || c.ts::text) limit 1;
      continue when at is null;
      delete from cand where iv = sai and ts = at;
      insert into public.sessions (interviewer_id, student_id, enrollment_id, format, scheduled_at, duration_min, mode, status, status_changed_at, created_at)
      values (sai, x.sid, x.eid, 'product_sense', at, 45, 'online', 'completed', at + interval '50 minutes', at - interval '6 days') returning id into s;
      insert into public.feedback (session_id, communication, structure, role_knowledge, problem_solving, self_presentation, strengths, top_fixes, verdict, submitted_at)
      values (s, 3, 3, 2, 3, 3, 'Good user focus on the AI interview-prep product question. You picked working professionals switching careers and stayed with them.',
              '{"Name a success metric before proposing features","Think about what the AI gets wrong and how the user recovers"}', 'almost', at + interval '1 day');
    end loop;
    for x in select st.id sid, en.id eid, d.roll from d_st d join public.students st on st.roll_no = d.roll join public.enrollments en on en.student_id = st.id
             where d.roll in ('PGP2602', 'PGP2606') loop
      select a.id, a.starts_at into sl from public.availability_slots a
      where a.interviewer_id = sai and a.status = 'open' and a.starts_at > now() + interval '1 day' and a.starts_at < now() + interval '10 days'
      order by md5(x.roll || a.id::text) limit 1;
      continue when sl.id is null;
      update public.availability_slots set status = 'booked' where id = sl.id;
      insert into public.sessions (slot_id, interviewer_id, student_id, enrollment_id, format, scheduled_at, duration_min, mode, status)
      values (sl.id, sai, x.sid, x.eid, 'product_sense', sl.starts_at, 45, 'online', 'scheduled');
    end loop;
  end if;

  -- Ops interviewer took December off.
  update public.interviewers set status = 'paused', away_from = current_date - 3, away_until = current_date + 20 where is_demo and full_name = 'Dev Chatterjee';
end $$;

select (select count(*) from public.students where is_demo) students, (select count(*) from public.interviewers where is_demo) interviewers,
       (select count(*) from public.sessions x join public.students s on s.id = x.student_id where s.is_demo) sessions,
       (select count(*) from public.sessions x join public.students s on s.id = x.student_id where s.is_demo and x.status = 'scheduled') upcoming,
       (select count(*) from public.feedback f join public.sessions x on x.id = f.session_id join public.students s on s.id = x.student_id where s.is_demo) feedback;
drop table if exists pg_temp.d_iv, pg_temp.d_st;
