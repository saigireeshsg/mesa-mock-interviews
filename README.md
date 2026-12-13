# Mesa Mock Interviews: Phase 1 backend

System of record for mock interviews at Mesa School of Business: programs, cohorts and students; an interviewer roster onboarded by the placement unit; booking, rubric feedback, and per-interviewer activity tracking. Internal tool: no finance data is stored.

Spec: PRD Phase 1 (R1 to R25). This repo implements the P0 and P1 backend.

## Stack and why

| Layer | Choice | Why |
|---|---|---|
| Database + auth + storage | **Supabase** (Postgres 17, email + password auth, RLS, private bucket) | One managed service covers the three hard parts. Free tier fits the pilot (~300 students, ~150 interviewers). |
| Business rules | **Postgres RLS + `SECURITY DEFINER` RPCs** | Quota, booking rules and row access are enforced in the database, so no UI bug or future client (mobile, Superset sync, AI agent) can bypass them. |
| App / API | **Next.js 16 on Vercel** (thin) | Only what the DB cannot do: parse CSV, create logins with the secret key, Google Calendar OAuth. |
| Tests | **pgTAP** (51 DB tests) + **Vitest** | The rules live in SQL, so the tests do too. |

What I deliberately did **not** build: a separate API server (PostgREST + RPCs already are the API), an ORM (two layers of schema to keep in sync), in-app payments or bank details (PRD non-goal; finance pays from its own vendor master).

## Data model

```
Program ─┬─ Cohort ─┬─ Group (section / squad / term / year)
         │          └─ Enrollment ── Student ── CareerProfile, Consents
         └─ InterviewerPrograms ── Interviewer
                                              ├─ Rates (per format, '*' = default)
                                              └─ AvailabilitySlots ── Session ── Feedback (rubric)
                                                                              └─ StudentRating
```

Key decisions:
- **Enrollment, not a `batch` column.** Students defer, drop and switch cohorts; UG runs 4 years, Ascend is part-time. A partial unique index allows one *active* enrollment per student.
- **`roll_no` is the upstream key.** CSV import upserts on it, so re-importing a Superset export never duplicates (R5). Moving an active student between cohorts is refused, not done silently.
- **Slots cannot overlap** per interviewer (GiST exclusion constraint); students cannot double-book a time.
- **Least-recently-asked first** in interviewer search, with monthly caps, so founders are not over-asked.
- **Closed signup, email + password.** Admins are created from the backend only (row in `public.staff_invites`, then add the user in Supabase Auth). Admins create interviewer logins from the interviewer page; the auth trigger links the user to the roster row by email.
- **Audit log** on every admin-editable table.

## Roles and access (RLS)

| | Students | Interviewers | Sessions / feedback |
|---|---|---|---|
| admin | all, write via import | all, write | all |
| leadership | read | read | read |
| interviewer | only students they have a session with (no consents) | self | own sessions; writes feedback for own completed sessions |
| student | self (can edit phone, personal email, LinkedIn only) | only their own interviewers | own; rates completed sessions |

## RPCs (call with `supabase.rpc(...)`)

| Function | Who | Purpose |
|---|---|---|
| `import_students(cohort, rows, dry_run)` | admin | Row-level preview or import with reasons (R4, R5) |
| `mark_students_invited(ids)` | admin | Invite tracking (R6) |
| `admin_update_interviewer(id, status, kind, is_internal)` | admin | Status pipeline (R12, R13) |
| `search_interviewers(function, format, from, to, program)` | admin, leadership | Directory with sessions, no-shows, rating, load (R14) |
| `book_session(slot, student, format, override_quota)` | admin, or student for self | Quota, opt-out, caps, format, overlap checks (R15, R19) |
| `cancel_session(session, reason)` | participants, admin | Late cancel inside 12h; reopens future slot (R17) |
| `mark_session(session, status)` | interviewer, admin | completed / no-show (R18) |

Views: `enrollment_coverage`, `cohort_coverage`, `cohort_rubric_averages` (R23), `payable_sessions` (R24). All `security_invoker`, so RLS applies.

HTTP routes (Next.js): `POST /api/admin/students/import` (CSV upload, preview, import, invites), `GET /auth/callback`.

## Run locally

```bash
npm install
npx supabase start            # needs Docker; applies migrations + seed
cp .env.example .env.local     # fill keys from `npx supabase status`
npm run dev
npx supabase test db          # pgTAP
npm test                      # unit tests
```

No Docker? `PGHOST=... PGUSER=postgres npm run test:db` runs migrations, seed and pgTAP on any Postgres 16+ with pgTAP installed, using `scripts/supabase-stub.sql`.

Seed roster emails (set a password in Supabase Studio to sign in locally): `admin@mesa.test`, `lead@mesa.test`, `asha@mesa.test`, `rohan@founders.test`, `aarav@students.mesa.test`.

## Not in this repo yet

- UI screens (next milestone).
- Google Calendar invites + Meet links and 24h/1h reminders (R16, R17, R22): needs a Google Workspace service account from Mesa; `sessions.calendar_event_id` and `meeting_url` are ready for it.
- Conflict-of-interest flag (needs "who is hiring from this cohort" data, which Superset holds).

## Hosted

Supabase project `mesa-mock-interviews` (ref `desvxxegpmxfrzrudmwl`, Mumbai ap-south-1), API `https://desvxxegpmxfrzrudmwl.supabase.co`. All migrations in `supabase/migrations` are applied with matching versions; no seed data (the seed is for local dev only). Remaining security-advisor warnings are the 8 intentional `SECURITY DEFINER` RPCs, each of which checks the caller's role first.

Before inviting real users: set Auth > URL Configuration (site URL + `/auth/callback`), turn off "Allow new users to sign up", and create the first admin (sign in once, then `update public.profiles set role = 'admin'` or insert the profile row).
