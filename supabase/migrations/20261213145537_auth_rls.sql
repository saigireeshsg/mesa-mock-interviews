-- Role helpers, auth linking, and row-level security.
-- Principle: the database enforces every access rule; the Next.js app is a thin client.

-- ---------- role helpers (SECURITY DEFINER so policies don't recurse into RLS) ----------
create or replace function app.role() returns public.user_role
language sql stable security definer set search_path = '' as $$
  select p.role from public.profiles p where p.id = auth.uid()
$$;

create or replace function app.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.role() = 'admin', false)
$$;

-- admin or leadership: may read everything
create or replace function app.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(app.role() in ('admin', 'leadership'), false)
$$;

create or replace function app.my_student_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.id from public.students s where s.user_id = auth.uid()
$$;

create or replace function app.my_interviewer_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select i.id from public.interviewers i where i.user_id = auth.uid()
$$;

-- An interviewer sees a student only if they share a non-cancelled session.
create or replace function app.interviewer_has_student(p_student uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sessions s
    where s.student_id = p_student
      and s.interviewer_id = app.my_interviewer_id()
      and s.status <> 'cancelled'
  )
$$;

create or replace function app.student_has_interviewer(p_interviewer uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.sessions s
    where s.interviewer_id = p_interviewer and s.student_id = app.my_student_id()
  )
$$;

grant execute on all functions in schema app to authenticated;

-- ---------- link auth users to imported records (magic-link flow) ----------
-- Admin imports students / invites interviewers by email; the first login links the account.
-- Admins are never created here: promote with an explicit UPDATE by the service role.
create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.user_role;
begin
  update public.students set user_id = new.id, invite_status = 'opened', updated_at = now()
   where email = new.email and user_id is null;
  if found then
    v_role := 'student';
  else
    update public.interviewers set user_id = new.id, updated_at = now()
     where email = new.email and user_id is null;
    if found then v_role := 'interviewer'; end if;
  end if;

  if v_role is not null then
    insert into public.profiles (id, role, email) values (new.id, v_role, new.email)
    on conflict (id) do nothing;
  end if;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_user();

-- ---------- updated_at ----------
create or replace function app.touch() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create trigger students_touch      before update on public.students        for each row execute function app.touch();
create trigger interviewers_touch  before update on public.interviewers    for each row execute function app.touch();
create trigger career_touch        before update on public.career_profiles for each row execute function app.touch();

-- ---------- grants ----------
-- Supabase grants ALL to anon/authenticated by default; tighten to the minimum and let RLS decide rows.
revoke all on all tables in schema public from anon, authenticated;

grant select on public.profiles, public.programs, public.cohorts, public."groups",
                public.students, public.enrollments, public.enrollment_groups,
                public.career_profiles, public.consents, public.interviewers,
                public.interviewer_programs, public.interviewer_commercials, public.interviewer_rates,
                public.availability_slots, public.sessions, public.feedback,
                public.student_ratings, public.audit_log
  to authenticated;

-- admin writes (rows still gated by RLS to admins)
grant insert, update, delete on public.programs, public.cohorts, public."groups",
                public.students, public.enrollments, public.enrollment_groups,
                public.interviewers, public.interviewer_programs,
                public.interviewer_commercials, public.interviewer_rates
  to authenticated;

-- self-service writes
grant insert, update on public.career_profiles, public.consents to authenticated;
grant insert, update, delete on public.availability_slots to authenticated;
grant insert, update on public.feedback to authenticated;
grant insert on public.student_ratings to authenticated;
-- sessions: no direct writes; use book_session / cancel_session / mark_session RPCs.

-- ---------- RLS ----------
alter table public.profiles                enable row level security;
alter table public.programs                enable row level security;
alter table public.cohorts                 enable row level security;
alter table public."groups"                enable row level security;
alter table public.students                enable row level security;
alter table public.enrollments             enable row level security;
alter table public.enrollment_groups       enable row level security;
alter table public.career_profiles         enable row level security;
alter table public.consents                enable row level security;
alter table public.interviewers            enable row level security;
alter table public.interviewer_programs    enable row level security;
alter table public.interviewer_commercials enable row level security;
alter table public.interviewer_rates       enable row level security;
alter table public.availability_slots      enable row level security;
alter table public.sessions                enable row level security;
alter table public.feedback                enable row level security;
alter table public.student_ratings         enable row level security;
alter table public.audit_log               enable row level security;

-- profiles
create policy profiles_self  on public.profiles for select using (id = auth.uid() or app.is_staff());

-- structure: readable by any signed-in user, writable by admins
create policy programs_read  on public.programs for select to authenticated using (true);
create policy programs_admin on public.programs for all    using (app.is_admin()) with check (app.is_admin());
create policy cohorts_read   on public.cohorts  for select to authenticated using (true);
create policy cohorts_admin  on public.cohorts  for all    using (app.is_admin()) with check (app.is_admin());
create policy groups_read    on public."groups" for select to authenticated using (true);
create policy groups_admin   on public."groups" for all    using (app.is_admin()) with check (app.is_admin());

-- students
create policy students_read on public.students for select using (
  app.is_staff() or id = app.my_student_id() or app.interviewer_has_student(id)
);
create policy students_admin on public.students for all using (app.is_admin()) with check (app.is_admin());
-- students may edit their own contact fields only (column grant below)
create policy students_self_update on public.students for update
  using (id = app.my_student_id()) with check (id = app.my_student_id());
revoke update on public.students from authenticated;
grant update (personal_email, phone, linkedin_url) on public.students to authenticated;
-- admins need full update: done via the import RPC (security definer) and service role.

-- enrollments
create policy enrollments_read on public.enrollments for select using (
  app.is_staff() or student_id = app.my_student_id()
);
create policy enrollments_admin on public.enrollments for all using (app.is_admin()) with check (app.is_admin());
create policy enrollment_groups_read on public.enrollment_groups for select using (
  app.is_staff() or exists (select 1 from public.enrollments e where e.id = enrollment_id and e.student_id = app.my_student_id())
);
create policy enrollment_groups_admin on public.enrollment_groups for all using (app.is_admin()) with check (app.is_admin());

-- career profile: owner rw, admin rw, staff r, booked interviewer r
create policy career_read on public.career_profiles for select using (
  app.is_staff() or student_id = app.my_student_id() or app.interviewer_has_student(student_id)
);
create policy career_write on public.career_profiles for insert with check (student_id = app.my_student_id() or app.is_admin());
create policy career_update on public.career_profiles for update
  using (student_id = app.my_student_id() or app.is_admin())
  with check (student_id = app.my_student_id() or app.is_admin());

-- consents: owner and staff only (interviewers never see them)
create policy consents_read on public.consents for select using (app.is_staff() or student_id = app.my_student_id());
create policy consents_write on public.consents for insert with check (student_id = app.my_student_id());
create policy consents_update on public.consents for update
  using (student_id = app.my_student_id()) with check (student_id = app.my_student_id());

-- interviewers
create policy interviewers_read on public.interviewers for select using (
  app.is_staff() or id = app.my_interviewer_id() or app.student_has_interviewer(id)
);
create policy interviewers_admin on public.interviewers for all using (app.is_admin()) with check (app.is_admin());
create policy interviewers_self_update on public.interviewers for update
  using (id = app.my_interviewer_id()) with check (id = app.my_interviewer_id());
revoke update on public.interviewers from authenticated;
grant update (phone, linkedin_url, organisation, designation, years_experience, city, timezone, languages,
              functions, formats, sectors, levels, modes, max_sessions_per_month)
  on public.interviewers to authenticated;
-- admin-only columns (status, is_paid, kind, is_internal) change through app.admin_update_interviewer().

create policy interviewer_programs_read on public.interviewer_programs for select using (
  app.is_staff() or interviewer_id = app.my_interviewer_id()
);
create policy interviewer_programs_admin on public.interviewer_programs for all using (app.is_admin()) with check (app.is_admin());

-- commercials and rates: admins only (PAN never leaves the admin role)
create policy commercials_admin on public.interviewer_commercials for all using (app.is_admin()) with check (app.is_admin());
create policy rates_admin       on public.interviewer_rates       for all using (app.is_admin()) with check (app.is_admin());

-- availability: interviewer manages own; anyone signed in can see open slots of active interviewers
create policy slots_read on public.availability_slots for select using (
  app.is_staff()
  or interviewer_id = app.my_interviewer_id()
  or (status = 'open' and starts_at > now()
      and exists (select 1 from public.interviewers i where i.id = interviewer_id and i.status = 'active'))
);
create policy slots_own_insert on public.availability_slots for insert
  with check ((interviewer_id = app.my_interviewer_id() and status = 'open') or app.is_admin());
create policy slots_own_update on public.availability_slots for update
  using ((interviewer_id = app.my_interviewer_id() and status = 'open') or app.is_admin())
  with check ((interviewer_id = app.my_interviewer_id() and status in ('open', 'withdrawn')) or app.is_admin());
create policy slots_own_delete on public.availability_slots for delete
  using ((interviewer_id = app.my_interviewer_id() and status = 'open') or app.is_admin());

-- sessions: read-only through RLS; writes through RPCs
create policy sessions_read on public.sessions for select using (
  app.is_staff() or student_id = app.my_student_id() or interviewer_id = app.my_interviewer_id()
);

-- feedback: the session's interviewer writes it once the session is completed
create policy feedback_read on public.feedback for select using (
  app.is_staff() or exists (
    select 1 from public.sessions s where s.id = session_id
      and (s.student_id = app.my_student_id() or s.interviewer_id = app.my_interviewer_id())
  )
);
create policy feedback_insert on public.feedback for insert with check (
  submitted_by = auth.uid() and exists (
    select 1 from public.sessions s where s.id = session_id
      and s.interviewer_id = app.my_interviewer_id() and s.status = 'completed'
  )
);
-- editable for 72h after submission
create policy feedback_update on public.feedback for update using (
  submitted_at > now() - interval '72 hours' and exists (
    select 1 from public.sessions s where s.id = session_id and s.interviewer_id = app.my_interviewer_id()
  )
) with check (submitted_by = auth.uid());

-- student ratings: the student rates a completed session once; interviewers do not see individual ratings
create policy ratings_read on public.student_ratings for select using (
  app.is_staff() or exists (select 1 from public.sessions s where s.id = session_id and s.student_id = app.my_student_id())
);
create policy ratings_insert on public.student_ratings for insert with check (
  exists (select 1 from public.sessions s where s.id = session_id
          and s.student_id = app.my_student_id() and s.status = 'completed')
);

-- audit log: admins read, nobody writes directly
create policy audit_read on public.audit_log for select using (app.is_admin());
