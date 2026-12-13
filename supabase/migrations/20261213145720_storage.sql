-- Private bucket for student resumes. Object path convention: <student_id>/<filename>.pdf
-- Guarded so the migration also runs on plain Postgres in local tests.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not present; skipping resume bucket';
    return;
  end if;

  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('resumes', 'resumes', false, 5242880, array['application/pdf'])
  on conflict (id) do nothing;

  execute $p$
    create policy resumes_owner_write on storage.objects for insert to authenticated
    with check (bucket_id = 'resumes' and (storage.foldername(name))[1] = app.my_student_id()::text)
  $p$;
  execute $p$
    create policy resumes_owner_update on storage.objects for update to authenticated
    using (bucket_id = 'resumes' and (storage.foldername(name))[1] = app.my_student_id()::text)
  $p$;
  execute $p$
    create policy resumes_read on storage.objects for select to authenticated
    using (bucket_id = 'resumes' and (
      app.is_staff()
      or (storage.foldername(name))[1] = app.my_student_id()::text
      or app.interviewer_has_student(((storage.foldername(name))[1])::uuid)
    ))
  $p$;
end $$;
