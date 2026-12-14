-- Note-taker bot (Recall.ai) scheduled at booking; one bot per mock.
alter table public.sessions add column recall_bot_id text unique;
