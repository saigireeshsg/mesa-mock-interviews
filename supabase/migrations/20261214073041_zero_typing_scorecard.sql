-- Zero-typing scorecard: record whether feedback was sent as the AI filled it, or edited first.
alter table public.feedback drop constraint if exists feedback_source_check;
alter table public.feedback add constraint feedback_source_check check (source in ('typed', 'dictation', 'ai', 'ai_edited'));

-- Pull notes for ended mocks every 10 minutes, so the scorecard is ready before the interviewer opens the page.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select cron.unschedule('mesa-notes-sync') where exists (select 1 from cron.job where jobname = 'mesa-notes-sync');
select cron.schedule('mesa-notes-sync', '*/10 * * * *',
  $$select net.http_get('https://mesa-mock-interviews.vercel.app/api/cron/notes', timeout_milliseconds := 5000)$$);
