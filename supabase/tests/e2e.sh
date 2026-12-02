#!/usr/bin/env bash
# Optional: runs the participant flow through a real PostgREST against the test database.
# Needs: the DB from `npm run db:test`, and a PostgREST binary (set POSTGREST=/path/to/postgrest).
set -euo pipefail
cd "$(dirname "$0")/../.."
DB=rr_connect_test
PG="${POSTGREST:?set POSTGREST to the postgrest binary}"
SECRET="test-secret-test-secret-test-secret-123456"
OWNER=aaaaaaaa-1111-0000-0000-00000000000e

psql -v ON_ERROR_STOP=1 -q -X -d "$DB" <<SQL
insert into auth.users (id, email) values ('$OWNER', 'e2e@example.com');
set role authenticated; set request.jwt.claim.sub = '$OWNER';
insert into public.presentations (id, owner_id, title) values ('abababab-0000-0000-0000-00000000000e', '$OWNER', 'E2E deck');
select public.add_slide('abababab-0000-0000-0000-00000000000e', 'poll', 'Pick', '{"options":["A","B"]}');
create temp table quiz_slide as select public.add_slide('abababab-0000-0000-0000-00000000000e', 'quiz', 'Quiz', '{"options":["w","x","y"],"time_limit":20,"points":1000,"speed_bonus":true}') as id;
select public.save_slide(id, 'quiz', 'Quiz', '{"options":["w","x","y"],"time_limit":20,"points":1000,"speed_bonus":true}', '{"correct":1}') from quiz_slide;
create temp table out as select event_id, pin from public.create_event('abababab-0000-0000-0000-00000000000e');
select public.set_event_status(event_id, 'live') from out;
reset role;
SQL
read -r EVENT PIN <<<"$(psql -At -F ' ' -X -d "$DB" -c "select id, pin from public.events where owner_id = '$OWNER'")"
SLIDE=$(psql -At -X -d "$DB" -c "select active_slide_id from public.events where id = '$EVENT'")
QUIZ=$(psql -At -X -d "$DB" -c "select id from public.slides where presentation_id = 'abababab-0000-0000-0000-00000000000e' and type = 'quiz'")

cat > /tmp/pgrst-e2e.conf <<CONF
db-uri = "postgres:///$DB?host=/var/run/postgresql&user=root"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$SECRET"
server-port = 3000
CONF
"$PG" /tmp/pgrst-e2e.conf >/tmp/pgrst.log 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true' EXIT
for i in $(seq 1 30); do curl -s -o /dev/null http://localhost:3000/ && break; sleep 0.5; done

# A bare PostgREST validates the key as a JWT (real Supabase's gateway accepts sb_publishable_ keys itself).
ANON_JWT=$(SECRET="$SECRET" node -e "
const c=require('crypto'),b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const h=b({alg:'HS256',typ:'JWT'})+'.'+b({role:'anon',exp:Math.floor(Date.now()/1000)+3600});
console.log(h+'.'+c.createHmac('sha256',process.env.SECRET).update(h).digest('base64url'))")
VITE_SUPABASE_URL=http://localhost:3000 VITE_SUPABASE_ANON_KEY="$ANON_JWT" \
E2E_JWT_SECRET="$SECRET" E2E_PIN="$PIN" E2E_POLL_SLIDE="$SLIDE" E2E_EVENT="$EVENT" E2E_OWNER="$OWNER" E2E_QUIZ_SLIDE="$QUIZ" \
  npx vite-node scripts/e2e-postgrest.ts
