-- Internal-tool scope (product decision 2026-12-13):
-- no finance data at all (PAN, GST, rates, payable sessions, payouts) and no public access requests.
-- Admins are created from the backend; interviewers are onboarded by admins.

drop function if exists public.payout_export(date);
drop view if exists public.payable_sessions;
drop function if exists public.request_access(text, text, text, text);
drop table if exists public.access_requests;
drop type if exists public.access_request_status;
drop table if exists public.interviewer_rates;
drop table if exists public.interviewer_commercials;

drop function if exists public.search_interviewers(text, text, timestamptz, timestamptz, boolean, uuid, boolean);
drop function if exists public.admin_update_interviewer(uuid, public.interviewer_status, boolean, public.interviewer_kind, boolean);

alter table public.sessions drop column if exists is_paid, drop column if exists rate_amount, drop column if exists currency;
alter table public.interviewers drop column if exists is_paid;

-- ---------- status pipeline (admin only) ----------
create or replace function public.admin_update_interviewer(
  p_id uuid,
  p_status public.interviewer_status default null,
  p_kind public.interviewer_kind default null,
  p_is_internal boolean default null
) returns public.interviewers
language plpgsql security definer set search_path = '' as $$
declare v public.interviewers;
begin
  perform app.require_admin();
  update public.interviewers i
     set status      = coalesce(p_status, i.status),
         kind        = coalesce(p_kind, i.kind),
         is_internal = coalesce(p_is_internal, i.is_internal)
   where i.id = p_id
  returning * into v;
  if v.id is null then raise exception 'unknown interviewer' using errcode = 'P0002'; end if;
  return v;
end $$;

-- ---------- booking without commercial snapshot ----------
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
  v_month  int;
  v_sess   public.sessions;
begin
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

  select * into v_enr from public.enrollments where student_id = p_student and status = 'active';
  if v_enr.id is null then raise exception 'student has no active enrollment' using errcode = 'P0001'; end if;
  if v_enr.placement_status = 'opted_out' then
    raise exception 'student has opted out of placements' using errcode = 'P0001';
  end if;
  if not p_override_quota and app.enrollment_mocks_used(v_enr.id) >= app.enrollment_quota(v_enr.id) then
    raise exception 'mock quota exhausted' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.sessions s
             where s.student_id = p_student and s.status = 'scheduled'
               and tstzrange(s.scheduled_at, s.scheduled_at + make_interval(mins => s.duration_min))
                   && tstzrange(v_slot.starts_at, v_slot.ends_at)) then
    raise exception 'student already has a session at this time' using errcode = 'P0001';
  end if;

  select count(*) into v_month from public.sessions s
   where s.interviewer_id = v_iv.id
     and s.status in ('scheduled', 'completed', 'no_show_student')
     and date_trunc('month', s.scheduled_at at time zone 'Asia/Kolkata')
       = date_trunc('month', v_slot.starts_at at time zone 'Asia/Kolkata');
  if v_month >= v_iv.max_sessions_per_month then
    raise exception 'interviewer has reached the monthly session cap' using errcode = 'P0001';
  end if;

  update public.availability_slots set status = 'booked' where id = v_slot.id;
  update public.interviewers set last_asked_at = now() where id = v_iv.id;

  insert into public.sessions (slot_id, interviewer_id, student_id, enrollment_id, format, scheduled_at,
                               duration_min, mode, meeting_url, quota_override, booked_by)
  values (v_slot.id, v_iv.id, p_student, v_enr.id, p_format, v_slot.starts_at,
          (extract(epoch from v_slot.ends_at - v_slot.starts_at) / 60)::int, v_slot.mode, p_meeting_url,
          p_override_quota, auth.uid())
  returning * into v_sess;
  return v_sess;
end $$;

-- ---------- directory search without paid filter ----------
create or replace function public.search_interviewers(
  p_function text default null,
  p_format   text default null,
  p_from     timestamptz default null,
  p_to       timestamptz default null,
  p_program  uuid default null,
  p_include_inactive boolean default false
) returns table (
  interviewer_id uuid, full_name text, organisation text, kind public.interviewer_kind,
  is_internal boolean, status public.interviewer_status, has_login boolean,
  functions text[], formats text[],
  sessions_done int, upcoming int, no_shows int, avg_rating numeric, last_asked_at timestamptz,
  sessions_this_month int, max_sessions_per_month int, open_slots_in_window int
)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_staff();
  return query
  select i.id, i.full_name, i.organisation, i.kind, i.is_internal, i.status, i.user_id is not null,
         i.functions, i.formats,
         (select count(*)::int from public.sessions s where s.interviewer_id = i.id and s.status = 'completed'),
         (select count(*)::int from public.sessions s where s.interviewer_id = i.id and s.status = 'scheduled' and s.scheduled_at > now()),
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
    and (p_program  is null or exists (select 1 from public.interviewer_programs ip
                                       where ip.interviewer_id = i.id and ip.program_id = p_program))
    and ((p_from is null and p_to is null) or exists (
          select 1 from public.availability_slots a where a.interviewer_id = i.id and a.status = 'open'
            and a.starts_at > now()
            and (p_from is null or a.starts_at >= p_from)
            and (p_to is null or a.ends_at <= p_to)))
  order by i.last_asked_at asc nulls first, i.full_name;
end $$;

revoke execute on function public.admin_update_interviewer(uuid, public.interviewer_status, public.interviewer_kind, boolean),
                          public.search_interviewers(text, text, timestamptz, timestamptz, uuid, boolean)
  from public, anon;
grant execute on function public.admin_update_interviewer(uuid, public.interviewer_status, public.interviewer_kind, boolean),
                         public.search_interviewers(text, text, timestamptz, timestamptz, uuid, boolean)
  to authenticated;
