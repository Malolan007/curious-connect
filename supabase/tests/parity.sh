#!/usr/bin/env bash
# Client/database validator parity. Needs the test database from run.sh to exist.
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=rr_connect_test
{
  cat <<'SQL'
create or replace function pg_temp.parity(i int, t text, cfg text, client_ok boolean, must_reject boolean) returns void language plpgsql as $$
declare msg text := public.validate_slide_config(t::public.slide_type, cfg::jsonb);
begin
  if client_ok and msg is not null then
    raise exception 'case % (%): client accepts but database rejects (%): %', i, t, msg, cfg;
  end if;
  if must_reject and msg is null then
    raise exception 'case % (%): database accepts something it must reject: %', i, t, cfg;
  end if;
end $$;
SQL
  npx vite-node scripts/parity-cases.ts
} | psql -v ON_ERROR_STOP=1 -q -X -d "$DB" -o /dev/null
echo "validator parity OK"
