-- Demo data for walkthroughs. Every row is flagged is_demo (cohorts, students, interviewers);
-- sessions, feedback and ratings hang off those rows. Remove it all with:  select app.wipe_demo();
-- Re-running this file wipes the previous demo first. Emails are @example.com, so nobody real is contacted.
select app.wipe_demo();

do $$
declare
  pgp uuid := (select id from public.programs where code = 'PGP');
  ug  uuid := (select id from public.programs where code = 'UG');
  asc_ uuid := (select id from public.programs where code = 'ASC');
  c_pgp uuid; c_ug uuid; c_asc uuid; g_a uuid; g_b uuid;
  iv record; st record; s uuid; e uuid; sl record;
  k int; n int; r int; ability int; sc int[]; avg numeric; ivid uuid; fmt text; at timestamptz; stat public.session_status;
  sai uuid := (select id from public.interviewers where email = 'saigireesh30@gmail.com' and not is_demo);
  roles text[]; names text[];
begin
  -- cohorts and sections
  insert into public.cohorts (program_id, name, start_date, end_date, placement_window_start, placement_window_end, status, mock_quota, is_demo)
    values (pgp, 'PGP 2026-27 (demo)', '2026-06-01', '2027-05-31', '2027-01-10', '2027-04-30', 'active', 12, true) returning id into c_pgp;
  insert into public.cohorts (program_id, name, start_date, end_date, status, mock_quota, is_demo)
    values (ug, 'UG 2025-29 (demo)', '2025-08-01', '2029-05-31', 'active', 6, true) returning id into c_ug;
  insert into public.cohorts (program_id, name, start_date, end_date, placement_window_start, placement_window_end, status, mock_quota, is_demo)
    values (asc_, 'Ascend C4 (demo)', '2026-04-01', '2027-03-31', '2026-12-01', '2027-03-31', 'active', 4, true) returning id into c_asc;
  insert into public."groups" (cohort_id, kind, name) values (c_pgp, 'section', 'A') returning id into g_a;
  insert into public."groups" (cohort_id, kind, name) values (c_pgp, 'section', 'B') returning id into g_b;

  -- 15 made-up interviewers (fictional people; companies are only context for the demo)
  insert into public.interviewers (full_name, email, organisation, designation, kind, is_internal, functions, formats, levels, years_experience, city,
      past_companies, education, headline, highlights, target_companies, target_roles, interview_approach, status, max_sessions_per_month,
      weekly_hours, session_length_min, min_notice_hours, consent_at, onboarded_at, source, is_demo)
  select v.n, v.em, v.org, v.des, v.kind::public.interviewer_kind, v.internal, v.fn, v.fm, v.lv, v.yrs, v.city, v.past, v.edu, v.head, v.hl, v.tc, v.tr,
         v.appr, v.stat::public.interviewer_status, v.cap, v.hrs::jsonb, 45, 24, now() - interval '20 days', now() - interval '20 days', 'demo', true
  from (values
    ('Aditi Raman','aditi.raman@example.com','Razorpay','Senior Product Manager','expert',false,'{Product}'::text[],'{product_sense,case}'::text[],'{pgp}'::text[],8,'Bengaluru','{Flipkart,Swiggy}'::text[],'{"IIM Ahmedabad"}'::text[],'PM on payments. I run product sense rounds the way top startups do.','{"Hired 25+ PMs","Built checkout used by 5M merchants"}'::text[],'{Razorpay,CRED,Groww}'::text[],'{"Associate PM","Product Manager"}'::text[],'30 minutes on one product problem, then 10 minutes of straight feedback.','active',6,'{"tue":[["19:00","21:00"]],"sat":[["10:00","13:00"]]}'),
    ('Rohan Kapoor','rohan.kapoor@example.com','Zepto','Director of Growth','expert',false,'{Growth,Marketing}','{case,guesstimate}','{pgp,ascend_senior}',10,'Mumbai','{Dunzo,Myntra}','{"IIT Delhi"}','Growth lead in quick commerce. Expect numbers, fast.','{"Scaled a city launch to 1L orders a day"}','{Zepto,Swiggy,Blinkit}','{"Growth Manager"}','A live growth case with a guesstimate inside it.','active',5,'{"wed":[["19:00","21:00"]],"sun":[["10:00","12:00"]]}'),
    ('Neha Bhatia','neha.bhatia@example.com','Peak XV Partners','Vice President','expert',false,'{VC}','{case,resume_deep_dive}','{pgp}',7,'Bengaluru','{"McKinsey & Company"}','{"IIM Bangalore"}','Early-stage investor. I test how you think about markets and founders.','{"Led 6 seed investments"}','{"Peak XV Partners","Blume Ventures"}','{"VC Analyst"}','Pitch me a startup you would back, then defend it.','active',4,'{"thu":[["18:00","20:00"]],"sat":[["11:00","13:00"]]}'),
    ('Siddharth Iyer','siddharth.iyer@example.com','CRED','Chief of Staff to the CEO','cxo',false,'{"Founder''s Office",Strategy}','{case,behavioural}','{pgp,ug_intern}',6,'Bengaluru','{"Bain & Company"}','{"IIT Madras"}','Founder''s office for 4 years. I look for ownership and clear thinking.','{"Ran 3 zero-to-one projects for the CEO"}','{CRED,Zepto,Razorpay}','{"Founder''s Office Associate"}','A messy business problem, the kind a CEO hands you on a Monday.','active',6,'{"mon":[["19:00","21:00"]],"fri":[["19:00","21:00"]]}'),
    ('Meera Joshi','meera.joshi@example.com','Tiffin Labs','Founder & CEO','founder',false,'{"Founder''s Office",Ops}','{behavioural,case}','{pgp,ascend_senior}',12,'Pune','{Swiggy,Uber}','{"ISB Hyderabad"}','Second-time founder. I hire generalists and test for hustle.','{"Raised Series A in 2025"}','{"Early-stage startups"}','{"Founder''s Office","Ops Lead"}','We talk through a real week at a startup and what you would fix first.','active',4,'{"sat":[["09:00","12:00"]]}'),
    ('Arjun Malhotra','arjun.malhotra@example.com','Bain & Company','Principal','expert',false,'{Consulting,Strategy}','{case,guesstimate}','{pgp,ascend_senior}',9,'New Delhi','{}','{"ISB Hyderabad","IIT Kanpur"}','Consultant who has run 200+ case interviews.','{"Interviewer on campus panels for 6 years"}','{"Bain & Company","BCG","McKinsey & Company"}','{Consultant}','A classic interviewer-led case with a market sizing.','active',6,'{"tue":[["20:00","22:00"]],"sun":[["17:00","19:00"]]}'),
    ('Priya Nair','priya.nair@example.com','Meesho','Product Lead','expert',false,'{Product}','{product_sense,resume_deep_dive}','{pgp,ug_intern}',7,'Bengaluru','{Ola}','{"BITS Pilani"}','PM for Bharat users. I care about user empathy over frameworks.','{"Shipped seller onboarding used by 10L sellers"}','{Meesho,Flipkart}','{"Product Manager","Product Intern"}','Design a product for a user you have never met.','active',6,'{"wed":[["18:00","20:00"]],"sat":[["15:00","17:00"]]}'),
    ('Karan Sethi','karan.sethi@example.com','Groww','Head of Sales','expert',false,'{Sales}','{sales_roleplay,behavioural}','{ug_intern,pgp}',11,'Bengaluru','{Paytm}','{"SRCC Delhi"}','Built inside sales teams twice. Role-plays are real calls.','{"Grew a team from 5 to 120"}','{Groww,Razorpay}','{"Sales Associate","Business Development"}','A live sales call where I am a tough customer.','active',5,'{"thu":[["19:00","21:00"]]}'),
    ('Ananya Krishnan','ananya.krishnan@example.com','Rapido','Founder''s Office Associate','alumni',false,'{"Founder''s Office"}','{behavioural,resume_deep_dive}','{ug_intern,pgp}',2,'Bengaluru','{}','{"Mesa School of Business"}','Mesa alum. I sat where you sit a year ago.','{"Placed through Mesa in 2025"}','{Rapido,Zepto}','{"Founder''s Office Associate"}','Your resume, line by line, and the stories behind it.','active',8,'{"sun":[["10:00","13:00"]],"wed":[["20:00","21:30"]]}'),
    ('Vikram Desai','vikram.desai@example.com','Blume Ventures','Principal','expert',false,'{VC}','{case,resume_deep_dive}','{pgp,ascend_senior}',9,'Mumbai','{Goldman Sachs}','{"IIM Calcutta"}','Investor in consumer and fintech. Bring a thesis.','{"Board member at 4 startups"}','{"Blume Ventures","Peak XV Partners"}','{"VC Associate"}','Build an investment memo on the spot.','active',4,'{"fri":[["18:00","20:00"]]}'),
    ('Sneha Pillai','sneha.pillai@example.com','Swiggy','Senior Manager, Strategy','expert',false,'{Strategy,Ops}','{case,guesstimate}','{pgp,ug_intern}',6,'Bengaluru','{"Bain & Company"}','{"IIM Lucknow"}','Strategy at Swiggy. I like structured answers with numbers.','{"Owned the Instamart city expansion plan"}','{Swiggy,Zepto}','{"Strategy Associate","Business Analyst"}','A business case with real data on one slide.','active',6,'{"mon":[["18:00","20:00"]],"sat":[["10:00","12:00"]]}'),
    ('Rahul Verma','rahul.verma@example.com','Freshworks','Product Marketing Lead','expert',false,'{Marketing,Growth}','{case,behavioural}','{pgp,ascend_senior}',8,'Chennai','{Zoho}','{"MICA Ahmedabad"}','B2B SaaS marketer. I test positioning and storytelling.','{"Launched 3 products globally"}','{Freshworks,Zoho}','{"Product Marketing Manager"}','Position a product for a new market in 20 minutes.','profile_complete',4,'{"thu":[["18:00","20:00"]]}'),
    ('Ishaan Gupta','ishaan.gupta@example.com','Northbeam Robotics','Co-founder','founder',false,'{"Founder''s Office",Product}','{behavioural,product_sense}','{ug_intern,pgp}',5,'Hyderabad','{Uber}','{"IIT Bombay"}','Hardware founder. I hire people who ship.','{"Built a robotics startup to 40 people"}','{"Early-stage startups"}','{"Founder''s Office","Product Intern"}','Tell me about something you built, and what broke.','active',4,'{"sat":[["16:00","18:00"]]}'),
    ('Tanvi Shah','tanvi.shah@example.com','Mesa School of Business','Career Coach','coach',true,'{"Founder''s Office",Strategy}','{hr,behavioural,resume_deep_dive}','{ug_intern,pgp,ascend_senior}',10,'Bengaluru','{"Teach For India"}','{"TISS Mumbai"}','Mesa career coach. HR rounds and your story, sharpened.','{"Coached 300+ students"}','{}','{}','A full HR round, then a rewrite of your answer together.','active',10,'{"mon":[["10:00","13:00"]],"wed":[["10:00","13:00"]],"fri":[["10:00","13:00"]]}'),
    ('Dev Chatterjee','dev.chatterjee@example.com','Urban Company','Head of Operations','expert',false,'{Ops}','{case,guesstimate}','{ascend_senior,pgp}',13,'Gurugram','{Delhivery}','{"XLRI Jamshedpur"}','Ops leader. I test how you run a team on a bad day.','{"Runs ops across 40 cities"}','{"Urban Company",Delhivery}','{"Ops Manager"}','An ops fire drill, then how you would stop it happening again.','paused',4,'{"sun":[["18:00","20:00"]]}')
  ) as v(n, em, org, des, kind, internal, fn, fm, lv, yrs, city, past, edu, head, hl, tc, tr, appr, stat, cap, hrs);

  insert into public.interviewer_programs (interviewer_id, program_id)
  select i.id, p.id from public.interviewers i join public.programs p
    on (p.code = 'PGP' and 'pgp' = any (i.levels)) or (p.code = 'UG' and 'ug_intern' = any (i.levels)) or (p.code = 'ASC' and 'ascend_senior' = any (i.levels))
  where i.is_demo on conflict do nothing;
  perform app.regenerate_slots(i.id) from public.interviewers i where i.is_demo and i.status = 'active';

  -- 30 students, 10 per program
  names := array[
    'Aarav Menon','Diya Sharma','Kabir Reddy','Isha Kulkarni','Vihaan Bose','Saanvi Agarwal','Reyansh Pillai','Anika Rao','Arnav Jain','Myra Desai',
    'Advait Nair','Kiara Mehta','Dhruv Saxena','Navya Iyer','Ayaan Khanna','Pari Chopra','Yash Thakur','Riya Banerjee','Shaurya Goel','Tara Sinha',
    'Nikhil Hegde','Pooja Venkatesh','Aman Bhalla','Shreya Ghosh','Karthik Subramanian','Neha Arora','Rajat Mishra','Divya Kamath','Sameer Qureshi','Lavanya Rao'];
  for n in 1..30 loop
    insert into public.students (roll_no, full_name, email, invite_status, profile_completed_at, is_demo)
    values (format('DEMO-%s-%s', case when n <= 10 then 'PGP' when n <= 20 then 'UG' else 'ASC' end, lpad(((n - 1) % 10 + 1)::text, 2, '0')),
            names[n], lower(replace(names[n], ' ', '.')) || '@example.com', 'completed', now() - interval '30 days', true)
    returning id into s;
    insert into public.enrollments (student_id, cohort_id, current_term, status, placement_status)
    values (s, case when n <= 10 then c_pgp when n <= 20 then c_ug else c_asc end, case when n <= 10 then 2 when n <= 20 then 3 else 2 end, 'active', 'opted_in')
    returning id into e;
    if n <= 10 then insert into public.enrollment_groups values (e, case when n % 2 = 1 then g_a else g_b end); end if;
    roles := case (n % 5)
      when 0 then '{"Product Manager","Associate PM"}' when 1 then '{"Founder''s Office Associate"}' when 2 then '{"VC Analyst"}'
      when 3 then '{"Growth Manager","Marketing Associate"}' else '{"Strategy Associate","Consultant"}' end;
    insert into public.career_profiles (student_id, target_roles, target_sectors, work_experience_months, last_company)
    values (s, roles, case (n % 3) when 0 then '{Fintech,SaaS}'::text[] when 1 then '{"Consumer tech","Quick commerce"}'::text[] else '{Edtech,"Venture capital"}'::text[] end,
            case when n <= 10 then 12 + (n * 7) % 30 when n <= 20 then 0 else 60 + (n * 13) % 60 end,
            case when n <= 10 then (array['Deloitte','TCS','Infosys','EY','Accenture'])[n % 5 + 1] when n <= 20 then null
                 else (array['HUL','ICICI Bank','Wipro','Amazon','Asian Paints'])[n % 5 + 1] end)
    on conflict (student_id) do nothing;
    insert into public.consents (student_id, recording_ok, share_feedback_ok, ai_analysis_ok) values (s, true, true, n % 4 <> 0) on conflict do nothing;
  end loop;

  -- past mocks, with feedback that improves over attempts
  for st in
    select x.id sid, en.id eid, p.code, row_number() over (order by x.roll_no) rn
    from public.students x join public.enrollments en on en.student_id = x.id join public.cohorts c on c.id = en.cohort_id join public.programs p on p.id = c.program_id
    where x.is_demo
  loop
    ability := abs(hashtext(st.sid::text)) % 3;
    n := case st.code when 'PGP' then 2 + abs(hashtext(st.sid::text || 'n')) % 4 when 'UG' then abs(hashtext(st.sid::text || 'n')) % 3 else 1 + abs(hashtext(st.sid::text || 'n')) % 3 end;
    for k in 1..n loop
      select i.id, i.formats into iv from public.interviewers i
      where i.is_demo and i.status <> 'invited'
        and ((st.code = 'PGP' and 'pgp' = any (i.levels)) or (st.code = 'UG' and 'ug_intern' = any (i.levels)) or (st.code = 'ASC' and 'ascend_senior' = any (i.levels)))
      order by md5(st.sid::text || k::text || i.id::text) limit 1;
      ivid := iv.id;
      fmt := iv.formats[1 + (k % greatest(cardinality(iv.formats), 1))];
      if ivid = sai then fmt := 'product_sense'; end if;
      at := date_trunc('day', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata'
            - make_interval(days => (n - k) * 9 + 3 + abs(hashtext(st.sid::text || k)) % 4) + make_interval(hours => 18 + abs(hashtext(st.sid::text || k || 'h')) % 3);
      r := abs(hashtext(st.sid::text || k::text || 'r')) % 100;
      stat := case when r < 7 then 'no_show_student' when r < 11 then 'cancelled' else 'completed' end;
      insert into public.sessions (interviewer_id, student_id, enrollment_id, format, scheduled_at, duration_min, mode, status, status_changed_at, cancel_reason, created_at)
      values (ivid, st.sid, st.eid, coalesce(fmt, 'case'), at, 45, 'online', stat, at + interval '1 hour',
              case when stat = 'cancelled' then 'Student had a clash with a class' end, at - interval '5 days')
      returning id into s;
      if stat = 'completed' and not (k = n and r % 5 = 0) then
        sc := array(select least(4, greatest(1, 2 + ability + (k - 1) / 2 + (abs(hashtext(s::text || d)) % 3) - 1)) from unnest(array['a','b','c','d','e']) d);
        avg := (sc[1] + sc[2] + sc[3] + sc[4] + sc[5]) / 5.0;
        insert into public.feedback (session_id, communication, structure, role_knowledge, problem_solving, self_presentation, strengths, top_fixes, verdict, submitted_at)
        values (s, sc[1], sc[2], sc[3], sc[4], sc[5],
          (array['Clear opening and a confident close.','Good instinct for the user problem; asked smart clarifying questions.',
                 'Structured the case well and kept the math clean.','Strong stories with real numbers behind them.',
                 'Calm under pressure and recovered well after a wrong turn.'])[1 + abs(hashtext(s::text)) % 5],
          string_to_array((array['State your structure before diving in|Size the market before picking a segment',
                 'Lead with the answer, then the reasons|Cut filler words in the first minute',
                 'Tie your metric back to the business goal|Prioritise with a clear trade-off',
                 'Quantify impact in each resume story',
                 'Ask one clarifying question before solving|Summarise at the end in three lines|Practise two guesstimates a week'])[1 + abs(hashtext(s::text || 'f')) % 5], '|'),
          case when avg < 2.3 then 'not_ready' when avg < 3.2 then 'almost' else 'ready' end::public.readiness_verdict,
          at + interval '1 day');
        insert into public.student_ratings (session_id, interviewer_rating, usefulness, comment, submitted_at)
        values (s, 4 + abs(hashtext(s::text || 'x')) % 2, 3 + abs(hashtext(s::text || 'y')) % 3,
                (array[null, 'Very practical feedback.', 'Tough but fair.', 'Wish it was longer!'])[1 + abs(hashtext(s::text || 'z')) % 4], at + interval '2 days');
      end if;
    end loop;
  end loop;

  -- upcoming bookings: about half the students, in real open slots (demo interviewers, plus 2 on Sai)
  for st in
    select x.id sid, en.id eid, p.code, row_number() over (order by x.roll_no) rn
    from public.students x join public.enrollments en on en.student_id = x.id join public.cohorts c on c.id = en.cohort_id join public.programs p on p.id = c.program_id
    where x.is_demo and abs(hashtext(x.id::text || 'up')) % 2 = 0 or (x.is_demo and x.roll_no in ('DEMO-PGP-01', 'DEMO-PGP-02'))
  loop
    select a.id, a.interviewer_id, a.starts_at, i.formats into sl
    from public.availability_slots a join public.interviewers i on i.id = a.interviewer_id
    where a.status = 'open' and a.starts_at > now() + interval '1 day' and a.starts_at < now() + interval '16 days'
      and i.status = 'active'
      and i.is_demo and ((st.code = 'PGP' and 'pgp' = any (i.levels)) or (st.code = 'UG' and 'ug_intern' = any (i.levels)) or (st.code = 'ASC' and 'ascend_senior' = any (i.levels)))
    order by md5(st.sid::text || a.id::text) limit 1;
    continue when sl.id is null;
    update public.availability_slots set status = 'booked' where id = sl.id;
    insert into public.sessions (slot_id, interviewer_id, student_id, enrollment_id, format, scheduled_at, duration_min, mode, status)
    values (sl.id, sl.interviewer_id, st.sid, st.eid, coalesce(sl.formats[1], 'product_sense'), sl.starts_at, 45, 'online', 'scheduled');
  end loop;

  -- Sai (real interviewer) gets three past demo mocks and two upcoming bookings in his own open times.
  if sai is not null then
    for st in select x.id sid from public.students x where x.is_demo and x.roll_no in ('DEMO-PGP-01','DEMO-PGP-02','DEMO-PGP-03') loop
      update public.sessions set interviewer_id = sai, format = 'product_sense'
      where id = (select id from public.sessions where student_id = st.sid and status = 'completed' and slot_id is null order by scheduled_at limit 1);
    end loop;
    for st in select x.id sid, en.id eid from public.students x join public.enrollments en on en.student_id = x.id
              where x.is_demo and x.roll_no in ('DEMO-PGP-04','DEMO-PGP-05') loop
      select a.id, a.starts_at into sl from public.availability_slots a
      where a.interviewer_id = sai and a.status = 'open' and a.starts_at > now() + interval '1 day' order by md5(st.sid::text || a.id::text) limit 1;
      continue when sl.id is null;
      update public.availability_slots set status = 'booked' where id = sl.id;
      insert into public.sessions (slot_id, interviewer_id, student_id, enrollment_id, format, scheduled_at, duration_min, mode, status)
      values (sl.id, sai, st.sid, st.eid, 'product_sense', sl.starts_at, 45, 'online', 'scheduled');
    end loop;
  end if;
end $$;

select (select count(*) from public.students where is_demo) students, (select count(*) from public.interviewers where is_demo) interviewers,
       (select count(*) from public.sessions x join public.students s on s.id = x.student_id where s.is_demo) sessions,
       (select count(*) from public.feedback f join public.sessions x on x.id = f.session_id join public.students s on s.id = x.student_id where s.is_demo) feedback;
