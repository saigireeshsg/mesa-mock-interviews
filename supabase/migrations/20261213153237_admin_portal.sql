-- Admin portal support: staff invites (admin / leadership bootstrap) and a single admin save RPC for interviewers.

-- Staff accounts are pre-authorised by email. When that email first signs in (invite or magic link),
-- handle_new_user gives it the listed role. This is how the first admin is created.
create table public.staff_invites (
  email       extensions.citext primary key,
  role        public.user_role not null check (role in ('admin', 'leadership')),
  full_name   text,
  invited_by  uuid references auth.users (id),
  created_at  timestamptz not null default now()
);
alter table public.staff_invites enable row level security;
revoke all on public.staff_invites from anon, authenticated;
grant select, insert, delete on public.staff_invites to authenticated;
create policy staff_invites_admin on public.staff_invites for all using (app.is_admin()) with check (app.is_admin());

create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.user_role;
  v_name text;
begin
  select si.role, si.full_name into v_role, v_name from public.staff_invites si where si.email = new.email;

  if v_role is null then
    update public.students set user_id = new.id, invite_status = 'opened', updated_at = now()
     where email = new.email and user_id is null;
    if found then
      v_role := 'student';
    else
      update public.interviewers set user_id = new.id, updated_at = now()
       where email = new.email and user_id is null;
      if found then v_role := 'interviewer'; end if;
    end if;
  end if;

  if v_role is not null then
    insert into public.profiles (id, role, email, full_name) values (new.id, v_role, new.email, v_name)
    on conflict (id) do nothing;
  end if;
  return new;
end $$;

-- Create or update an interviewer's profile fields and programs in one call (admin only).
-- Status and paid flag stay in admin_update_interviewer; commercials and rates are plain admin-only tables.
create or replace function public.admin_save_interviewer(p_id uuid, p jsonb, p_program_ids uuid[] default '{}')
returns public.interviewers
language plpgsql security definer set search_path = '' as $$
declare
  v public.interviewers;
begin
  perform app.require_admin();
  if coalesce(btrim(p->>'full_name'), '') = '' or coalesce(btrim(p->>'email'), '') = '' then
    raise exception 'full_name and email are required' using errcode = '22023';
  end if;
  if (p->>'email') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid email' using errcode = '22023';
  end if;

  if p_id is null then
    insert into public.interviewers (full_name, email, kind, is_internal)
    values (btrim(p->>'full_name'), lower(btrim(p->>'email')),
            coalesce((p->>'kind')::public.interviewer_kind, 'expert'),
            coalesce((p->>'is_internal')::boolean, false))
    returning id into p_id;
  end if;

  update public.interviewers i set
    full_name              = btrim(p->>'full_name'),
    email                  = lower(btrim(p->>'email')),
    phone                  = nullif(btrim(p->>'phone'), ''),
    linkedin_url           = nullif(btrim(p->>'linkedin_url'), ''),
    organisation           = nullif(btrim(p->>'organisation'), ''),
    designation            = nullif(btrim(p->>'designation'), ''),
    years_experience       = nullif(p->>'years_experience', '')::int,
    city                   = nullif(btrim(p->>'city'), ''),
    kind                   = coalesce((p->>'kind')::public.interviewer_kind, i.kind),
    is_internal            = coalesce((p->>'is_internal')::boolean, i.is_internal),
    functions              = coalesce((select array_agg(x) from jsonb_array_elements_text(p->'functions') x), '{}'),
    formats                = coalesce((select array_agg(x) from jsonb_array_elements_text(p->'formats') x), '{}'),
    sectors                = coalesce((select array_agg(x) from jsonb_array_elements_text(p->'sectors') x), '{}'),
    levels                 = coalesce((select array_agg(x) from jsonb_array_elements_text(p->'levels') x), '{}'),
    languages              = coalesce((select array_agg(x) from jsonb_array_elements_text(p->'languages') x), '{}'),
    modes                  = coalesce((select array_agg(x::public.session_mode) from jsonb_array_elements_text(p->'modes') x), '{online}'),
    max_sessions_per_month = coalesce(nullif(p->>'max_sessions_per_month', '')::int, i.max_sessions_per_month),
    source                 = nullif(btrim(p->>'source'), '')
  where i.id = p_id
  returning * into v;
  if v.id is null then raise exception 'unknown interviewer' using errcode = 'P0002'; end if;

  delete from public.interviewer_programs where interviewer_id = p_id and not (program_id = any (p_program_ids));
  insert into public.interviewer_programs (interviewer_id, program_id)
  select p_id, unnest(p_program_ids) on conflict do nothing;
  return v;
exception when unique_violation then
  raise exception 'an interviewer with this email already exists' using errcode = '23505';
end $$;

revoke execute on function public.admin_save_interviewer(uuid, jsonb, uuid[]) from public, anon;
grant execute on function public.admin_save_interviewer(uuid, jsonb, uuid[]) to authenticated;
