-- Readiness board: every active student in exactly one state, plus where real interviews cluster in the next 21 days.
create or replace function public.admin_board() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_staff();
  return jsonb_build_object(
    'students', coalesce((select jsonb_agg(j order by (j->>'next_real') nulls last, j->>'full_name') from (
      select jsonb_build_object(
        'id', st.id, 'full_name', st.full_name, 'email', st.email, 'cohort', c.name,
        'held', m.held, 'last_at', m.last_at, 'upcoming', m.upcoming, 'verdict', m.verdict,
        'waiting_fb', m.waiting_fb, 'next_real', t.next_real, 'next_company', t.next_company, 'offer', t.offer,
        'state', case
          when t.offer then 'offer'
          when m.waiting_fb > 0 then 'waiting'
          when t.next_real is not null and t.next_real <= (now() at time zone 'Asia/Kolkata')::date + 14
               and m.upcoming is null and m.verdict is distinct from 'ready' then 'risk'
          when m.held = 0 and m.upcoming is null then 'new'
          when m.upcoming is null and m.last_at < now() - interval '21 days' then 'stalled'
          when m.verdict = 'ready' then 'ready'
          else 'practising' end) j
      from public.enrollments e
      join public.students st on st.id = e.student_id
      join public.cohorts c on c.id = e.cohort_id
      cross join lateral (
        select count(*) filter (where s.status = 'completed') held,
               max(s.scheduled_at) filter (where s.status = 'completed') last_at,
               min(s.scheduled_at) filter (where s.status = 'scheduled' and s.scheduled_at > now()) upcoming,
               (select f.verdict from public.sessions x join public.feedback f on f.session_id = x.id
                 where x.student_id = st.id order by x.scheduled_at desc limit 1) verdict,
               count(*) filter (where s.status in ('scheduled', 'completed')
                 and s.scheduled_at + make_interval(mins => s.duration_min) < now() - interval '24 hours'
                 and not exists (select 1 from public.feedback f where f.session_id = s.id)) waiting_fb
        from public.sessions s where s.student_id = st.id) m
      cross join lateral (
        select min(g.interview_on) filter (where g.interview_on >= (now() at time zone 'Asia/Kolkata')::date and g.stage not in ('closed', 'offer')) next_real,
               (array_agg(g.company::text order by g.interview_on) filter (where g.interview_on >= (now() at time zone 'Asia/Kolkata')::date and g.stage not in ('closed', 'offer')))[1] next_company,
               bool_or(g.stage = 'offer') is true offer
        from public.student_targets g where g.student_id = st.id) t
      where e.status = 'active') q), '[]'::jsonb),
    'demand', coalesce((select jsonb_agg(d order by (d->>'students')::int desc, d->>'company') from (
      select jsonb_build_object('company', g.company::text, 'role', g.role, 'students', count(distinct g.student_id),
        'first', min(g.interview_on),
        'covered', count(distinct g.student_id) filter (where exists (
          select 1 from public.sessions s where s.student_id = g.student_id and s.status in ('scheduled', 'completed')
            and s.scheduled_at > now() - interval '14 days' and s.scheduled_at::date <= g.interview_on))) d
      from public.student_targets g
      where g.interview_on between (now() at time zone 'Asia/Kolkata')::date and (now() at time zone 'Asia/Kolkata')::date + 21
        and g.stage not in ('closed', 'offer')
      group by g.company, g.role) z), '[]'::jsonb));
end $$;
revoke all on function public.admin_board() from public, anon;
grant execute on function public.admin_board() to authenticated;
