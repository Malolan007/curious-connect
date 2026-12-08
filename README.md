# ECHO

Browser-based audience engagement platform (polls, word clouds, quizzes, Q&A, scales, ranking) for
corporate events and workshops. React + TypeScript + Vite + Tailwind on the front end; Supabase
(Postgres, Realtime, Auth, RLS) for everything else. No custom server. Zero-cost tiers only.

Participants join on their phones at `/join?pin=123456`. Presenters work at `/admin` and show the live
screen at `/present/:eventId`.

## Status: all seven phases built in code; not yet verified on a live system

| Area | State |
|---|---|
| Scaffold, routing, design tokens | Done |
| Database schema, RLS, event, builder, participant and results functions | Done. SQL tests 01 to 04 passed at Phase 4 |
| Presentation builder, 11 slide types, dashboard, launch, phone-view preview, editable description | Done in code |
| Join by PIN or QR link, optional name, token session, every activity on phones | Done in code |
| Live display: results for every interactive type, word cloud, feeds, quiz timer and reveal, transitions | Done in code |
| Supabase Realtime (public state channel, private owner-only response hints) with fallback polling | Done in code; **never exercised on real Supabase** |
| Moderation (open-ended answers and Q&A), event settings | Done in code |
| Quiz scoring on the server, correctness and rank on phones after reveal, leaderboard on the display | Done (migration 7). SQL tests pass in the in-memory demo database; not yet on real PostgreSQL or Supabase |
| CSV export of responses, quiz scores and Q&A (dashboard, control bar, event-ended screen) with spreadsheet-formula protection | Done in code; CSV logic unit tested |
| Vote flooding limit, security headers (`public/_headers`), dependency audit, load-test script, test report template | Done in code. Migration 8 and its test pass in the in-memory demo database; not yet on real PostgreSQL |
| Deployment guide and final docs | Written (`docs/DEPLOYMENT.md`) |
| Slide backgrounds: the built-in Shine On picture (default for new slides), three solid colours, or an uploaded picture (JPG, PNG, WebP; shrunk to 1920x1080 in the browser) with adjustable darkening | Done (migrations 9 and 10, Supabase Storage). SQL test 07 and 19 shared validator cases pass in the demo database; not yet on real Supabase Storage |
| **Anything run against a live Supabase project, on Cloudflare, in a real browser, or on a real phone** | **Not verified** |
| **Local demo** (`npm run demo`) | Runs the real migrations in an in-memory database with stand-ins for sign-in and Realtime. See `demo/README.md` |
| **Load test; PostgREST e2e** | **Not run** |

Verified (2 December 2026): TypeScript typecheck, 164 unit, hook and component tests (19 files), production build, `npm audit` (0 vulnerabilities), SQL tests 01 to 06 in an in-memory PGlite database (`npm run demo:sql-test`), 28 smoke checks through the real Supabase client against the local demo (`npm run demo:smoke`), and
that `scripts/load-test.ts` compiles and refuses to run without `--confirm`. Verified earlier (Phase 4, previous developer): SQL tests 01 to 04,
a client and database validator parity check and 25 end-to-end checks through PostgREST.
Not verified: the pages as rendered in a browser (the owner is reviewing them in the demo), drag and drop, behaviour on real phones, **Supabase Realtime delivery**, Supabase's own gateway,
Cloudflare, anything under load. `docs/TEST_REPORT.md` lists exactly what was and was not run.

## Known limitations

- Nothing has been run against a live Supabase project. Migrations 7 and 8 and their tests are the least-proven part.
- Realtime delivery and message limits are unmeasured. The free tier allows about 100 messages per second, which a slide change to
  100 phones reaches. Phones fall back to polling if messages are lost. Do not promise a participant count before the load test.
- The display (`/present/:eventId`) needs the presenter's login. There is no read-only shareable display link.
- The profanity filter is a basic English whole-word list and does not catch disguised spellings.
- Participants cannot rename themselves; there is no kick or ban.
- A quiz slide's score is hidden until Reveal. If a presenter moves on without revealing, that score then counts in totals.
- Exports are available for the latest ended event per presentation (dashboard) and for the event you are running. Older events'
  data stays in the database but has no screen.
- The display shows at most 10 open-ended answers, 6 Q&A questions and the 80 most frequent words at a time.
- Word-cloud moderation has no screen yet (the database function exists), and scales have no optional neutral midpoint.
- Slides are locked while an event is not ended. End the event to edit again.
- `recharts` is installed but unused (result bars are hand-built, decision D23). Remove it or use it; it is an owner decision
  because the original specification lists a chart library as part of the stack.
- If Realtime is unavailable the app still works: the display refreshes every 2 s and phones every 3 s.
- Leave the Supabase setting for private-only Realtime channels **off** (phones use a public state channel).

## Future enhancements

Image upload with Supabase Storage; shareable read-only display link; participant rename and kick; phone-as-remote for the presenter;
presentation templates; past-event history and analytics; multi-language participant UI; stronger abuse detection; Excel export;
SSO for presenters; team workspaces; custom branding; word-cloud shapes and rotation; participant-visible results.

## Documentation

| File | For |
|---|---|
| `HANDOVER.md` | Continuing development: status per phase, requirements traceability, decisions, risks |
| `docs/SETUP.md` | Setting up Supabase, GitHub and Cloudflare, running the app, and testing it (automated and manual) |
| `docs/DEPLOYMENT.md` | The order of work for going live, with checks at each step |
| `docs/TEST_REPORT.md` | What was tested, what was not, and the plan with blanks to fill in |
| `docs/ARCHITECTURE.md` | Architecture, real-time design and free-tier constraints |

## Try it now (no Supabase needed)

```bash
npm run demo
```

Starts the app with an in-memory database and a sample deck. Details and limits: `demo/README.md`.
## Run locally

```bash
npm install
cp .env.example .env        # set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY (public key only)
npm run dev
npm test            # unit, hook and component tests
npm run db:test     # SQL tests (needs local PostgreSQL)
```

## Database

1. Create a free project at supabase.com.
2. Apply the ten files in `supabase/migrations/` in order (SQL editor, or `supabase db push` with the CLI).
3. Authentication > Providers: keep Email enabled. For demos, turn off "Confirm email" so new
   presenter accounts can sign in immediately (the default mail sender is heavily rate-limited).
4. To make someone an admin, run in the SQL editor: `update public.profiles set role = 'admin' where id = '<user id>';`

### Local SQL tests (no Supabase needed)

Requires a local PostgreSQL with `createdb`/`psql` on the PATH.

```bash
npm run db:test
```

This builds a throwaway database with a small Supabase shim (`supabase/tests/00_supabase_shim.sql`),
applies every migration and runs the assertions in `supabase/tests/`. The shim imitates `auth.uid()`
and the `anon`/`authenticated` roles; it does not test Realtime or PostgREST.

Optional end-to-end check through a real PostgREST (download the binary from github.com/PostgREST/postgrest/releases):

```bash
npm run db:test && POSTGREST=/path/to/postgrest bash supabase/tests/e2e.sh
```

## Security model (summary)

- The browser only ever holds the public anon/publishable key. Never use the `service_role` key here.
- `anon` (participants) has no table privileges. Participants act only through
  `SECURITY DEFINER` functions that check a secret per-participant token (only its SHA-256 hash is stored).
- PIN guessing is rate limited per client address (30 failures per 10 minutes).
- Presenters read and write only their own data (RLS). `profiles.role` cannot be self-edited.
- Correct quiz answers live in `slide_secrets`, which participants can never read.
- Slides are locked while an event for that presentation is not ended.

See `docs/ARCHITECTURE.md` for the real-time design and the free-tier constraints behind it.

## Project layout

`src/` follows the structure agreed in the spec (components, pages, hooks, lib, services, types,
contexts). `supabase/migrations` holds versioned SQL; `supabase/tests` holds SQL tests.
