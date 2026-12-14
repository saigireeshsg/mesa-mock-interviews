-- What drives placement outcomes: where students struggle (skill x cohort), which mock types work,
-- which interviewer domains are short against student demand, and which companies students aim for.
create or replace function public.admin_drivers() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_staff();
  return jsonb_build_object(
    'skills', coalesce((select jsonb_agg(jsonb_build_object('cohort', z.cohort, 'n', z.n,
        'communication', z.c, 'structure', z.s, 'role_knowledge', z.r, 'problem_solving', z.p, 'self_presentation', z.pr) order by z.cohort)
      from (select c.name cohort, count(*) n,
              round(avg(f.communication), 1) c, round(avg(f.structure), 1) s, round(avg(f.role_knowledge), 1) r,
              round(avg(f.problem_solving), 1) p, round(avg(f.self_presentation), 1) pr
            from public.feedback f join public.sessions s on s.id = f.session_id
            join public.enrollments e on e.id = s.enrollment_id join public.cohorts c on c.id = e.cohort_id
            where s.scheduled_at > now() - interval '60 days' group by c.name) z), '[]'::jsonb),
    'formats', coalesce((select jsonb_agg(jsonb_build_object('format', z.format, 'held', z.held, 'upcoming', z.up, 'avg', z.avg, 'ready', z.ready) order by z.held + z.up desc)
      from (select s.format,
              count(*) filter (where s.status = 'completed' and s.scheduled_at > now() - interval '60 days') held,
              count(*) filter (where s.status = 'scheduled' and s.scheduled_at > now()) up,
              round(avg((f.communication + f.structure + f.role_knowledge + f.problem_solving + f.self_presentation) / 5.0), 1) avg,
              round(100.0 * count(*) filter (where f.verdict = 'ready') / nullif(count(f.session_id), 0)) ready
            from public.sessions s left join public.feedback f on f.session_id = s.id
            where s.status in ('completed', 'scheduled') and s.scheduled_at > now() - interval '60 days'
            group by s.format) z), '[]'::jsonb),
    'domains', coalesce((select jsonb_agg(jsonb_build_object('fn', d.fn, 'students', d.students, 'interviewers', d.ivs, 'open_14d', d.open14) order by d.students desc, d.fn)
      from (select fn,
              (select count(distinct cp.student_id) from public.career_profiles cp join public.enrollments e on e.student_id = cp.student_id and e.status = 'active'
                where fn = any (cp.target_roles)) students,
              (select count(*) from public.interviewers i where i.status = 'active' and fn = any (i.functions)) ivs,
              (select count(*) from public.availability_slots a join public.interviewers i on i.id = a.interviewer_id
                where i.status = 'active' and fn = any (i.functions) and a.status = 'open' and a.starts_at > now() and a.starts_at < now() + interval '14 days') open14
            from (select distinct unnest(target_roles) fn from public.career_profiles
                  union select distinct unnest(functions) from public.interviewers where status = 'active') u) d), '[]'::jsonb),
    'companies', coalesce((select jsonb_agg(jsonb_build_object('company', z.company, 'students', z.n, 'next', z.nxt, 'interviewing', z.iv, 'offers', z.off) order by z.n desc, z.company)
      from (select g.company::text company, count(distinct g.student_id) n,
              min(g.interview_on) filter (where g.interview_on >= (now() at time zone 'Asia/Kolkata')::date) nxt,
              count(*) filter (where g.stage in ('shortlisted', 'interviewing')) iv, count(*) filter (where g.stage = 'offer') off
            from public.student_targets g where g.stage <> 'closed' group by g.company::text order by 2 desc limit 12) z), '[]'::jsonb));
end $$;
revoke all on function public.admin_drivers() from public, anon;
grant execute on function public.admin_drivers() to authenticated;
