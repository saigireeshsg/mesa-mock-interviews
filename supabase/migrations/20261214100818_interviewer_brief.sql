-- AI pointers for the interviewer (opener, 3 probes, what to listen for), cached per mock. Written by the server only.
alter table public.sessions add column if not exists iv_brief jsonb, add column if not exists iv_brief_at timestamptz;
