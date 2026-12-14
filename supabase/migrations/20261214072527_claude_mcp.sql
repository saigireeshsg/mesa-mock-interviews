-- Claude connector for the placement team: OAuth tables, one shared change history with undo, and a
-- single entry point (mcp_rpc) that runs a whitelisted RPC as the signed-in admin.
--
-- History model: every write to an audited table already lands in public.audit_log (row level). Rows written
-- in the same transaction share change_id (txid), so "one action" = one change_id. source says who wrote it:
-- 'app' (web UI), 'claude' (this connector) or anything a later agent sets in app.source (e.g. 'agent:ops').
-- undo_of marks the rows an undo wrote, so an undo is itself a change that can be undone (redo).

-- ---------- shared change history ----------
alter table public.audit_log
  add column change_id bigint,
  add column source text not null default 'app',
  add column undo_of bigint;
update public.audit_log set change_id = -id;   -- history before this: one row = one change
alter table public.audit_log alter column change_id set default txid_current(), alter column change_id set not null;
create index on public.audit_log (change_id);
create index on public.audit_log (at desc);
create index on public.audit_log (undo_of) where undo_of is not null;

create or replace function app.audit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_pk text;
begin
  v_pk := coalesce(to_jsonb(new), to_jsonb(old)) ->> (case when tg_table_name in ('interviewer_commercials', 'interviewer_rates') then 'interviewer_id' else 'id' end);
  insert into public.audit_log (actor, table_name, row_pk, action, old_row, new_row, source, undo_of)
  values (auth.uid(), tg_table_name, v_pk, lower(tg_op),
          case when tg_op <> 'INSERT' then to_jsonb(old) end,
          case when tg_op <> 'DELETE' then to_jsonb(new) end,
          coalesce(nullif(current_setting('app.source', true), ''), 'app'),
          nullif(current_setting('app.undo_of', true), '')::bigint);
  return coalesce(new, old);
end $$;

-- ---------- OAuth for the connector (server-only: RLS on, no policies, no grants) ----------
create table public.mcp_clients (
  client_id     text primary key,
  client_name   text,
  redirect_uris text[] not null,
  created_at    timestamptz not null default now()
);
create table public.mcp_codes (
  code_hash      text primary key,
  client_id      text not null references public.mcp_clients (client_id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  redirect_uri   text not null,
  code_challenge text not null,
  expires_at     timestamptz not null,
  used_at        timestamptz
);
create table public.mcp_tokens (
  token_hash   text primary key,
  kind         text not null check (kind in ('access', 'refresh', 'personal')),
  user_id      uuid not null references auth.users (id) on delete cascade,
  client_id    text references public.mcp_clients (client_id) on delete cascade,
  label        text,
  expires_at   timestamptz,
  revoked_at   timestamptz,
  last_used_at timestamptz,
  created_at   timestamptz not null default now()
);
create index on public.mcp_tokens (user_id);
alter table public.mcp_clients enable row level security;
alter table public.mcp_codes   enable row level security;
alter table public.mcp_tokens  enable row level security;
revoke all on public.mcp_clients, public.mcp_codes, public.mcp_tokens from anon, authenticated;

-- ---------- read helpers Claude needs that the web pages compute in code ----------
create or replace function app.session_label(p_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select st.full_name || ' with ' || iv.full_name || ', ' ||
         to_char(x.scheduled_at at time zone 'Asia/Kolkata', 'Dy DD Mon HH12:MI AM')
  from public.sessions x join public.students st on st.id = x.student_id join public.interviewers iv on iv.id = x.interviewer_id
  where x.id = p_id
$$;

-- One mock with everything around it.
create or replace function public.mcp_mock(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  perform app.require_admin();
  select jsonb_build_object(
    'id', x.id, 'status', x.status, 'scheduled_at', x.scheduled_at, 'duration_min', x.duration_min, 'format', x.format,
    'meeting_url', x.meeting_url, 'cancel_reason', x.cancel_reason, 'late_cancel', x.late_cancel,
    'student', jsonb_build_object('id', st.id, 'name', st.full_name, 'email', st.email, 'cohort', c.name),
    'interviewer', jsonb_build_object('id', iv.id, 'name', iv.full_name, 'email', iv.email, 'organisation', iv.organisation),
    'student_focus', x.student_focus, 'student_questions', x.student_questions,
    'feedback', (select to_jsonb(f) - 'submitted_by' from public.feedback f where f.session_id = x.id),
    'rating', (select to_jsonb(r) from public.student_ratings r where r.session_id = x.id),
    'ai_notes', (select jsonb_build_object('status', n.status, 'summary', n.summary) from public.mock_notes n where n.session_id = x.id),
    'other_open_times_same_interviewer', coalesce((select jsonb_agg(jsonb_build_object('slot_id', a.id, 'starts_at', a.starts_at) order by a.starts_at)
       from (select * from public.availability_slots a where a.interviewer_id = x.interviewer_id and a.status = 'open'
             and a.starts_at > now() + interval '12 hours' order by a.starts_at limit 10) a), '[]'))
  into v
  from public.sessions x
  join public.students st on st.id = x.student_id
  join public.interviewers iv on iv.id = x.interviewer_id
  left join public.enrollments e on e.id = x.enrollment_id
  left join public.cohorts c on c.id = e.cohort_id
  where x.id = p_id;
  if v is null then raise exception 'No mock with that id' using errcode = 'P0002'; end if;
  return v;
end $$;

-- Interviewers with the numbers an admin triages on.
create or replace function public.mcp_interviewers(p_status text default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return coalesce((select jsonb_agg(j order by j->>'name') from (
    select jsonb_build_object('id', i.id, 'name', i.full_name, 'email', i.email, 'status', i.status, 'organisation', i.organisation,
      'designation', i.designation, 'formats', i.formats, 'booking_slug', i.booking_slug,
      'open_times_next_14d', (select count(*) from public.availability_slots a where a.interviewer_id = i.id and a.status = 'open'
                               and a.starts_at > now() and a.starts_at < now() + interval '14 days'),
      'mocks_last_30d', (select count(*) from public.sessions x where x.interviewer_id = i.id and x.status = 'completed'
                          and x.scheduled_at > now() - interval '30 days'),
      'feedback_missing', (select count(*) from public.sessions x where x.interviewer_id = i.id and x.status in ('scheduled', 'completed')
                          and x.scheduled_at + make_interval(mins => x.duration_min) < now()
                          and not exists (select 1 from public.feedback f where f.session_id = x.id))) j
    from public.interviewers i
    where p_status is null or i.status::text = p_status) q), '[]');
end $$;

-- Open times to book or move into.
create or replace function public.mcp_slots(p_interviewer uuid default null, p_days int default 14) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('slot_id', a.id, 'interviewer_id', a.interviewer_id, 'interviewer', i.full_name,
      'starts_at', a.starts_at, 'ends_at', a.ends_at) order by a.starts_at)
    from (select * from public.availability_slots a where a.status = 'open' and a.starts_at > now()
            and a.starts_at < now() + make_interval(days => least(greatest(coalesce(p_days, 14), 1), 28))
            and (p_interviewer is null or a.interviewer_id = p_interviewer)
          order by a.starts_at limit 200) a
    join public.interviewers i on i.id = a.interviewer_id where i.status = 'active'), '[]');
end $$;

-- Find people by name or email.
create or replace function public.mcp_find(p_query text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q text := '%' || btrim(coalesce(p_query, '')) || '%';
begin
  perform app.require_admin();
  if length(btrim(coalesce(p_query, ''))) < 2 then raise exception 'Type at least 2 letters' using errcode = '22023'; end if;
  return jsonb_build_object(
    'students', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.full_name, 'email', s.email,
        'upcoming_mocks', (select count(*) from public.sessions x where x.student_id = s.id and x.status = 'scheduled' and x.scheduled_at > now()),
        'mocks_done', (select count(*) from public.sessions x where x.student_id = s.id and x.status = 'completed')))
      from (select * from public.students s where s.full_name ilike q or s.email::text ilike q order by s.full_name limit 10) s), '[]'),
    'interviewers', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.full_name, 'email', i.email, 'status', i.status))
      from (select * from public.interviewers i where i.full_name ilike q or i.email::text ilike q order by i.full_name limit 10) i), '[]'),
    'mocks', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'when', x.scheduled_at, 'status', x.status, 'label', app.session_label(x.id)) order by x.scheduled_at desc)
      from (select x.* from public.sessions x join public.students s on s.id = x.student_id join public.interviewers i on i.id = x.interviewer_id
            where s.full_name ilike q or i.full_name ilike q order by x.scheduled_at desc limit 10) x), '[]'));
end $$;

-- The change history, newest first, one entry per change (all rows one action wrote).
create or replace function public.mcp_changes(p_limit int default 20, p_source text default null, p_since timestamptz default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform app.require_admin();
  return coalesce((select jsonb_agg(c order by (c->>'at') desc) from (
    select jsonb_build_object(
      'change_id', a.change_id,
      'at', min(a.at),
      'by', (select p.full_name from public.profiles p where p.id = min(a.actor::text)::uuid),
      'source', min(a.source),
      'undo_of', min(a.undo_of),
      'undone', exists (select 1 from public.audit_log u where u.undo_of = a.change_id),
      'rows', jsonb_agg(jsonb_build_object(
        'table', a.table_name, 'id', a.row_pk, 'action', a.action,
        'what', case a.table_name when 'sessions' then app.session_label(a.row_pk::uuid)
                  else coalesce(a.new_row->>'full_name', a.old_row->>'full_name', a.new_row->>'name', a.old_row->>'name') end,
        'fields', case when a.action = 'update' then (
            select jsonb_object_agg(k, jsonb_build_array(a.old_row->k, a.new_row->k))
            from jsonb_object_keys(a.new_row) k
            where k not in ('updated_at') and (a.old_row->k) is distinct from (a.new_row->k)) end
      ) order by a.id)) c
    from public.audit_log a
    where a.change_id in (
      select a2.change_id from public.audit_log a2
      where (p_source is null or a2.source = p_source) and (p_since is null or a2.at >= p_since)
        and (a2.action <> 'update' or exists (select 1 from jsonb_object_keys(a2.new_row) k
              where k not in ('updated_at', 'slots_generated_on', 'last_asked_at') and (a2.old_row->k) is distinct from (a2.new_row->k)))
      group by a2.change_id order by max(a2.id) desc limit least(greatest(coalesce(p_limit, 20), 1), 100))
    group by a.change_id) q), '[]');
end $$;

-- Puts every row one change touched back the way it was. Refuses if any of those rows changed again since.
create or replace function public.mcp_undo(p_change bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r record; v_pk text; v_cur jsonb; v_cols text; v_newer bigint; v_sessions uuid[] := '{}'; v_freed uuid[] := '{}';
  s public.sessions; v_slot public.slot_status; v_deleted jsonb := '[]';
  c_tables constant text[] := array['programs','cohorts','groups','students','enrollments','interviewers','interviewer_commercials','interviewer_rates','sessions'];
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
      select max(change_id) into v_newer from public.audit_log
       where table_name = r.table_name and row_pk = r.row_pk and id > r.id and change_id <> p_change;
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

  return jsonb_build_object('undone', p_change, 'change_id', txid_current(),
    'deleted_mocks', (select coalesce(jsonb_agg(jsonb_build_object('id', d->>'id', 'calendar_event_id', d->>'calendar_event_id',
        'calendar_owner', d->>'calendar_owner', 'recall_bot_id', d->>'recall_bot_id')), '[]') from jsonb_array_elements(v_deleted) d),
    'sessions', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'status', coalesce(x.status::text, 'deleted'),
        'scheduled_at', x.scheduled_at, 'duration_min', x.duration_min, 'calendar_event_id', x.calendar_event_id, 'calendar_owner', x.calendar_owner))
      from (select distinct unnest(v_sessions)) u(id) left join public.sessions x on x.id = u.id), '[]'));
end $$;

-- ---------- the one door the connector uses ----------
-- Runs a whitelisted public RPC as p_user (who must be an admin), tags the writes with source 'claude',
-- and with p_dry_run runs it for real inside a sub-transaction, returns what it would change, then rolls back.
create or replace function public.mcp_rpc(p_user uuid, p_fn text, p_args jsonb default '{}', p_dry_run boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c_allowed constant text[] := array['admin_today','admin_insights','admin_mocks','admin_students','interviewer_demand',
    'mcp_mock','mcp_interviewers','mcp_slots','mcp_find','mcp_changes',
    'cancel_session','mark_session','reschedule_session','book_session','admin_update_interviewer','mcp_undo'];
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
    if p_fn in ('cancel_session','mark_session','reschedule_session','book_session','admin_update_interviewer','mcp_undo') then
      return jsonb_build_object('result', v_out, 'change_id', txid_current());
    end if;
    return v_out;
  end if;

  begin
    execute v_sql into v_out using p_args;
    select coalesce(jsonb_agg(jsonb_build_object('table', a.table_name, 'id', a.row_pk, 'action', a.action,
        'what', case a.table_name when 'sessions' then app.session_label(a.row_pk::uuid) else coalesce(a.new_row->>'full_name', a.old_row->>'full_name') end,
        'fields', case when a.action = 'update' then (select jsonb_object_agg(k, jsonb_build_array(a.old_row->k, a.new_row->k))
            from jsonb_object_keys(a.new_row) k where k <> 'updated_at' and (a.old_row->k) is distinct from (a.new_row->k)) end) order by a.id), '[]')
      into v_preview from public.audit_log a where a.change_id = txid_current();
    raise exception using errcode = 'MDRY1', message = jsonb_build_object('result', v_out, 'would_change', v_preview)::text;
  exception when sqlstate 'MDRY1' then
    return jsonb_build_object('dry_run', true) || sqlerrm::jsonb;
  end;
end $$;

revoke all on function public.mcp_rpc(uuid, text, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.mcp_rpc(uuid, text, jsonb, boolean) to service_role;
revoke all on function public.mcp_mock(uuid), public.mcp_interviewers(text), public.mcp_slots(uuid, int), public.mcp_find(text),
  public.mcp_changes(int, text, timestamptz), public.mcp_undo(bigint) from public, anon;
grant execute on function public.mcp_mock(uuid), public.mcp_interviewers(text), public.mcp_slots(uuid, int), public.mcp_find(text),
  public.mcp_changes(int, text, timestamptz), public.mcp_undo(bigint) to authenticated;
revoke all on function app.session_label(uuid) from public;
