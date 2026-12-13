-- Security advisor: pin search_path on trigger functions.
alter function app.touch() set search_path = '';
alter function app.bump_resume_version() set search_path = '';
alter function app.init_resume_version() set search_path = '';
