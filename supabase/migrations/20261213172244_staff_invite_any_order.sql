-- Staff invites work in either order: if the auth user already exists (e.g. added in the dashboard first),
-- inserting the invite grants the role immediately instead of waiting for a sign-up that never comes.
create or replace function app.grant_staff_invite() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, role, email, full_name)
  select u.id, new.role, u.email, coalesce(new.full_name, split_part(u.email, '@', 1))
    from auth.users u where lower(u.email) = lower(new.email::text)
  on conflict (id) do update set role = excluded.role,
                                 full_name = coalesce(public.profiles.full_name, excluded.full_name);
  return new;
end $$;

drop trigger if exists staff_invites_grant on public.staff_invites;
create trigger staff_invites_grant after insert or update of role on public.staff_invites
  for each row execute function app.grant_staff_invite();
