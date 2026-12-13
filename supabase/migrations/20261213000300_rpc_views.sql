-- Business rules as RPCs (callable via supabase.rpc) and reporting views.
-- Every RPC is SECURITY DEFINER and does its own authorization first.

-- ---------- generic guards ----------
create or replace function app.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_admin() then
    raise exception 'admin only' using errcode = '42501';
  end if;
end $$;

create or replace function app.require_staff() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
end $$;

-- ---------- R4/R5: CSV import (idempotent upsert by roll_no) ----------
-- p_rows: [{roll_no, full_name, email, superset_id?, phone?, personal_email?, group?, current_term?}, ...]
-- Dry run returns the preview; a real run applies only the valid rows and reports the rest.
create or replace function public.import_students(p_cohort uuid, p_rows jsonb, p_dry_run boolean default true)
returns table (row_no int, roll_no text, action text, error text)
language plpgsql security definer set search_path = '' as $$
declare
  r          record;
  v_err      text;
  v_student  uuid;
  v_enroll   uuid;
  v_group    uuid;
  v_exists   boolean;
begin
  perform app.require_admin();
  if not exists (select 1 from public.cohorts c where c.id = p_cohort) then
    raise exception 'unknown cohort %', p_cohort using errcode = '22023';
  end if;
  if jsonb_typeof(p_rows) <> 'array' then
    raise exception 'p_rows must be a JSON array' using errcode = '22023';
  end if;

  for r in
    with src as (
      select (t.ord)::int as n,
             nullif(btrim(t.j->>'roll_no'), '')        as roll_no,
             nullif(btrim(t.j->>'full_name'), '')      as full_name,
             lower(nullif(btrim(t.j->>'email'), ''))   as email,
             nullif(btrim(t.j->>'superset_id'), '')    as superset_id,
             nullif(btrim(t.j->>'phone'), '')          as phone,
             lower(nullif(btrim(t.j->>'personal_email'), '')) as personal_email,
             nullif(btrim(t.j->>'group'), '')          as grp,
             nullif(btrim(t.j->>'current_term'), '')   as term
      from jsonb_array_elements(p_rows) with ordinality as t(j, ord)
    )
    select s.*,
           count(*) over (partition by s.roll_no) as roll_dupes,
           count(*) over (partition by s.email)   as email_dupes
    from src s order by s.n
  loop
    v_err := null;
    v_group := null;

    if r.roll_no is null or r.full_name is null or r.email is null then
      v_err := 'missing required field (roll_no, full_name, email)';
    elsif r.email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      v_err := 'invalid email';
    elsif r.personal_email is not null and r.personal_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      v_err := 'invalid personal_email';
    elsif r.roll_dupes > 1 then
      v_err := 'duplicate roll_no in file';
    elsif r.email_dupes > 1 then
      v_err := 'duplicate email in file';
    elsif r.term is not null and r.term !~ '^\d{1,2}$' then
      v_err := 'current_term must be a number';
    elsif exists (select 1 from public.students s where s.email = r.email::extensions.citext and s.roll_no <> r.roll_no) then
      v_err := 'email already belongs to another roll_no';
    elsif r.superset_id is not null and exists (
            select 1 from public.students s where s.superset_id = r.superset_id and s.roll_no <> r.roll_no) then
      v_err := 'superset_id already belongs to another roll_no';
    elsif exists (
            select 1 from public.students s join public.enrollments e on e.student_id = s.id
            where s.roll_no = r.roll_no and e.status = 'active' and e.cohort_id <> p_cohort) then
      v_err := 'student is active in another cohort; change that enrollment first';
    end if;

    if v_err is null and r.grp is not null then
      select g.id into v_group from public."groups" g where g.cohort_id = p_cohort and g.name = r.grp;
      if v_group is null then v_err := format('unknown group "%s"', r.grp); end if;
    end if;

    v_exists := exists (select 1 from public.students s where s.roll_no = r.roll_no);
    row_no := r.n; roll_no := r.roll_no; error := v_err;
    action := case when v_err is not null then 'error' when v_exists then 'update' else 'insert' end;

    if v_err is null and not p_dry_run then
      insert into public.students as s (roll_no, superset_id, full_name, email, personal_email, phone)
      values (r.roll_no, r.superset_id, r.full_name, r.email, r.personal_email, r.phone)
      on conflict on constraint students_roll_no_key do update
        set full_name      = excluded.full_name,
            email          = excluded.email,
            superset_id    = coalesce(excluded.superset_id, s.superset_id),
            personal_email = coalesce(excluded.personal_email, s.personal_email),
            phone          = coalesce(excluded.phone, s.phone)
      returning s.id into v_student;

      insert into public.enrollments as e (student_id, cohort_id, current_term)
      values (v_student, p_cohort, r.term::int)
      on conflict (student_id, cohort_id) do update
        set current_term = coalesce(excluded.current_term, e.current_term)
      returning e.id into v_enroll;

      if v_group is not null then
        insert into public.enrollment_groups (enrollment_id, group_id)
        values (v_enroll, v_group) on conflict do nothing;
      end if;
    end if;

    return next;
  end loop;
end $$;

-- R6: the app sends magic links with the service role, then records it here.
create or replace function public.mark_students_invited(p_student_ids uuid[])
returns int language plpgsql security definer set search_path = '' as $$
declare v int;
begin
  perform app.require_admin();
  update public.students
     set invite_status = case when invite_status = 'not_invited' then 'invited' else invite_status end,
         invited_at = now()
   where id = any (p_student_ids) and invite_status <> 'completed';
  get diagnostics v = row_count;
  return v;
end $$;

-- Profile is complete once target roles, a resume and consent exist.
create or replace function app.refresh_profile_completion() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.students s
     set profile_completed_at = coalesce(s.profile_completed_at, now()),
         invite_status = 'completed'
   where s.id = new.student_id
     and exists (select 1 from public.career_profiles c
                 where c.student_id = s.id and cardinality(c.target_roles) > 0 and c.resume_path is not null)
     and exists (select 1 from public.consents k where k.student_id = s.id);
  return new;
end $$;

create trigger career_completion  after insert or update on public.career_profiles
  for each row execute function app.refresh_profile_completion();
create trigger consent_completion after insert or update on public.consents
  for each row execute function app.refresh_profile_completion();

-- Resume uploads bump the version automatically.
create or replace function app.bump_resume_version() returns trigger language plpgsql as $$
begin
  if new.resume_path is distinct from old.resume_path and new.resume_path is not null then
    new.resume_version := old.resume_version + 1;
  end if;
  return new;
end $$;
create trigger career_resume_version before update on public.career_profiles
  for each row execute function app.bump_resume_version();
create or replace function app.init_resume_version() returns trigger language plpgsql as $$
begin
  new.resume_version := case when new.resume_path is null then 0 else 1 end;
  return new;
end $$;
create trigger career_resume_version_init before insert on public.career_profiles
  for each row execute function app.init_resume_version();

-- ---------- R12/R13: admin-only interviewer fields ----------
create or replace function public.admin_update_interviewer(
  p_id uuid,
  p_status public.interviewer_status default null,
  p_is_paid boolean default null,
  p_kind public.interviewer_kind default null,
  p_is_internal boolean default null
) returns public.interviewers
language plpgsql security definer set search_path = '' as $$
declare v public.interviewers;
begin
  perform app.require_admin();
  if p_is_paid and not exists (select 1 from public.interviewer_rates r where r.interviewer_id = p_id) then
    raise exception 'set a rate before marking an interviewer as paid' using errcode = '22023';
  end if;
  update public.interviewers i
     set status      = coalesce(p_status, i.status),
         is_paid     = coalesce(p_is_paid, i.is_paid),
         kind        = coalesce(p_kind, i.kind),
         is_internal = coalesce(p_is_internal, i.is_internal)
   where i.id = p_id
  returning * into v;
  if v.id is null then raise exception 'unknown interviewer' using errcode = 'P0002'; end if;
  return v;
end $$;

-- ---------- quota ----------
create or replace function app.enrollment_quota(p_enrollment uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(c.mock_quota, p.default_mock_quota)
  from public.enrollments e
  join public.cohorts c on c.id = e.cohort_id
  join public.programs p on p.id = c.program_id
  where e.id = p_enrollment
$$;

-- Sessions that consume quota: student no-shows count; interviewer no-shows and cancellations don't.
create or replace function app.enrollment_mocks_used(p_enrollment uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int from public.sessions s
  where s.enrollment_id = p_enrollment
    and s.status in ('scheduled', 'completed', 'no_show_student')
$$;

-- ---------- R15/R19: booking ----------
create or replace function public.book_session(
  p_slot uuid,
  p_student uuid,
  p_format text,
  p_override_quota boolean default false,
  p_meeting_url text default null
) returns public.sessions
language plpgsql security definer set search_path = '' as $$
declare
  v_slot   public.availability_slots;
  v_iv     public.interviewers;
  v_enr    public.enrollments;
  v_rate   numeric(10,2);
  v_cur    char(3);
  v_month  int;
  v_sess   public.sessions;
begin
  -- who may book: an admin for anyone, a student only for themselves
  if not (app.is_admin() or (app.role() = 'student' and p_student = app.my_student_id())) then
    raise exception 'not allowed to book for this student' using errcode = '42501';
  end if;
  if p_override_quota and not app.is_admin() then
    raise exception 'only admins can override quota' using errcode = '42501';
  end if;
  if coalesce(btrim(p_format), '') = '' then
    raise exception 'format is required' using errcode = '22023';
  end if;

  select * into v_slot from public.availability_slots where id = p_slot for update;
  if v_slot.id is null then raise exception 'unknown slot' using errcode = 'P0002'; end if;
  if v_slot.status <> 'open' then raise exception 'slot is not open' using errcode = 'P0001'; end if;
  if v_slot.starts_at <= now() then raise exception 'slot is in the past' using errcode = 'P0001'; end if;

  select * into v_iv from public.interviewers where id = v_slot.interviewer_id;
  if v_iv.status <> 'active' then raise exception 'interviewer is not active' using errcode = 'P0001'; end if;
  if cardinality(v_iv.formats) > 0 and not (p_format = any (v_iv.formats)) then
    raise exception 'interviewer does not take format %', p_format using errcode = 'P0001';
  end if;

  select * into v_enr from public.enrollments
   where student_id = p_student and status = 'active';
  if v_enr.id is null then raise exception 'student has no active enrollment' using errcode = 'P0001'; end if;
  if v_enr.placement_status = 'opted_out' then
    raise exception 'student has opted out of placements' using errcode = 'P0001';
  end if;

  if not p_override_quota and app.enrollment_mocks_used(v_enr.id) >= app.enrollment_quota(v_enr.id) then
    raise exception 'mock quota exhausted' using errcode = 'P0001';
  end if;

  -- student cannot hold two overlapping sessions
  if exists (select 1 from public.sessions s
             where s.student_id = p_student and s.status = 'scheduled'
               and tstzrange(s.scheduled_at, s.scheduled_at + make_interval(mins => s.duration_min))
                   && tstzrange(v_slot.starts_at, v_slot.ends_at)) then
    raise exception 'student already has a session at this time' using errcode = 'P0001';
  end if;

  -- interviewer monthly cap (calendar month, IST)
  select count(*) into v_month from public.sessions s
   where s.interviewer_id = v_iv.id
     and s.status in ('scheduled', 'completed', 'no_show_student')
     and date_trunc('month', s.scheduled_at at time zone 'Asia/Kolkata')
       = date_trunc('month', v_slot.starts_at at time zone 'Asia/Kolkata');
  if v_month >= v_iv.max_sessions_per_month then
    raise exception 'interviewer has reached the monthly session cap' using errcode = 'P0001';
  end if;

  if v_iv.is_paid then
    select r.amount into v_rate from public.interviewer_rates r
     where r.interviewer_id = v_iv.id and r.format in (p_format, '*')
     order by (r.format = p_format) desc limit 1;
    select coalesce(c.currency, 'INR') into v_cur from public.interviewer_commercials c where c.interviewer_id = v_iv.id;
    if v_rate is null then raise exception 'paid interviewer has no rate for %', p_format using errcode = 'P0001'; end if;
  end if;

  update public.availability_slots set status = 'booked' where id = v_slot.id;
  update public.interviewers set last_asked_at = now() where id = v_iv.id;

  insert into public.sessions (slot_id, interviewer_id, student_id, enrollment_id, format, scheduled_at,
                               duration_min, mode, meeting_url, is_paid, rate_amount, currency,
                               quota_override, booked_by)
  values (v_slot.id, v_iv.id, p_student, v_enr.id, p_format, v_slot.starts_at,
          (extract(epoch from v_slot.ends_at - v_slot.starts_at) / 60)::int, v_slot.mode, p_meeting_url,
          v_iv.is_paid, v_rate, coalesce(v_cur, case when v_iv.is_paid then 'INR' end),
          p_override_quota, auth.uid())
  returning * into v_sess;
  return v_sess;
end $$;

-- ---------- R17: cancel / reschedule (cancel + rebook) ----------
create or replace function public.cancel_session(p_session uuid, p_reason text)
returns public.sessions
language plpgsql security definer set search_path = '' as $$
declare v public.sessions;
begin
  select * into v from public.sessions where id = p_session for update;
  if v.id is null then raise exception 'unknown session' using errcode = 'P0002'; end if;
  if not (app.is_admin() or v.student_id = app.my_student_id() or v.interviewer_id = app.my_interviewer_id()) then
    raise exception 'not your session' using errcode = '42501';
  end if;
  if v.status <> 'scheduled' then raise exception 'only scheduled sessions can be cancelled' using errcode = 'P0001'; end if;
  if coalesce(btrim(p_reason), '') = '' then raise exception 'reason is required' using errcode = '22023'; end if;

  update public.sessions
     set status = 'cancelled', cancel_reason = p_reason, status_changed_at = now(),
         late_cancel = (scheduled_at - now() < interval '12 hours')
   where id = v.id
  returning * into v;

  -- give the slot back if it is still in the future
  update public.availability_slots set status = 'open'
   where id = v.slot_id and starts_at > now();
  -- free the slot for rebooking (sessions.slot_id is unique)
  update public.sessions set slot_id = null where id = v.id returning * into v;
  return v;
end $$;

-- ---------- R18: outcome ----------
create or replace function public.mark_session(p_session uuid, p_status public.session_status)
returns public.sessions
language plpgsql security definer set search_path = '' as $$
declare v public.sessions;
begin
  select * into v from public.sessions where id = p_session for update;
  if v.id is null then raise exception 'unknown session' using errcode = 'P0002'; end if;
  if not (app.is_admin() or v.interviewer_id = app.my_interviewer_id()) then
    raise exception 'not your session' using errcode = '42501';
  end if;
  if p_status not in ('completed', 'no_show_student', 'no_show_interviewer') then
    raise exception 'use cancel_session to cancel' using errcode = '22023';
  end if;
  if p_status = 'no_show_interviewer' and not app.is_admin() then
    raise exception 'only admins record interviewer no-shows' using errcode = '42501';
  end if;
  if v.status <> 'scheduled' and not app.is_admin() then
    raise exception 'session already closed' using errcode = 'P0001';
  end if;
  if v.scheduled_at > now() then
    raise exception 'session has not started yet' using errcode = 'P0001';
  end if;
  update public.sessions set status = p_status, status_changed_at = now()
   where id = v.id returning * into v;
  return v;
end $$;

-- ---------- R14: interviewer directory search ----------
create or replace function public.search_interviewers(
  p_function text default null,
  p_format   text default null,
  p_from     timestamptz default null,
  p_to       timestamptz default null,
  p_paid     boolean default null,
  p_program  uuid default null,
  p_include_inactive boolean default false
) returns table (
  interviewer_id uuid, full_name text, organisation text, kind public.interviewer_kind,
  is_internal boolean, is_paid boolean, status public.interviewer_status,
  functions text[], formats text[],
  sessions_done int, no_shows int, avg_rating numeric, last_asked_at timestamptz,
  sessions_this_month int, max_sessions_per_month int, open_slots_in_window int
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_staff();
  return query
  select i.id, i.full_name, i.organisation, i.kind, i.is_internal, i.is_paid, i.status,
         i.functions, i.formats,
         (select count(*)::int from public.sessions s where s.interviewer_id = i.id and s.status = 'completed'),
         (select count(*)::int from public.sessions s where s.interviewer_id = i.id and s.status = 'no_show_interviewer'),
         (select round(avg(r.interviewer_rating), 2) from public.student_ratings r
            join public.sessions s on s.id = r.session_id where s.interviewer_id = i.id),
         i.last_asked_at,
         (select count(*)::int from public.sessions s where s.interviewer_id = i.id
            and s.status in ('scheduled', 'completed', 'no_show_student')
            and date_trunc('month', s.scheduled_at at time zone 'Asia/Kolkata')
              = date_trunc('month', now() at time zone 'Asia/Kolkata')),
         i.max_sessions_per_month,
         (select count(*)::int from public.availability_slots a where a.interviewer_id = i.id
            and a.status = 'open' and a.starts_at > now()
            and (p_from is null or a.starts_at >= p_from)
            and (p_to is null or a.ends_at <= p_to))
  from public.interviewers i
  where (p_include_inactive or i.status = 'active')
    and (p_function is null or p_function = any (i.functions))
    and (p_format   is null or p_format   = any (i.formats))
    and (p_paid     is null or i.is_paid = p_paid)
    and (p_program  is null or exists (select 1 from public.interviewer_programs ip
                                       where ip.interviewer_id = i.id and ip.program_id = p_program))
    and ((p_from is null and p_to is null) or exists (
          select 1 from public.availability_slots a where a.interviewer_id = i.id and a.status = 'open'
            and a.starts_at > now()
            and (p_from is null or a.starts_at >= p_from)
            and (p_to is null or a.ends_at <= p_to)))
  order by i.last_asked_at asc nulls first, i.full_name;   -- spread the load: least recently asked first
end $$;

-- ---------- R23: coverage ----------
create view public.enrollment_coverage with (security_invoker = true) as
select e.id as enrollment_id, e.cohort_id, e.student_id, s.roll_no, s.full_name,
       e.status as enrollment_status, e.placement_status, s.invite_status,
       count(x.id) filter (where x.status = 'completed')                         as mocks_completed,
       count(x.id) filter (where x.status = 'scheduled')                         as mocks_scheduled,
       count(x.id) filter (where x.status = 'no_show_student')                   as no_shows,
       count(x.id) filter (where x.status = 'completed' and f.session_id is null) as feedback_pending,
       max(x.scheduled_at) filter (where x.status = 'completed')                 as last_mock_at
from public.enrollments e
join public.students s on s.id = e.student_id
left join public.sessions x on x.enrollment_id = e.id
left join public.feedback f on f.session_id = x.id
group by e.id, s.id;

create view public.cohort_coverage with (security_invoker = true) as
select c.id as cohort_id, c.name as cohort, p.code as program,
       count(ec.enrollment_id) filter (where ec.enrollment_status = 'active')                               as active_students,
       count(ec.enrollment_id) filter (where ec.enrollment_status = 'active' and ec.mocks_completed = 0)     as zero_mocks,
       count(ec.enrollment_id) filter (where ec.enrollment_status = 'active' and ec.mocks_completed = 1)     as one_mock,
       count(ec.enrollment_id) filter (where ec.enrollment_status = 'active' and ec.mocks_completed >= 2)    as two_plus_mocks,
       coalesce(sum(ec.no_shows), 0)::int          as no_shows,
       coalesce(sum(ec.feedback_pending), 0)::int  as feedback_pending,
       count(ec.enrollment_id) filter (where ec.invite_status = 'completed')                                as profiles_completed
from public.cohorts c
join public.programs p on p.id = c.program_id
left join public.enrollment_coverage ec on ec.cohort_id = c.id
group by c.id, p.code;

create view public.cohort_rubric_averages with (security_invoker = true) as
select e.cohort_id, count(*)::int as feedback_count,
       round(avg(f.communication), 2)     as communication,
       round(avg(f.structure), 2)         as structure,
       round(avg(f.role_knowledge), 2)    as role_knowledge,
       round(avg(f.problem_solving), 2)   as problem_solving,
       round(avg(f.self_presentation), 2) as self_presentation
from public.feedback f
join public.sessions x on x.id = f.session_id
join public.enrollments e on e.id = x.enrollment_id
group by e.cohort_id;


-- ---------- R24/R25: payable sessions and payout export ----------
-- Payable = paid + completed + feedback submitted. The rule that drives feedback compliance.
create view public.payable_sessions with (security_invoker = true) as
select x.id as session_id, x.interviewer_id, x.student_id, x.format, x.scheduled_at,
       date_trunc('month', x.scheduled_at at time zone 'Asia/Kolkata')::date as payout_month,
       x.rate_amount, x.currency, f.submitted_at as feedback_submitted_at
from public.sessions x
join public.feedback f on f.session_id = x.id
where x.is_paid and x.status = 'completed';

create or replace function public.payout_export(p_month date)
returns table (interviewer_id uuid, full_name text, email text, pan text, gst_no text,
               finance_vendor_id text, currency char(3), sessions int, rate_amounts text, gross numeric)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return query
  select i.id, i.full_name, i.email::text, c.pan, c.gst_no, c.finance_vendor_id, p.currency,
         count(*)::int,
         string_agg(distinct p.rate_amount::text, ' / '),
         sum(p.rate_amount)
  from public.payable_sessions p
  join public.interviewers i on i.id = p.interviewer_id
  left join public.interviewer_commercials c on c.interviewer_id = i.id
  where p.payout_month = date_trunc('month', p_month)::date
  group by i.id, c.interviewer_id, p.currency
  order by i.full_name;
end $$;

-- ---------- audit trail for admin edits ----------
create or replace function app.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_pk text;
begin
  v_pk := coalesce(to_jsonb(new), to_jsonb(old)) ->> (case when tg_table_name in ('interviewer_commercials', 'interviewer_rates') then 'interviewer_id' else 'id' end);
  insert into public.audit_log (actor, table_name, row_pk, action, old_row, new_row)
  values (auth.uid(), tg_table_name, v_pk, lower(tg_op),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['programs','cohorts','groups','students','enrollments','interviewers',
                           'interviewer_commercials','interviewer_rates','sessions'] loop
    execute format('create trigger %I after insert or update or delete on public.%I
                    for each row execute function app.audit()', t || '_audit', t);
  end loop;
end $$;

-- RPCs are for signed-in users only
revoke execute on all functions in schema public from public, anon;
grant execute on function public.import_students(uuid, jsonb, boolean),
                         public.mark_students_invited(uuid[]),
                         public.admin_update_interviewer(uuid, public.interviewer_status, boolean, public.interviewer_kind, boolean),
                         public.book_session(uuid, uuid, text, boolean, text),
                         public.cancel_session(uuid, text),
                         public.mark_session(uuid, public.session_status),
                         public.search_interviewers(text, text, timestamptz, timestamptz, boolean, uuid, boolean),
                         public.payout_export(date)
  to authenticated;

-- Views: read-only for signed-in users, nothing for anon.
revoke all on public.enrollment_coverage, public.cohort_coverage, public.cohort_rubric_averages, public.payable_sessions
  from anon, authenticated;
grant select on public.enrollment_coverage, public.cohort_coverage, public.cohort_rubric_averages, public.payable_sessions
  to authenticated;

-- Future objects get no automatic grants: every new table must grant explicitly (and enable RLS).
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon;
