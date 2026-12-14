-- Mock score (Google-style, 1.0 to 4.0), targets per cohort, a daily summary against targets, full scorecards,
-- and an email log for what Claude sends. Extends the connector's whitelist.

-- ---------- score ----------
-- Overall mock score = mean of the five 1-4 attributes, one decimal (like a hiring-committee average).
create or replace function app.mock_score(f public.feedback) returns numeric
language sql immutable set search_path = '' as $$
  select round((f.communication + f.structure + f.role_knowledge + f.problem_solving + f.self_presentation) / 5.0, 1)
$$;
create or replace function app.score_band(p numeric) returns text
language sql immutable set search_path = '' as $$
  select case when p is null then null when p >= 3.5 then 'Strong' when p >= 3.0 then 'Solid' when p >= 2.5 then 'Mixed' else 'Needs work' end
$$;

-- ---------- targets ----------
create table public.mock_targets (
  id                uuid primary key default gen_random_uuid(),
  cohort_id         uuid references public.cohorts (id) on delete cascade,   -- null = default for every cohort
  mocks_per_student int not null check (mocks_per_student between 1 and 50),
  target_score      numeric(2,1) not null check (target_score between 1 and 4),
  updated_at        timestamptz not null default now(),
  unique nulls not distinct (cohort_id)
);
insert into public.mock_targets (cohort_id, mocks_per_student, target_score) values (null, 6, 3.0);
alter table public.mock_targets enable row level security;
revoke all on public.mock_targets from anon, authenticated;
grant select on public.mock_targets to authenticated;
create policy mock_targets_read on public.mock_targets for select using (app.is_staff());
create trigger mock_targets_audit after insert or update or delete on public.mock_targets for each row execute function app.audit();
create trigger mock_targets_touch before update on public.mock_targets for each row execute function app.touch();

create or replace function app.target_for(p_cohort uuid) returns public.mock_targets
language sql stable security definer set search_path = '' as $$
  select t.* from public.mock_targets t where t.cohort_id = p_cohort or t.cohort_id is null
  order by t.cohort_id is null limit 1
$$;

-- Set a cohort's target, or the default (p_cohort null).
create or replace function public.mcp_set_target(p_cohort uuid default null, p_mocks_per_student int default null, p_target_score numeric default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare cur public.mock_targets := app.target_for(p_cohort); v public.mock_targets;
begin
  perform app.require_admin();
  if p_cohort is not null and not exists (select 1 from public.cohorts where id = p_cohort) then
    raise exception 'No cohort with that id' using errcode = 'P0002';
  end if;
  insert into public.mock_targets (cohort_id, mocks_per_student, target_score)
  values (p_cohort, coalesce(p_mocks_per_student, cur.mocks_per_student), coalesce(p_target_score, cur.target_score))
  on conflict (cohort_id) do update set mocks_per_student = excluded.mocks_per_student, target_score = excluded.target_score
  returning * into v;
  return jsonb_build_object('cohort', coalesce((select name from public.cohorts where id = v.cohort_id), 'All cohorts (default)'),
    'mocks_per_student', v.mocks_per_student, 'target_score', v.target_score);
end $$;

-- ---------- scorecard ----------
create or replace function public.mcp_scorecard(p_session uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare x public.sessions; f public.feedback; v_score numeric; v_prev numeric; v_t public.mock_targets; v_label text[] := array['Poor', 'Mixed', 'Good', 'Excellent'];
begin
  perform app.require_staff();
  select * into x from public.sessions where id = p_session;
  if x.id is null then raise exception 'No mock with that id' using errcode = 'P0002'; end if;
  select * into f from public.feedback where session_id = x.id;
  v_t := app.target_for((select cohort_id from public.enrollments where id = x.enrollment_id));
  if f.session_id is null then
    return jsonb_build_object('mock', app.session_label(x.id), 'status', x.status, 'scorecard', null,
      'note', case when x.status = 'scheduled' and x.scheduled_at > now() then 'Not held yet.' else 'No scorecard yet. The interviewer has not sent feedback.' end);
  end if;
  v_score := app.mock_score(f);
  select app.mock_score(pf) into v_prev from public.sessions px join public.feedback pf on pf.session_id = px.id
   where px.student_id = x.student_id and px.scheduled_at < x.scheduled_at order by px.scheduled_at desc limit 1;
  return jsonb_build_object(
    'mock', app.session_label(x.id), 'format', x.format, 'held_at', x.scheduled_at,
    'student', (select full_name from public.students where id = x.student_id),
    'interviewer', (select full_name from public.interviewers where id = x.interviewer_id),
    'overall', jsonb_build_object('score', v_score, 'out_of', 4, 'band', app.score_band(v_score),
       'recommendation', case f.verdict when 'ready' then 'Ready' when 'almost' then 'Leaning ready' else 'Not ready yet' end,
       'vs_previous_mock', case when v_prev is not null then round(v_score - v_prev, 1) end,
       'vs_target', round(v_score - v_t.target_score, 1), 'target', v_t.target_score),
    'attributes', jsonb_build_array(
       jsonb_build_object('name', 'Communication', 'score', f.communication, 'rating', v_label[f.communication]),
       jsonb_build_object('name', 'Structure', 'score', f.structure, 'rating', v_label[f.structure]),
       jsonb_build_object('name', 'Role knowledge', 'score', f.role_knowledge, 'rating', v_label[f.role_knowledge]),
       jsonb_build_object('name', 'Problem solving', 'score', f.problem_solving, 'rating', v_label[f.problem_solving]),
       jsonb_build_object('name', 'Self-presentation', 'score', f.self_presentation, 'rating', v_label[f.self_presentation])),
    'strengths', f.strengths, 'top_fixes', f.top_fixes, 'submitted_at', f.submitted_at,
    'feedback_hours_after_mock', round(extract(epoch from f.submitted_at - (x.scheduled_at + make_interval(mins => x.duration_min))) / 3600.0, 1),
    'student_rating', (select jsonb_build_object('usefulness', r.usefulness, 'interviewer', r.interviewer_rating, 'comment', r.comment)
                        from public.student_ratings r where r.session_id = x.id));
end $$;

-- ---------- daily summary against targets ----------
create or replace function public.mcp_summary(p_day date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d date := coalesce(p_day, (now() at time zone 'Asia/Kolkata')::date);
begin
  perform app.require_staff();
  return (with
  day as (select x.*, app.mock_score(f) as score from public.sessions x left join public.feedback f on f.session_id = x.id
          where (x.scheduled_at at time zone 'Asia/Kolkata')::date = d),
  scored as (select x.student_id, x.scheduled_at, app.mock_score(f) as score from public.sessions x join public.feedback f on f.session_id = x.id),
  st as (
    select st.id, st.full_name, c.id as cohort_id, c.name as cohort, t.mocks_per_student as target_mocks, t.target_score,
      (select count(*) from public.sessions x where x.student_id = st.id and x.status = 'completed') as done,
      (select round(avg(s.score), 1) from scored s where s.student_id = st.id) as avg_score,
      (select s.score from scored s where s.student_id = st.id order by s.scheduled_at desc limit 1) as last_score
    from public.enrollments e join public.students st on st.id = e.student_id join public.cohorts c on c.id = e.cohort_id
    cross join lateral app.target_for(c.id) t
    where e.status = 'active' and e.placement_status <> 'opted_out')
  select jsonb_build_object(
    'day', d,
    'today', jsonb_build_object(
      'booked', (select count(*) from day where status <> 'cancelled'),
      'held', (select count(*) from day where status = 'completed'),
      'no_shows', (select count(*) from day where status in ('no_show_student', 'no_show_interviewer')),
      'cancelled', (select count(*) from day where status = 'cancelled'),
      'scorecards_in', (select count(*) from day where score is not null),
      'average_score', (select round(avg(score), 1) from day),
      'feedback_sent_today', (select count(*) from public.feedback f where (f.submitted_at at time zone 'Asia/Kolkata')::date = d)),
    'last_7_days', jsonb_build_object(
      'held', (select count(*) from public.sessions x where x.status = 'completed' and x.scheduled_at > now() - interval '7 days'),
      'average_score', (select round(avg(score), 1) from scored where scheduled_at > now() - interval '7 days')),
    'score_scale', '1.0 to 4.0: mean of communication, structure, role knowledge, problem solving, self-presentation. 3.5+ Strong, 3.0+ Solid, 2.5+ Mixed, below Needs work.',
    'cohorts', coalesce((select jsonb_agg(jsonb_build_object('cohort', cohort, 'cohort_id', cohort_id, 'students', n,
        'target_mocks_per_student', target_mocks, 'avg_mocks_done', avg_done, 'students_at_mock_target', at_mocks,
        'target_score', target_score, 'average_score', avg_score, 'students_at_score_target', at_score) order by cohort)
      from (select cohort, cohort_id, count(*) n, min(target_mocks) target_mocks, round(avg(done), 1) avg_done,
              count(*) filter (where done >= target_mocks) at_mocks, min(target_score) target_score,
              round(avg(avg_score), 1) avg_score, count(*) filter (where avg_score >= target_score) at_score
            from st group by cohort, cohort_id) c), '[]'),
    'students_furthest_behind', coalesce((select jsonb_agg(j) from (
      select jsonb_build_object('id', id, 'name', full_name, 'cohort', cohort, 'mocks_done', done, 'target_mocks', target_mocks,
        'average_score', avg_score, 'last_score', last_score, 'target_score', target_score) j
      from st where done < target_mocks or coalesce(avg_score, 0) < target_score
      order by (target_mocks - done) desc, avg_score nulls first limit 15) q), '[]')));
end $$;

-- One student's mocks with scores, against target.
create or replace function public.mcp_student(p_student uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_t public.mock_targets;
begin
  perform app.require_staff();
  if not exists (select 1 from public.students where id = p_student) then raise exception 'No student with that id' using errcode = 'P0002'; end if;
  v_t := app.target_for((select cohort_id from public.enrollments where student_id = p_student and status = 'active' limit 1));
  return (select jsonb_build_object('name', s.full_name, 'email', s.email,
    'target_mocks', v_t.mocks_per_student, 'target_score', v_t.target_score,
    'mocks', coalesce((select jsonb_agg(jsonb_build_object('mock_id', x.id, 'when', x.scheduled_at, 'format', x.format, 'status', x.status,
        'interviewer', i.full_name, 'score', app.mock_score(f), 'band', app.score_band(app.mock_score(f)), 'verdict', f.verdict) order by x.scheduled_at)
      from public.sessions x join public.interviewers i on i.id = x.interviewer_id left join public.feedback f on f.session_id = x.id
      where x.student_id = s.id and x.status <> 'cancelled'), '[]'),
    'average_score', (select round(avg(app.mock_score(f)), 1) from public.sessions x join public.feedback f on f.session_id = x.id where x.student_id = s.id))
  from public.students s where s.id = p_student);
end $$;

revoke all on function public.mcp_set_target(uuid, int, numeric), public.mcp_scorecard(uuid), public.mcp_summary(date), public.mcp_student(uuid) from public, anon;
grant execute on function public.mcp_set_target(uuid, int, numeric), public.mcp_scorecard(uuid), public.mcp_summary(date), public.mcp_student(uuid) to authenticated;
revoke all on function app.target_for(uuid) from public;

-- ---------- email log (server only) ----------
create table public.mcp_emails (
  id          bigint generated always as identity primary key,
  sent_by     uuid not null references auth.users (id),
  to_addr     text not null,
  subject     text not null,
  gmail_id    text,
  source      text not null default 'claude',
  sent_at     timestamptz not null default now()
);
alter table public.mcp_emails enable row level security;
revoke all on public.mcp_emails from anon, authenticated;

-- ---------- undo covers targets; whitelist the new actions ----------
create or replace function public.mcp_undo(p_change bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r record; v_pk text; v_cur jsonb; v_cols text; v_newer bigint; v_sessions uuid[] := '{}'; v_freed uuid[] := '{}';
  s public.sessions; v_slot public.slot_status; v_deleted jsonb := '[]';
  c_tables constant text[] := array['programs','cohorts','groups','students','enrollments','interviewers','interviewer_commercials','interviewer_rates','sessions','mock_targets'];
begin
  perform app.require_admin();
  if not exists (select 1 from public.audit_log where change_id = p_change) then
    raise exception 'No change with that id' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.audit_log where undo_of = p_change) then
    raise exception 'That change was already undone. Undo the undo instead (see recent changes).' using errcode = 'P0001';
  end if;
  perform set_config('app.undo_of', p_change::text, true);

  for r in select * from public.audit_log where change_id = p_change order by id desc loop
    if not r.table_name = any (c_tables) then raise exception 'Changes to % cannot be undone here', r.table_name using errcode = 'P0001'; end if;
    v_pk := case when r.table_name in ('interviewer_commercials', 'interviewer_rates') then 'interviewer_id' else 'id' end;
    execute format('select to_jsonb(t) from public.%I t where t.%I::text = $1', r.table_name, v_pk) into v_cur using r.row_pk;

    -- the row must still look exactly like this change left it
    if (v_cur - array['updated_at', 'slots_generated_on', 'last_asked_at']) is distinct from (r.new_row - array['updated_at', 'slots_generated_on', 'last_asked_at']) then
      select change_id into v_newer from public.audit_log
       where table_name = r.table_name and row_pk = r.row_pk and id > r.id and change_id <> p_change order by id desc limit 1;
      raise exception 'Someone changed % % after this. Undo change % first.', r.table_name, r.row_pk, coalesce(v_newer::text, '(unknown)')
        using errcode = 'P0001';
    end if;

    if r.table_name = 'sessions' then v_sessions := v_sessions || r.row_pk::uuid; end if;

    if r.action = 'insert' then
      if r.table_name = 'sessions' and exists (select 1 from public.feedback f where f.session_id = r.row_pk::uuid) then
        raise exception 'That mock already has feedback, so the booking cannot be undone. Cancel it instead.' using errcode = 'P0001';
      end if;
      if r.table_name = 'sessions' then
        v_deleted := v_deleted || jsonb_build_array(v_cur);
        if (r.new_row->>'slot_id') is not null then v_freed := v_freed || (r.new_row->>'slot_id')::uuid; end if;
      end if;
      execute format('delete from public.%I t where t.%I::text = $1', r.table_name, v_pk) using r.row_pk;
    elsif r.action = 'delete' then
      execute format('insert into public.%I select * from jsonb_populate_record(null::public.%I, $1)', r.table_name, r.table_name) using r.old_row;
    else
      select string_agg(format('%I', a.attname), ', ') into v_cols
        from pg_attribute a
       where a.attrelid = format('public.%I', r.table_name)::regclass and a.attnum > 0 and not a.attisdropped
         and a.attgenerated = '' and a.attidentity = '' and a.attname not in ('updated_at', 'slots_generated_on', 'last_asked_at')
         and (r.old_row -> a.attname::text) is distinct from (r.new_row -> a.attname::text);
      if v_cols is not null then
        execute format('update public.%I t set (%s) = (select %s from jsonb_populate_record(null::public.%I, $1)) where t.%I::text = $2',
                       r.table_name, v_cols, v_cols, r.table_name, v_pk) using r.old_row, r.row_pk;
      end if;
      if r.table_name = 'sessions' and (r.new_row->>'slot_id') is not null and (r.old_row->>'slot_id') is distinct from (r.new_row->>'slot_id') then
        v_freed := v_freed || (r.new_row->>'slot_id')::uuid;
      end if;
    end if;
  end loop;

  -- keep open times in step with the restored bookings
  for s in select * from public.sessions where id = any (v_sessions) and status = 'scheduled' and slot_id is not null loop
    select status into v_slot from public.availability_slots where id = s.slot_id for update;
    if v_slot = 'open' then update public.availability_slots set status = 'booked' where id = s.slot_id;
    elsif v_slot is distinct from 'booked' then raise exception 'That time is no longer available, so the mock cannot come back' using errcode = 'P0001';
    end if;
    v_freed := array_remove(v_freed, s.slot_id);
  end loop;
  update public.availability_slots a set status = 'open'
   where a.id = any (v_freed) and a.status = 'booked' and a.starts_at > now()
     and not exists (select 1 from public.sessions x where x.slot_id = a.id and x.status = 'scheduled');

  perform set_config('app.undo_of', '', true);   -- later writes in this transaction are not part of the undo
  return jsonb_build_object('undone', p_change, 'change_id', app.change_id(),
    'deleted_mocks', (select coalesce(jsonb_agg(jsonb_build_object('id', d->>'id', 'calendar_event_id', d->>'calendar_event_id',
        'calendar_owner', d->>'calendar_owner', 'recall_bot_id', d->>'recall_bot_id')), '[]') from jsonb_array_elements(v_deleted) d),
    'sessions', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'status', coalesce(x.status::text, 'deleted'),
        'scheduled_at', x.scheduled_at, 'duration_min', x.duration_min, 'calendar_event_id', x.calendar_event_id, 'calendar_owner', x.calendar_owner))
      from (select distinct unnest(v_sessions)) u(id) left join public.sessions x on x.id = u.id), '[]'));
end $$;

create or replace function public.mcp_rpc(p_user uuid, p_fn text, p_args jsonb default '{}', p_dry_run boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c_allowed constant text[] := array['admin_today','admin_insights','admin_mocks','admin_students','interviewer_demand',
    'mcp_mock','mcp_interviewers','mcp_slots','mcp_find','mcp_changes','mcp_practice','mcp_summary','mcp_scorecard','mcp_student','mcp_set_target',
    'mcp_add_interviewer','admin_create_onboarding_link','cancel_session','mark_session','reschedule_session','book_session','admin_update_interviewer','mcp_undo'];
  v_oid oid; v_retset boolean; v_names text[]; v_types oid[]; v_list text := ''; v_sql text; v_out jsonb; v_t text; i int;
  v_preview jsonb;
begin
  if not exists (select 1 from public.profiles where id = p_user and role = 'admin') then
    raise exception 'Only placement admins can use the Claude connector' using errcode = '42501';
  end if;
  if not p_fn = any (c_allowed) then raise exception 'Unknown action %', p_fn using errcode = '22023'; end if;

  perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('app.source', 'claude', true);
  perform set_config('app.change_id', nextval('public.audit_change_seq')::text, true);
  perform set_config('app.undo_of', '', true);

  select p.oid, p.proretset, p.proargnames, array(select unnest(p.proargtypes::oid[])) into v_oid, v_retset, v_names, v_types
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = p_fn;
  for i in 1 .. coalesce(array_length(v_types, 1), 0) loop
    continue when not coalesce(p_args, '{}') ? v_names[i];
    v_t := format_type(v_types[i], null);
    v_list := v_list || case when v_list = '' then '' else ', ' end || format('%I => ', v_names[i]) ||
      case when v_t = 'jsonb' then format('($1->%L)', v_names[i])
           when v_t like '%[]' then format('(select array_agg(x) from jsonb_array_elements_text($1->%L) x)::%s', v_names[i], v_t)
           else format('($1->>%L)::%s', v_names[i], v_t) end;
  end loop;
  v_sql := format('select %s from public.%I(%s) r', case when v_retset then 'coalesce(jsonb_agg(to_jsonb(r)), ''[]'')' else 'to_jsonb(r)' end, p_fn, v_list);

  if not p_dry_run then
    execute v_sql into v_out using p_args;
    if p_fn in ('cancel_session','mark_session','reschedule_session','book_session','admin_update_interviewer','mcp_undo','mcp_add_interviewer','mcp_set_target') then
      return jsonb_build_object('result', v_out, 'change_id', app.change_id());
    end if;
    return v_out;
  end if;

  begin
    execute v_sql into v_out using p_args;
    select coalesce(jsonb_agg(jsonb_build_object('table', a.table_name, 'id', a.row_pk, 'action', a.action,
        'what', case a.table_name when 'sessions' then app.session_label(a.row_pk::uuid) else coalesce(a.new_row->>'full_name', a.old_row->>'full_name') end,
        'fields', case when a.action = 'update' then (select jsonb_object_agg(k, jsonb_build_array(a.old_row->k, a.new_row->k))
            from jsonb_object_keys(a.new_row) k where k <> 'updated_at' and (a.old_row->k) is distinct from (a.new_row->k)) end) order by a.id), '[]')
      into v_preview from public.audit_log a where a.change_id = app.change_id();
    raise exception using errcode = 'MDRY1', message = jsonb_build_object('result', v_out, 'would_change', v_preview)::text;
  exception when sqlstate 'MDRY1' then
    return jsonb_build_object('dry_run', true) || sqlerrm::jsonb;
  end;
end $$;

