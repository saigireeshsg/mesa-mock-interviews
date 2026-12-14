alter table public.sessions add column if not exists prep_kit jsonb, add column if not exists prep_kit_at timestamptz;
comment on column public.sessions.prep_kit is 'AI prep kit for the student (Gemini). Written by the server with the secret key after the student_home ownership check.';
