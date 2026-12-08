# Deploying ECHO

A checklist for taking the code from this repository to a public site. The click-by-click detail (screens, troubleshooting,
free-tier limits) is in `docs/SETUP.md`; this file is the order of work and what to check at each step.

Nothing here has been performed by the developer: it needs your Supabase, GitHub and Cloudflare accounts. Record outcomes in
`docs/TEST_REPORT.md`.

## Optional: see it working first

`npm run demo` runs the whole product locally with an in-memory database and no accounts (see `demo/README.md`). `npm run demo:sql-test` runs the SQL tests the same way, with no PostgreSQL installed. Neither replaces the live checks below.

## Before you start

- `npm install`, `npm run typecheck`, `npm test` and `npm run build` all pass on your machine.
- You have a Supabase account (free plan), a GitHub account and a Cloudflare account.

## 1. Supabase

1. Create a project (SQL editor and settings are described in `docs/SETUP.md` sections 2 to 5).
2. Apply the **ten** migrations in `supabase/migrations/` **in order**, one at a time, in the SQL editor. Stop at the first
   error and do not continue.

   | # | File | Adds |
   |---|---|---|
   | 1 | `20260101000001_schema.sql` | Tables, enums, triggers |
   | 2 | `20260101000002_rls.sql` | RLS and ownership helpers |
   | 3 | `20260101000003_event_functions.sql` | Create event, PIN, status |
   | 4 | `20260101000004_builder_functions.sql` | Slide operations and validation |
   | 5 | `20260101000005_participants.sql` | Join, state, submissions, limits |
   | 6 | `20260101000006_realtime_results.sql` | Realtime triggers, results, moderation |
   | 7 | `20260101000007_quiz_scoring_exports.sql` | Quiz scoring, reveal to phones, leaderboard, export data |
   | 8 | `20260101000008_flood_limits.sql` | Vote burst limit |
   | 9 | `20260101000009_slide_backgrounds.sql` | Storage bucket `slide-backgrounds` and its policies; picture backgrounds allowed on slides |
   | 10 | `20260101000010_shineon_default.sql` | Allows the built-in Shine On background (the default for new slides) |

   Migrations 7 and 8 have run only in the in-memory demo database (`npm run demo:sql-test`), not on real PostgreSQL or Supabase. If one fails, copy
   the exact error message and the line it points to.
3. Authentication: Email provider on; "Confirm email" off for demos.
4. Realtime: enabled; the "private-only channels" setting **off**.
5. Copy the Project URL and the **publishable** key. Never use a secret or `service_role` key.

**Check:** Table Editor shows 12 tables with RLS on. Sign up through the app and confirm a row appears in `profiles`.

## 2. Verify the database on the live project (Phase 6 risks)

Do these before inviting anyone. Tick them off in `docs/TEST_REPORT.md` section 3.

- R2: in the SQL editor run `select has_function_privilege('anon', 'public.visible_scores(uuid)', 'execute');` The result must be `false`. Do the same for
  `public.participant_standing(uuid, uuid)` and `public.answer_text(public.slide_type, jsonb, jsonb)`.
- R2 (the other direction): `select has_function_privilege('anon', 'public.get_leaderboard(uuid, int)', 'execute');` must be `false`, and
  `select has_function_privilege('anon', 'public.get_my_standing(text)', 'execute');` must be `true`.
- Open **Advisors** (Security) in the dashboard and read every warning. Note them in the report.
- R1: join from a phone and from a laptop on different networks; wrong PINs from one should not block the other.

## 3. Run it locally against the live project

1. `copy .env.example .env` and fill in the two values.
2. `npm run dev -- --host`, then follow `docs/SETUP.md` section 7 including "Check the live results and Realtime".
3. The control bar dot must be green. If it is amber, fix Realtime before continuing.

## 4. GitHub

All work should go on a branch and be merged by you.

```bash
git checkout -b release/phase-7
git add .gitignore .env.example docs scripts src supabase public index.html package.json package-lock.json tsconfig*.json vite.config.ts vitest.config.ts README.md HANDOVER.md .kiro
git status        # confirm there is no .env and no node_modules in the list
git commit -m "ECHO phases 5 to 7"
git push -u origin release/phase-7
```

Then open a pull request on GitHub and merge it when you are satisfied.

## GitHub Pages (automated alternative)

The `.github/workflows/pages.yml` workflow builds and deploys the site whenever changes are pushed to `main` (or when
started manually from the Actions tab). In the repository's **Settings → Pages**, set the build and deployment source
to **GitHub Actions**.

Add these repository Actions secrets if the deployed site should connect to Supabase:

- `VITE_SUPABASE_URL`: the Supabase project URL
- `VITE_SUPABASE_ANON_KEY`: the public publishable/anon key (never a secret or `service_role` key)

These are embedded in the public frontend build. The workflow also preserves client-side routes, so direct navigation
and refreshes such as `/admin` work. Set the Supabase **Site URL** and allowed redirect URLs to the Pages site URL shown
by the workflow.

## 5. Cloudflare Pages

Settings: build command `npm run build`, output directory `dist`, environment variables `VITE_SUPABASE_URL`,
`VITE_SUPABASE_ANON_KEY` (publishable key) and `NODE_VERSION` = `22`.

- **Check:** open the site, then open `/admin` directly and refresh. It must load (no "not found").
- **Check:** open the browser developer tools console on `/`, `/admin`, a live presentation and a phone view. There must be no
  "Refused to load ... Content Security Policy" messages. If there are, the policy in `public/_headers` needs the blocked
  origin added; send the exact message to the developer.
- Set Supabase **Site URL** to the Cloudflare address.

## 6. Test on real devices

1. Open the presentation screen on the deployed address and scan the QR code with two or three different phones.
2. Run the 20 scenarios (`docs/TEST_REPORT.md` section 2), including quiz scoring, the leaderboard and exports.
3. Load test: start a throwaway event with a poll slide, then run
   `node scripts/load-test.ts --participants 50 --confirm` and then `--participants 100`
   (setup of environment variables is at the top of that file). End or delete the event afterwards.
4. Fill in the report with measured results only.

## 7. Go-live checklist

- [ ] All ten migrations applied, no errors
- [ ] Storage shows the `slide-backgrounds` bucket (public, 5 MB, JPEG/PNG/WebP); uploading a slide background works and it shows on the big screen
- [ ] R2 privilege checks passed; security advisor warnings read
- [ ] Site loads at `/admin` directly; no CSP errors in the console
- [ ] Green Realtime dot; votes appear on the big screen without waiting
- [ ] Quiz scoring, reveal on phones and leaderboard checked with at least two phones
- [ ] Three CSV exports open correctly in Excel
- [ ] Load test run at 50 and at 100; results written in the report
- [ ] Supabase project not paused (restore it the day before a demo)
- [ ] Demo uses synthetic data only

## If something goes wrong

- A migration fails: stop, copy the error. For a new project it is safe to delete it and start again; for one with data, add a
  new migration rather than editing an applied file.
- The display shows nothing: sign in as the event's owner and reload; check the dot colour.
- Phones are slow: check the load test numbers and the Supabase dashboard's Realtime and database charts during an event.
