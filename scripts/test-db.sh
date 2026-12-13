#!/usr/bin/env bash
# Run migrations + seed + pgTAP tests against a plain Postgres (no Docker needed).
# Usage: PGHOST=... PGPORT=... PGUSER=postgres scripts/test-db.sh
# With the Supabase CLI and Docker instead: `supabase start && supabase test db`.
set -euo pipefail
cd "$(dirname "$0")/.."
DB="${TEST_DB:-mesa_test}"
psql -qX -v ON_ERROR_STOP=1 -d postgres -c "drop database if exists $DB" -c "create database $DB"
run() { psql -qX -v ON_ERROR_STOP=1 -d "$DB" -f "$1" >/dev/null; }
run scripts/supabase-stub.sql
for f in supabase/migrations/*.sql; do run "$f"; done
run supabase/seed.sql
psql -qX -d "$DB" -c "create extension if not exists pgtap with schema extensions" -c "alter database $DB set search_path = public, extensions"
pg_prove -d "$DB" supabase/tests/database/*.sql
