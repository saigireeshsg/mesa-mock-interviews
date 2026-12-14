-- Internships a student is going for. Drives targeted mocks and the student's plan.
create table public.student_targets (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.students(id) on delete cascade,
  company extensions.citext not null check (length(company) between 1 and 80),
  role text not null check (length(role) between 1 and 80),
  rounds text[] not null default '{}',
  interview_on date,
  stage text not null default 'applied' check (stage in ('applied','shortlisted','interviewing','offer','closed')),
  created_at timestamptz not null default now()
);
create index on public.student_targets (student_id);
alter table public.student_targets enable row level security;
grant select, insert, update, delete on public.student_targets to authenticated;
create policy targets_read on public.student_targets for select using (app.is_staff() or student_id = app.my_student_id() or app.interviewer_has_student(student_id));
create policy targets_write on public.student_targets for insert with check (student_id = app.my_student_id());
create policy targets_update on public.student_targets for update using (student_id = app.my_student_id()) with check (student_id = app.my_student_id());
create policy targets_delete on public.student_targets for delete using (student_id = app.my_student_id());

-- AI coach read-out per student (mistake map), rebuilt by the server when new feedback lands.
create table public.student_coach (
  student_id uuid primary key references public.students(id) on delete cascade,
  data jsonb not null,
  feedback_count int not null,
  built_at timestamptz not null default now()
);
alter table public.student_coach enable row level security;
grant select on public.student_coach to authenticated;
create policy coach_read on public.student_coach for select using (app.is_staff() or student_id = app.my_student_id());

-- Matching needs the interviewer's companies and sectors to explain "why this person".
create or replace function public.student_match() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := app.require_student(); lvl text; want text[];
begin
  select case p.code when 'PGP' then 'pgp' when 'UG' then 'ug_intern' else 'ascend_senior' end into lvl
  from public.enrollments e join public.cohorts c on c.id = e.cohort_id join public.programs p on p.id = c.program_id
  where e.student_id = v and e.status = 'active' order by e.created_at desc limit 1;
  want := app.student_functions(v);
  return coalesce((
    select jsonb_agg(row order by (row->>'fit')::int desc, row->>'next_slot' nulls last)
    from (
      select jsonb_build_object(
        'id', i.id, 'booking_slug', i.booking_slug, 'full_name', i.full_name, 'designation', i.designation,
        'organisation', i.organisation, 'photo_url', i.photo_url, 'headline', i.headline, 'kind', i.kind,
        'functions', i.functions, 'formats', i.formats, 'interview_approach', i.interview_approach,
        'past_companies', coalesce(i.past_companies, '{}'), 'target_companies', coalesce(i.target_companies, '{}'),
        'sectors', coalesce(i.sectors, '{}'), 'years_experience', i.years_experience,
        'fit', (select count(*) from unnest(i.functions) f where f = any (want)),
        'met', (select count(*) from public.sessions x where x.interviewer_id = i.id and x.student_id = v and x.status = 'completed'),
        'next_slot', (select min(s.starts_at) from public.availability_slots s
                      where s.interviewer_id = i.id and s.status = 'open'
                        and s.starts_at > now() + make_interval(hours => i.min_notice_hours) and s.starts_at < now() + interval '21 days'),
        'open_count', (select count(*) from public.availability_slots s
                       where s.interviewer_id = i.id and s.status = 'open'
                         and s.starts_at > now() + make_interval(hours => i.min_notice_hours) and s.starts_at < now() + interval '21 days')
      ) as row
      from public.interviewers i
      where i.status = 'active' and i.consent_at is not null and (lvl is null or lvl = any (i.levels) or cardinality(i.levels) = 0)
    ) t), '[]'::jsonb);
end $$;
