# ECHO: How to Set Up and Test

From a brand-new Supabase account to a public URL your audience can use, plus how to test it.
Written for the **Phase 7** build (2 December 2026). If the code has moved on, `HANDOVER.md` has the current status.

Everything here is free. Allow 60 to 90 minutes the first time. You do not need to be a developer, but you will
copy and paste text and run a few commands.

**You need**

| Item | Notes |
|---|---|
| Supabase account | Free plan is enough. |
| GitHub account | Free. Needed in section 9. |
| Cloudflare account | Free. Needed in section 10. |
| Node.js 20 or newer | The "LTS" download from nodejs.org. Check with `node -v`. |
| Git | git-scm.com. Check with `git --version`. |
| A code editor | VS Code is fine. You only need it to open files and copy their contents. |

**What works today**: a presenter can sign in, build presentations with all 11 slide types (with a phone-view
preview), launch an event, and run it from the presentation screen: start, next and previous slide, close and reopen,
pause, end, event settings, and moderation. Participants join by PIN or QR code on their phones and answer every
question type. The big screen shows **live results** (bars, word cloud, answer and question feeds, rating distribution,
ranking) that update through Supabase Realtime, with a fallback to refreshing every few seconds.
Quiz answers are scored on the server, phones show correct or incorrect, points and rank after you press Reveal, and the big screen shows a leaderboard. Responses, quiz scores and Q&A questions can be downloaded as CSV files.
**Nothing has been run against a live Supabase project yet.** To try the product first with no setup, run `npm run demo` (see `demo/README.md`). Section 3 tells you what to do if one fails.
**Realtime has been tested only against stand-ins**; sections 3, 7 and 8 tell you how to check it on your project.

---

## 0. Try it first without Supabase (optional)

To see the product working before creating any accounts, run `npm install` and then `npm run demo` in the project folder. It starts the app with an in-memory database and a sample deck, and prints the addresses to open. Sign in at `/admin` with `demo@echo.test` / `DemoPass123`. Everything is erased when you stop it. It is not Supabase and not a test of Supabase, so sections 2 onward are still needed for a real event. Details: `demo/README.md`.

## 1. Run the app on your computer

1. Unzip the project. You get a folder called `echo`.
2. Open a terminal in that folder (Windows: click the folder's address bar, type `cmd`, Enter. Mac: right-click the
   folder, "New Terminal at Folder").
3. Install dependencies (a minute or two): `npm install`
4. Start the app: `npm run dev`
5. Open the address it prints, normally `http://localhost:5173`.

You should see the join screen. Visit `/admin`: you are sent to a sign-in page with an orange "Supabase is not
configured" notice. That is expected; the next sections fix it. Stop the server with Ctrl+C.

## 2. Create your Supabase project

1. Sign in at supabase.com and open the dashboard.
2. Click **New project** (create an organization first if asked; choose the **Free** plan).
3. Name: `echo`. **Database password:** click "Generate a password" and save it in a password manager now.
   **Region:** closest to your audience (for India, South Asia (Mumbai)).
4. Click **Create new project** and wait about two minutes.

Dashboard menu names change from time to time. If a label below differs slightly, look for the closest match.

## 3. Load the database

The database is defined by **ten SQL files** in `supabase/migrations`. Run them **in order**, once each.

1. In Supabase open **SQL Editor**, click **New query**.
2. Open `supabase/migrations/20260101000001_schema.sql` on your computer, select all, copy.
3. Paste into the SQL Editor and click **Run**. You should see "Success. No rows returned". If Supabase warns about the
   query, read it and confirm; these files only create objects in your own new project.
4. Repeat for, in this order:
   1. `20260101000002_rls.sql`
   2. `20260101000003_event_functions.sql`
   3. `20260101000004_builder_functions.sql`
   4. `20260101000005_participants.sql`
   5. `20260101000006_realtime_results.sql`
   6. `20260101000007_quiz_scoring_exports.sql`
   7. `20260101000008_flood_limits.sql`
   8. `20260101000009_slide_backgrounds.sql` (creates the storage bucket for slide background pictures)
   9. `20260101000010_shineon_default.sql` (allows the built-in Shine On background; without it, saving a new slide fails)

**If a file fails, stop.** Do not run later files. Note the exact error. To start over cleanly, delete the project
(Project Settings, General, Delete project) and create a fresh one.

**Never edit a migration file that has already been run on a Supabase project.** Changes go in a new, higher-numbered
file (see `HANDOVER.md`).

**If you already ran files 1 to 6** from an earlier version of this guide, run only files 7 and 8.

**Check it worked**: open **Table Editor**. You should see 12 tables: `profiles`, `presentations`, `slides`,
`slide_secrets`, `events`, `event_settings`, `participants`, `responses`, `quiz_scores`, `qa_votes`, `blocked_terms`,
`join_failures`. Each should show Row Level Security (RLS) enabled. This is what keeps one presenter's data away from
others. It must not be turned off.

### Check Realtime

File 6 makes the database send small "something changed" messages through Supabase Realtime, so the big screen and
phones update at once.

1. In the dashboard open the **Realtime** settings (Project Settings, or the Realtime section).
2. Make sure Realtime is **enabled**. If there is a setting that restricts the project to **private-only channels** (or
   disables public access), leave it **off**: phones use one public channel for slide changes. Private channels are used
   only for the presenter's response notifications, and the database policy limits them to the event's owner.
3. Nothing else is needed. If Realtime is unavailable, ECHO still works by refreshing every few seconds.

## 4. Set up sign-in

Presenters sign in with email and password.

1. Open **Authentication** and find the sign-in methods or providers section. Make sure **Email** is enabled.
2. For demos, turn **off** "Confirm email". Otherwise new accounts must click an emailed link, and Supabase's built-in
   sender allows only a handful of emails per hour, so sign-ups stall.
3. After you publish the site (section 10), return to the URL configuration page here and set **Site URL** to your
   public address.

## 5. Copy your project URL and key

1. Open **Project Settings** (gear icon), then **API Keys**. The **Connect** button at the top of the project also shows
   them.
2. Copy the **Project URL** (like `https://abcdefgh.supabase.co`).
3. Copy the **Publishable key** (starts with `sb_publishable_`). If there is none, click **Create new API keys**. Older
   projects show an "anon" key; Supabase is retiring the anon and service_role keys by the end of 2026, so prefer the
   publishable key.

**Never use the Secret key** (`sb_secret_...`) or a `service_role` key in this app. They bypass all security and must
never go in website code or GitHub. The publishable key is designed to be public; the security comes from the database
rules loaded in section 3.

## 6. Connect the app

1. In the `echo` folder copy `.env.example` to `.env` (Mac/Linux: `cp .env.example .env`; Windows:
   `copy .env.example .env`).
2. Fill in:

```
VITE_SUPABASE_URL=https://YOUR-PROJECT-REF.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_...
```

(The variable says `ANON_KEY` for historical reasons; it accepts the publishable key.)

3. Stop the dev server and run `npm run dev` again. Environment files are read only at start-up. `.env` is excluded from
   Git automatically.

## 7. Try the presenter side

1. Go to `http://localhost:5173/admin/login`. The orange notice should be gone.
2. Choose **Need an account? Create one**, enter an email and a password of 8+ characters. With "Confirm email" off you
   are signed in at once.
3. Click **New presentation**, give it a title, create it. The builder opens.
4. Add a Word cloud, a Multiple choice and a Quiz with **Add slide**. On the quiz, tick the radio button beside the
   correct answer. Edit the question text and watch the status go "Unsaved changes", "Saving", "Saved".
5. Drag a thumbnail by its grip handle to reorder (or focus the handle, press Space, use arrow keys, Space again).
   Use the copy and bin icons to duplicate or delete. Switch **Edit** / **Preview**. Change background and limits on
   the right.
6. Click **Launch event**. The presentation screen opens with a 6-digit PIN and QR code. A quiz without a correct
   answer blocks launching with a message naming it.
7. Back on the dashboard the presentation shows its event status and PIN. Slides are locked while the event runs. Click
   **End** to finish and unlock editing.

### Try it as a participant

The catch when testing on your own computer: the QR code holds the address of the page it is shown on, and a phone
cannot reach `localhost`.

1. Start the app with `npm run dev -- --host`. It prints a **Network** address such as `http://192.168.1.20:5173`.
   Your phone must be on the same Wi-Fi.
2. Open the presentation screen using that Network address instead of `localhost`, or test on your published
   Cloudflare site, where the problem does not exist.
3. On the phone scan the QR code, or open the site and type the PIN. Enter a name or leave it blank, tap **Join**.
   The phone shows "You're in".
4. On the presentation screen move the mouse to show the control bar and click **Start event**. The phone shows the
   first slide.
5. Answer on the phone. The bar shows the response count. Use its arrow buttons or the left/right arrow keys to change
   slides; Close, Reopen, Pause and End control the session. A closed or paused session stops accepting answers.
6. **Join code** (or press Q) overlays the PIN and QR for late joiners.
7. Refresh the phone's browser: it rejoins by itself and remembers what you already answered.

### Check the live results and Realtime

1. Look at the small dot at the left of the presentation screen's control bar. **Green** means Realtime is connected;
   **amber** means it is not, and the screen refreshes every 2 seconds instead (everything still works).
2. With a poll or word cloud slide open, answer on the phone. With Realtime connected the result should appear on the
   big screen almost at once, not after a few seconds.
3. Try each result type: multiple choice and multiple selection bars, word cloud (repeat a word from two phones: it
   grows), open-ended cards, Q&A (upvote from a second phone: the order changes), rating (distribution and average),
   ranking (ordered by points).
4. On a quiz slide the screen shows a countdown and an answer count. **Reveal** shows the distribution with the correct
   answer highlighted.
5. On an open-ended or Q&A slide click **Moderate** in the control bar; an X appears on each item. Removing one makes it
   disappear from the screen and from phones.
6. Click the **gear** icon to change event settings (ask for names, block profanity, maximum participants). They apply to
   people who join afterwards.
7. Turn the phone's Wi-Fi off and on. It should show "Reconnecting", then catch up by itself.
8. In the builder, open **Preview**, then **Phone**, to see what participants will see (it cannot be used).

### Try quiz scoring, the leaderboard and export

1. Use two phones with different names. On a quiz slide, answer correctly on one and incorrectly on the other. While the
   question is open, neither phone shows whether it was right.
2. Press **Reveal**. The screen shows the correct answer and a **Leaderboard** beside it. Each phone shows Correct or Not
   quite, the points earned (a quicker correct answer earns more when the speed bonus is on, never less than half), its
   total and its rank.
3. Click **Export** in the control bar and download each file. Open them in Excel or Google Sheets. Participants who gave no
   name appear as "Anonymous #" followed by four characters. A response that starts with `=`, `+`, `-` or `@` is shown as
   text with a leading apostrophe on purpose, so a spreadsheet cannot run it as a formula.
4. End the event. The "event ended" screen and the dashboard card both keep an **Export** button for that event.
5. In the builder, the line under the presentation title is the description. Edit it and click away; it saves.

### Load test (optional, before a big event)

`scripts/load-test.ts` joins many pretend participants to a throwaway live event on your project and measures joins,
Realtime connections, the slide-change broadcast and a simultaneous vote. The instructions are at the top of the file.
It uses real project quota, so use a test event and end or delete it afterwards. Put the results in `docs/TEST_REPORT.md`.

### Make yourself an admin (optional)

Admins can see every presentation. In the SQL Editor (replace the email):

```sql
update public.profiles set role = 'admin'
where id = (select id from auth.users where email = 'you@example.com');
```

### Quick security check (optional)

In a private browser window open `/admin`: you should be sent to sign-in. To confirm the database is closed to the
public (use your own URL and key):

```bash
curl -s "https://YOUR-PROJECT-REF.supabase.co/rest/v1/presentations" -H "apikey: sb_publishable_..."
```

You should get a "permission denied" error, not data.

## 8. Testing

### 8a. Automated tests (run on your computer)

| Command | What it checks | Needs |
|---|---|---|
| `npm test` | 164 unit, hook and component tests: slide validation, builder autosave, participant panels, polling and Realtime behaviour, join flow, result views, presenter controls, settings, phone preview, CSV building and formula protection, exports, quiz result card, leaderboard | Node only |
| `npm run typecheck` | TypeScript errors | Node only |
| `npm run build` | Production build | Node only |
| `npm run db:test` | SQL tests: migrations apply, access control, slide operations, participant functions, abuse limits, results and moderation, Realtime triggers and channel policy, event settings, client/database validator parity | A local PostgreSQL with `createdb` and `psql` on the PATH (optional) |
| `npm run e2e` | End-to-end checks of the participant and presenter flow, including quiz scoring, the leaderboard and exports, through a real PostgREST | Everything for `db:test`, plus the PostgREST binary: `POSTGREST=/path/to/postgrest npm run e2e` (optional) |

The typecheck, build and `npm test` passed on 2 December 2026. The SQL tests 01 to 04 and the first 25 end-to-end checks passed at Phase 4; SQL tests 05 and 06 pass in the in-memory demo database (`npm run demo:sql-test`) but have not run on real PostgreSQL; the PostgREST end-to-end additions have not run (see `docs/TEST_REPORT.md`). The SQL and end-to-end tests use a local PostgreSQL with a small
Supabase stand-in (`supabase/tests/00_supabase_shim.sql`); they do **not** test Supabase's own gateway, Auth service or
**Realtime delivery**. The Realtime client code is tested with a mocked channel.

### 8b. Manual test plan (your original 20 scenarios)

Run these against your Supabase project. "Ready" means the feature exists in this build.

| # | Scenario | Status in this build |
|---|---|---|
| 1 | Admin creates a presentation | Ready |
| 2 | Admin adds multiple slides | Ready |
| 3 | Admin edits and saves | Ready |
| 4 | Admin launches an event | Ready |
| 5 | Participant joins with a valid PIN | Ready |
| 6 | Invalid PIN is rejected | Ready |
| 7 | Participant submits a word | Ready |
| 8 | Word cloud updates on the display | Ready (Phase 4) |
| 9 | Participant submits a poll response | Ready |
| 10 | Poll results update live | Ready (Phase 4) |
| 11 | Duplicate votes are prevented | Ready |
| 12 | Quiz answers are scored correctly | Ready (Phase 5). Phones show the result only after Reveal |
| 13 | Leaderboard updates | Ready (Phase 5). Shown beside the answer after Reveal |
| 14 | Q&A submissions appear | Ready (phones and big screen) |
| 15 | Q&A upvotes work | Ready (phones) |
| 16 | Presenter closes an activity | Ready |
| 17 | Participants cannot submit after closure | Ready |
| 18 | Participant disconnects and reconnects | Ready: Realtime resync plus fallback refresh |
| 19 | Event ends | Ready |
| 20 | Responses can be exported | Ready (Phase 5). Export button in the control bar, on the dashboard card and on the "event ended" screen |

Extra checks added in Phase 4: results for each slide type; the Realtime dot (green or amber); quiz reveal; moderation
removing an item from screen and phones; event settings (turn names off, then join); phone preview in the builder; a
slide change while several phones are connected; the display refresh keeps its state.

Also test: mobile layout on a real phone, browser refresh on both screens, several phones at once, turning the phone's
Wi-Fi off and on (the page should say "Reconnecting" and recover), typing invalid input, and opening `/admin` while
signed out.

**Record results honestly**: for each scenario write what you did, what happened, pass or fail. Send failures to
whoever is developing, with the exact message or a screenshot.

## 9. Put the code on GitHub

1. On github.com click **New repository**, name it `echo`, private is fine. Do **not** add a README or
   .gitignore.
2. In the project folder:

```bash
git init
git add .
git commit -m "ECHO"
git branch -M main
git remote add origin https://github.com/YOUR-NAME/echo.git
git push -u origin main
```

3. Open the repository on GitHub and confirm there is **no `.env` file**, only `.env.example`.

## 10. Publish on Cloudflare Pages

1. Sign in at dash.cloudflare.com. Open **Workers & Pages**, **Create application**, choose **Pages**, then **Import an
   existing Git repository**. Connect GitHub and select `echo`.
2. Build settings: framework preset Vite (or None); build command `npm run build`; output directory `dist`; root
   directory empty.
3. Environment variables (Production): `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (your publishable key), and
   `NODE_VERSION` = `22`.
4. **Save and Deploy**. You get an address like `https://echo.pages.dev`. Variables are baked in at build time:
   after changing one, redeploy.
5. Open the address, then open `/admin` directly and refresh. It must load, not show "not found". Pages treats a site
   without a `404.html` as a single-page app, which makes this work.
6. In Supabase, Authentication, URL configuration: set **Site URL** to your Cloudflare address and add
   `http://localhost:5173` to the redirect URLs.

If "Pages" is not offered, Cloudflare is steering new projects to Workers with static assets. That also works and is
free: add a `wrangler.jsonc` with assets directory `./dist` and `not_found_handling` set to `single-page-application`.

## 11. Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| Orange "Supabase is not configured" | `.env` missing, misspelled names, or the dev server was not restarted. |
| Blank page on the published site | Environment variables added after the build. Redeploy. |
| "Invalid API key" | Wrong value, or spaces/quotes around it. |
| "Email not confirmed" on sign-in | "Confirm email" is still on. Turn it off and recreate the account, or confirm the user in Authentication, Users. |
| "permission denied for table ..." in the app | Migration 2 or 3 did not finish. Check the Table Editor and re-run the missing file. |
| "permission denied for function ..." for your own new SQL function | Intended: new functions are locked down. Grant explicitly, for example `grant execute on function public.my_fn() to authenticated;`. |
| SQL error "already exists" | A file was run twice. Skip it, or start with a fresh project. |
| "presentation has an event in progress" | Slides are locked while an event runs. End the event from the dashboard. |
| "quiz ... needs a correct answer before launching" | Select the correct answer on that quiz slide. |
| QR code opens nothing on the phone | The QR holds the address of the page the presentation screen is open on. If that is localhost the phone cannot reach it. Use the Network address (`npm run dev -- --host`) or the published site. |
| Phone: "Too many wrong attempts" | 30+ wrong PINs from the same network within 10 minutes. Wait and retry. |
| Phone stays on "Waiting for the presenter to start" | Click **Start event** in the presentation screen's control bar (move the mouse to show it). |
| Phone shows "Reconnecting" | Lost connection. It recovers by itself; answers already sent are safe. |
| A word or name is refused as "not allowed" | The basic profanity filter. The list is the `blocked_terms` table; edit it in the SQL Editor. |
| The Realtime dot is amber and results lag by a couple of seconds | Realtime is not connected, so the screen refreshes every 2 seconds. Check Realtime is enabled and that "private-only channels" is off (section 3). Some corporate networks block WebSockets. Everything still works, just slower. |
| Results never appear on the big screen | Check you are signed in as the event's owner (the screen is only for the owner), then reload. If it persists, report the exact message shown at the bottom of the screen. |
| The Moderate button is missing | It appears only on open-ended and Q&A slides. |
| The word cloud shows a plain wrapped list instead of a packed cloud | The browser could not measure text for the layout; the list is the intended fallback. Report the browser if it happens in Chrome, Edge, Safari or Firefox. |
| Cloudflare build fails with a Node version error | Add `NODE_VERSION` = `22` and redeploy. |
| Everything stopped after a quiet week | Free Supabase projects can be paused for inactivity. Open the dashboard and click Restore, before any demo. |

## 12. Free-tier limits to keep in mind

- **Realtime** (Supabase Free, checked November 2026): about 200 simultaneous connections, 100 messages per second.
  One event of up to about 100 participants should fit; several large events at once do not. A slide change sends one
  message to every phone at once, which sits right at the message limit for 100 phones. If messages are throttled,
  phones still catch up through their fallback refresh. No participant count has been load-tested yet. Do not promise
  one until it is.
- **Pausing**: inactive free projects pause. Restore before a demo.
- **Email**: the built-in sender is heavily rate-limited, so keep "Confirm email" off for demos.
- Check each provider's current pricing page before a large event; limits change.

## 13. Security reminders

- Only the Project URL and the **publishable** key belong in `.env` and Cloudflare.
- Never paste a secret key or the database password into code, chat or GitHub.
- Do not turn off Row Level Security on any table.
- Use made-up data in any public demo.

## 14. What has and has not been verified

Verified locally by the developer: SQL tests (including the Realtime triggers and channel policy against a local
stand-in) and 25 end-to-end checks through PostgREST (both at Phase 4); on 2 December 2026, 164 automated tests, type check and
production build. **Not verified by anyone yet**: the app rendered in a browser, any real phone, a live Supabase
project, **Supabase Realtime delivery**, Cloudflare deployment. If anything in sections 1 to 7 does not behave as
described, report the exact message or a screenshot.
