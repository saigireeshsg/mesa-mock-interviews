-- In-app note-taker: the interviewer records the mock in the browser, Gemini transcribes and analyses it.
-- The student sees the analysis once the interviewer approves it, or 24 hours after it is ready.

alter table public.sessions add column calendar_owner uuid references auth.users (id) on delete set null;

create table public.mock_notes (
  session_id     uuid primary key references public.sessions (id) on delete cascade,
  audio_path     text,
  status         text not null default 'uploaded' check (status in ('uploaded', 'processing', 'ready', 'failed')),
  error          text,
  transcript     text,
  summary        jsonb,   -- shared notes: what was covered, key moments
  analysis       jsonb,   -- for the student: improved, fix next, should have asked, strong moments
  draft          jsonb,   -- suggested scorecard for the interviewer
  ready_at       timestamptz,
  approved_at    timestamptz,
  notified_at    timestamptz,
  created_at     timestamptz not null default now()
);
alter table public.mock_notes enable row level security;
revoke all on public.mock_notes from anon, authenticated;
grant select on public.mock_notes to authenticated;
-- Staff and the session's interviewer read directly. Students go through student_notes(), which hides unreleased analysis.
create policy mock_notes_read on public.mock_notes for select using (
  app.is_staff() or exists (select 1 from public.sessions s where s.id = session_id and s.interviewer_id = app.my_interviewer_id())
);

create or replace function public.approve_notes(p_session uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.mock_notes n set approved_at = coalesce(n.approved_at, now())
   where n.session_id = p_session and n.status = 'ready'
     and exists (select 1 from public.sessions s where s.id = n.session_id
                 and coalesce(s.interviewer_id = app.my_interviewer_id() or app.is_admin(), false));
  if not found then raise exception 'Nothing to approve' using errcode = '42501'; end if;
end $$;

-- Released notes for the signed-in student, keyed by session id.
create or replace function public.student_notes()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v_st uuid := app.require_student();
begin
  return coalesce((
    select jsonb_object_agg(n.session_id, jsonb_build_object('summary', n.summary, 'analysis', n.analysis, 'transcript', n.transcript))
    from public.mock_notes n join public.sessions s on s.id = n.session_id
    where s.student_id = v_st and n.status = 'ready'
      and (n.approved_at is not null or n.ready_at < now() - interval '24 hours')), '{}'::jsonb);
end $$;

revoke all on function public.approve_notes(uuid), public.student_notes() from public, anon;
grant execute on function public.approve_notes(uuid), public.student_notes() to authenticated;

-- Private bucket for mock audio. Written only through signed upload URLs minted by the server.
do $$
begin
  if to_regclass('storage.buckets') is null then return; end if;
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('recordings', 'recordings', false, 52428800, array['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/mpeg'])
  on conflict (id) do nothing;
end $$;
