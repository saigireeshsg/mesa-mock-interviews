-- (1) Each connector call gets its own change id, and undo tags only its own rows, even when several run in one transaction (agents, tests).
-- Ids from the sequence start at 1e12 so they never meet a txid.
create sequence public.audit_change_seq start 1000000000000;
alter table public.audit_log alter column change_id set default coalesce(nullif(current_setting('app.change_id', true), '')::bigint, txid_current());
revoke all on sequence public.audit_change_seq from anon, authenticated;

create or replace function app.change_id() returns bigint
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('app.change_id', true), '')::bigint, txid_current())
$$;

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


-- ---------- more for Claude: add an interviewer, see who is practising ----------
-- Name + email is enough; returns the onboarding token (the app turns it into /onboard/<token>).
create or replace function public.mcp_add_interviewer(p_full_name text, p_email text, p_kind public.interviewer_kind default 'expert',
  p_is_internal boolean default false, p_organisation text default null, p_designation text default null, p_linkedin_url text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.interviewers; v_token text;
begin
  perform app.require_admin();
  if exists (select 1 from public.interviewers where email = lower(btrim(p_email))) then
    raise exception 'An interviewer with % already exists. Use find, then send_onboarding_link.', p_email using errcode = '23505';
  end if;
  v := public.admin_save_interviewer(null, jsonb_build_object('full_name', p_full_name, 'email', p_email, 'kind', p_kind,
         'is_internal', p_is_internal, 'organisation', p_organisation, 'designation', p_designation, 'linkedin_url', p_linkedin_url,
         'functions', '[]'::jsonb, 'formats', '[]'::jsonb, 'levels', '[]'::jsonb, 'sectors', '[]'::jsonb, 'languages', '[]'::jsonb,
         'modes', '["online"]'::jsonb), '{}');
  v_token := public.admin_create_onboarding_link(v.id);
  return jsonb_build_object('interviewer_id', v.id, 'name', v.full_name, 'email', v.email, 'status', v.status, 'onboarding_token', v_token);
end $$;

-- Who is practising: every active student sorted into a practice state, with the evidence, plus totals.
create or replace function public.mcp_practice(p_days int default 14) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d int := least(greatest(coalesce(p_days, 14), 1), 90);
begin
  perform app.require_staff();
  return (with s as (
    select st.id, st.full_name, c.name as cohort,
      (select count(*) from public.sessions x where x.student_id = st.id and x.status = 'completed' and x.scheduled_at > now() - make_interval(days => d)) as held_recent,
      (select count(*) from public.sessions x where x.student_id = st.id and x.status = 'completed') as held_total,
      (select count(*) from public.sessions x join public.feedback f on f.session_id = x.id where x.student_id = st.id) as with_feedback,
      (select count(*) from public.sessions x where x.student_id = st.id and x.status = 'no_show_student') as no_shows,
      (select min(x.scheduled_at) from public.sessions x where x.student_id = st.id and x.status = 'scheduled' and x.scheduled_at > now()) as next_at,
      (select max(x.scheduled_at) from public.sessions x where x.student_id = st.id and x.status = 'completed') as last_at,
      (select f.verdict from public.sessions x join public.feedback f on f.session_id = x.id where x.student_id = st.id order by x.scheduled_at desc limit 1) as last_verdict,
      (select f.top_fixes from public.sessions x join public.feedback f on f.session_id = x.id where x.student_id = st.id order by x.scheduled_at desc limit 1) as open_fixes
    from public.enrollments e join public.students st on st.id = e.student_id join public.cohorts c on c.id = e.cohort_id
    where e.status = 'active' and e.placement_status <> 'opted_out'),
  t as (select s.*, case
      when held_recent > 0 or next_at is not null then 'practising'
      when held_total > 0 then 'stalled'
      else 'not_started' end as state from s)
  select jsonb_build_object(
    'window_days', d,
    'totals', jsonb_build_object('students', count(*), 'practising', count(*) filter (where state = 'practising'),
       'stalled', count(*) filter (where state = 'stalled'), 'not_started', count(*) filter (where state = 'not_started'),
       'held_mocks_without_feedback', sum(held_total - with_feedback)),
    'students', coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', full_name, 'cohort', cohort, 'state', state,
       'mocks_in_window', held_recent, 'mocks_total', held_total, 'with_feedback', with_feedback, 'no_shows', no_shows,
       'last_mock', last_at, 'next_mock', next_at, 'last_verdict', last_verdict, 'open_fixes', open_fixes)
       order by case state when 'stalled' then 0 when 'not_started' then 1 else 2 end, last_at nulls first), '[]'))
  from t);
end $$;

revoke all on function public.mcp_add_interviewer(text, text, public.interviewer_kind, boolean, text, text, text), public.mcp_practice(int) from public, anon;
grant execute on function public.mcp_add_interviewer(text, text, public.interviewer_kind, boolean, text, text, text), public.mcp_practice(int) to authenticated;

create or replace function public.mcp_rpc(p_user uuid, p_fn text, p_args jsonb default '{}', p_dry_run boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  c_allowed constant text[] := array['admin_today','admin_insights','admin_mocks','admin_students','interviewer_demand',
    'mcp_mock','mcp_interviewers','mcp_slots','mcp_find','mcp_changes','mcp_practice',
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
    if p_fn in ('cancel_session','mark_session','reschedule_session','book_session','admin_update_interviewer','mcp_undo','mcp_add_interviewer') then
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

