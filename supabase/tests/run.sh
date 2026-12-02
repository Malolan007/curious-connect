#!/usr/bin/env bash
# Applies migrations to a throwaway local Postgres and runs SQL tests.
# Usage: npm run db:test   (needs a local postgres; see README)
set -euo pipefail
DB=rr_connect_test
PSQL="psql -v ON_ERROR_STOP=1 -q -X"
dropdb --if-exists "$DB" && createdb "$DB"
cd "$(dirname "$0")/.."
$PSQL -d "$DB" -f tests/00_supabase_shim.sql
for f in migrations/*.sql; do echo "apply $f"; $PSQL -d "$DB" -f "$f"; done
for f in tests/[0-9][1-9]_*.sql; do echo "run   $f"; $PSQL -d "$DB" -f "$f"; done
bash tests/parity.sh
echo "ALL SQL TESTS PASSED"
