-- Mesa mock interview portal, Phase 1: core schema.
-- Hierarchy: Program > Cohort > Group; Student joins a Cohort through Enrollment.

create extension if not exists citext with schema extensions;
create extension if not exists btree_gist with schema extensions;

create schema if not exists app;
grant usage on schema app to authenticated, anon;

-- ---------- enums ----------
create type public.user_role          as enum ('admin', 'student', 'interviewer', 'leadership');
create type public.program_type       as enum ('full_time', 'part_time');
create type public.cohort_status      as enum ('planned', 'active', 'completed', 'archived');
create type public.group_kind         as enum ('section', 'squad', 'term', 'year');
create type public.invite_status      as enum ('not_invited', 'invited', 'opened', 'completed');
create type public.enrollment_status  as enum ('active', 'deferred', 'dropped', 'graduated');
create type public.placement_status   as enum ('opted_in', 'opted_out', 'placed', 'intern');
create type public.interviewer_kind   as enum ('faculty', 'coach', 'staff', 'alumni', 'peer', 'founder', 'cxo', 'expert', 'vendor');
create type public.interviewer_status as enum ('invited', 'pending_approval', 'profile_complete', 'active', 'paused', 'offboarded');
create type public.session_mode       as enum ('online', 'campus');
create type public.slot_status        as enum ('open', 'booked', 'withdrawn');
create type public.session_status     as enum ('scheduled', 'completed', 'no_show_student', 'no_show_interviewer', 'cancelled');
create type public.readiness_verdict  as enum ('not_ready', 'almost', 'ready');

-- ---------- identity ----------
-- One row per auth user. Role drives every RLS policy.
create table public.profiles (
  id          uuid primary key references auth.users (id) on delete cascade,
  role        public.user_role not null,
  email       extensions.citext not null unique,
  full_name   text,
  created_at  timestamptz not null default now()
);

-- ---------- academic structure ----------
create table public.programs (
  id                  uuid primary key default gen_random_uuid(),
  code                text not null unique check (code ~ '^[A-Z0-9_]{2,12}$'),
  name                text not null,
  type                public.program_type not null,
  duration_months     int  not null check (duration_months between 1 and 72),
  placement_enabled   boolean not null default true,
  default_mock_quota  int  not null default 10 check (default_mock_quota >= 0),
  created_at          timestamptz not null default now()
);

create table public.cohorts (
  id                      uuid primary key default gen_random_uuid(),
  program_id              uuid not null references public.programs (id) on delete restrict,
  name                    text not null,
  start_date              date not null,
  end_date                date not null,
  placement_window_start  date,
  placement_window_end    date,
  mock_quota              int check (mock_quota >= 0),   -- null = program default
  status                  public.cohort_status not null default 'planned',
  created_at              timestamptz not null default now(),
  unique (program_id, name),
  check (end_date > start_date),
  check (placement_window_end is null or placement_window_start is null or placement_window_end >= placement_window_start)
);
create index on public.cohorts (program_id);

create table public."groups" (
  id         uuid primary key default gen_random_uuid(),
  cohort_id  uuid not null references public.cohorts (id) on delete cascade,
  kind       public.group_kind not null default 'section',
  name       text not null,
  unique (cohort_id, name)
);

-- ---------- students ----------
-- Mesa is not the master of student identity: roll_no / superset_id are the stable keys from upstream.
create table public.students (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid unique references auth.users (id) on delete set null,
  roll_no               text not null unique,
  superset_id           text unique,
  full_name             text not null,
  email                 extensions.citext not null unique,   -- institutional email, used for login
  personal_email        extensions.citext,
  phone                 text,
  linkedin_url          text,
  invite_status         public.invite_status not null default 'not_invited',
  invited_at            timestamptz,
  profile_completed_at  timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (email::text ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);

create table public.enrollments (
  id                 uuid primary key default gen_random_uuid(),
  student_id         uuid not null references public.students (id) on delete cascade,
  cohort_id          uuid not null references public.cohorts (id) on delete restrict,
  current_term       int check (current_term between 1 and 12),
  status             public.enrollment_status not null default 'active',
  placement_status   public.placement_status not null default 'opted_in',
  opted_out_reason   text,
  created_at         timestamptz not null default now(),
  unique (student_id, cohort_id),
  check (placement_status <> 'opted_out' or opted_out_reason is not null)
);
create index on public.enrollments (cohort_id);
-- A student has at most one active enrollment at a time.
create unique index enrollments_one_active on public.enrollments (student_id) where status = 'active';

create table public.enrollment_groups (
  enrollment_id  uuid not null references public.enrollments (id) on delete cascade,
  group_id       uuid not null references public."groups" (id) on delete cascade,
  primary key (enrollment_id, group_id)
);

create table public.career_profiles (
  student_id               uuid primary key references public.students (id) on delete cascade,
  target_roles             text[] not null default '{}',
  target_sectors           text[] not null default '{}',
  work_experience_months   int check (work_experience_months >= 0),
  last_company             text,
  resume_path              text,             -- storage object path in bucket "resumes"
  resume_version           int not null default 0,
  preferred_mode           public.session_mode,
  availability_notes       text,
  languages                text[] not null default '{}',
  updated_at               timestamptz not null default now()
);

-- DPDP Act: explicit, timestamped, purpose-specific consent.
create table public.consents (
  student_id                uuid primary key references public.students (id) on delete cascade,
  recording_ok              boolean not null default false,
  share_feedback_ok         boolean not null default false,
  ai_analysis_ok            boolean not null default false,
  consented_at              timestamptz not null default now()
);

-- ---------- interviewers ----------
create table public.interviewers (
  id                       uuid primary key default gen_random_uuid(),
  user_id                  uuid unique references auth.users (id) on delete set null,
  full_name                text not null,
  email                    extensions.citext not null unique,
  phone                    text,
  linkedin_url             text,
  organisation             text,           -- current employer, used for conflict-of-interest flag
  designation              text,
  years_experience         int check (years_experience >= 0),
  city                     text,
  timezone                 text not null default 'Asia/Kolkata',
  languages                text[] not null default '{}',
  kind                     public.interviewer_kind not null,
  is_internal              boolean not null,
  alumni_cohort_id         uuid references public.cohorts (id),
  functions                text[] not null default '{}',   -- Product, Founder's Office, Growth, Sales, VC...
  formats                  text[] not null default '{}',   -- behavioural, case, guesstimate, product_sense...
  sectors                  text[] not null default '{}',
  levels                   text[] not null default '{}',   -- ug_intern, pgp, ascend_senior
  modes                    public.session_mode[] not null default '{online}',
  max_sessions_per_month   int not null default 4 check (max_sessions_per_month between 0 and 100),
  is_paid                  boolean not null default false,
  status                   public.interviewer_status not null default 'invited',
  source                   text,           -- who referred them
  last_asked_at            timestamptz,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);
create index on public.interviewers using gin (functions);
create index on public.interviewers using gin (formats);

create table public.interviewer_programs (
  interviewer_id  uuid not null references public.interviewers (id) on delete cascade,
  program_id      uuid not null references public.programs (id) on delete cascade,
  primary key (interviewer_id, program_id)
);

-- Admin-only commercial data. Kept out of "interviewers" so RLS can hide PAN entirely.
-- No bank details by design: finance pays from its own vendor master.
create table public.interviewer_commercials (
  interviewer_id      uuid primary key references public.interviewers (id) on delete cascade,
  currency            char(3) not null default 'INR',
  pan                 text check (pan is null or pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  gst_no              text check (gst_no is null or gst_no ~ '^[0-9]{2}[A-Z0-9]{13}$'),
  finance_vendor_id   text,
  contract_signed_on  date
);

-- Rate per format; format '*' is the default rate.
create table public.interviewer_rates (
  interviewer_id  uuid not null references public.interviewers (id) on delete cascade,
  format          text not null default '*',
  amount          numeric(10,2) not null check (amount >= 0),
  primary key (interviewer_id, format)
);

-- ---------- availability, sessions, feedback ----------
create table public.availability_slots (
  id              uuid primary key default gen_random_uuid(),
  interviewer_id  uuid not null references public.interviewers (id) on delete cascade,
  starts_at       timestamptz not null,
  ends_at         timestamptz not null,
  mode            public.session_mode not null default 'online',
  status          public.slot_status not null default 'open',
  created_at      timestamptz not null default now(),
  check (ends_at > starts_at and ends_at - starts_at <= interval '3 hours'),
  -- an interviewer cannot publish overlapping live slots
  constraint slots_no_overlap exclude using gist (
    interviewer_id with =, tstzrange(starts_at, ends_at) with &&
  ) where (status <> 'withdrawn')
);
create index on public.availability_slots (starts_at) where status = 'open';

create table public.sessions (
  id                uuid primary key default gen_random_uuid(),
  slot_id           uuid unique references public.availability_slots (id),
  interviewer_id    uuid not null references public.interviewers (id),
  student_id        uuid not null references public.students (id),
  enrollment_id     uuid not null references public.enrollments (id),
  format            text not null,
  scheduled_at      timestamptz not null,
  duration_min      int not null default 45 check (duration_min between 15 and 180),
  mode              public.session_mode not null default 'online',
  meeting_url       text,
  calendar_event_id text,
  status            public.session_status not null default 'scheduled',
  -- Commercial snapshot at booking, so later rate edits never rewrite history.
  is_paid           boolean not null default false,
  rate_amount       numeric(10,2),
  currency          char(3),
  quota_override    boolean not null default false,
  booked_by         uuid references auth.users (id),
  late_cancel       boolean not null default false,
  cancel_reason     text,
  status_changed_at timestamptz,
  created_at        timestamptz not null default now(),
  check (not is_paid or rate_amount is not null)
);
create index on public.sessions (student_id);
create index on public.sessions (interviewer_id, scheduled_at);
create index on public.sessions (enrollment_id);

create table public.feedback (
  session_id         uuid primary key references public.sessions (id) on delete cascade,
  communication      smallint not null check (communication between 1 and 4),
  structure          smallint not null check (structure between 1 and 4),
  role_knowledge     smallint not null check (role_knowledge between 1 and 4),
  problem_solving    smallint not null check (problem_solving between 1 and 4),
  self_presentation  smallint not null check (self_presentation between 1 and 4),
  strengths          text not null check (length(strengths) between 1 and 4000),
  top_fixes          text[] not null check (cardinality(top_fixes) between 1 and 3),
  verdict            public.readiness_verdict not null,
  submitted_by       uuid references auth.users (id),
  submitted_at       timestamptz not null default now()
);

create table public.student_ratings (
  session_id          uuid primary key references public.sessions (id) on delete cascade,
  interviewer_rating  smallint not null check (interviewer_rating between 1 and 5),
  usefulness          smallint not null check (usefulness between 1 and 5),
  comment             text,
  submitted_at        timestamptz not null default now()
);

-- ---------- audit ----------
create table public.audit_log (
  id          bigint generated always as identity primary key,
  actor       uuid,
  table_name  text not null,
  row_pk      text,
  action      text not null,
  old_row     jsonb,
  new_row     jsonb,
  at          timestamptz not null default now()
);
create index on public.audit_log (table_name, at desc);
