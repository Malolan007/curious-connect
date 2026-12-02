# RR-Connect test report

Rule for this file: a result is written only after it was measured. Anything not yet run says **Not run**.
Update the "Owner" columns as you work through the plan in `docs/SETUP.md` section 8 and `docs/DEPLOYMENT.md`.

Status words: **Pass** (run, passed) · **Fail** (run, failed) · **Not run** · **Code review only** (read, not executed).

## 1. Automated checks

Run on 2 December 2026 on a Windows development machine (Node 26.12.1) without PostgreSQL, Docker or a Supabase project. The SQL ran in an in-memory PGlite database (a WebAssembly build of Postgres); that is a good stand-in but is not real PostgreSQL 16 or Supabase.

| Check | Command | Result | Notes |
|---|---|---|---|
| TypeScript | `npm run typecheck` | **Pass** | Covers `src/`. `scripts/` is not in the project's tsconfig; `scripts/load-test.ts` was checked separately with `tsc --noEmit` and passed |
| Unit, hook and component tests | `npm test` | **Pass**: 19 files, 164 tests | 130 existed at Phase 4. Phase 5 and 6 added CSV, export service and menu, quiz result card, leaderboard and live-event hook tests |
| Production build | `npm run build` | **Pass** | `public/_headers` is copied to `dist/` |
| Dependency audit | `npm audit` | **Pass**: 0 vulnerabilities | Re-run before release; advisories change |
| SQL tests 01 to 04 | `npm run demo:sql-test` | **Pass** (in-memory PGlite) | Also passed at Phase 4 on real PostgreSQL 16. PGlite reproduces them, which supports using it as a stand-in. `npm run db:test` (real PostgreSQL) not re-run |
| SQL test 05 (scoring, reveal gating, leaderboard, exports) | `npm run demo:sql-test` | **Pass** (in-memory PGlite) | First run found a real design wrinkle (leaderboard limit counted ranks, so ties could exceed it); migration 7 now limits rows. Not yet run on real PostgreSQL or Supabase |
| SQL test 06 (vote flood limit) | `npm run demo:sql-test` | **Pass** (in-memory PGlite) | As above |
| Validator parity | `npm run db:test` | **Not run here** | |
| End-to-end through PostgREST (now includes quiz scoring, leaderboard and exports) | `POSTGREST=... npm run e2e` | **Not run** | Needs PostgreSQL and the PostgREST binary |
| Smoke test through the real Supabase client against the local demo server (28 checks: sign-in, dashboard queries, launch, join, votes, quiz scoring, reveal gating, leaderboard, export, settings, Realtime broadcast) | `npm run demo:smoke` | **Pass** | The demo API and sign-in are stand-ins written for this repo, so this tests the app and the SQL, not Supabase |
| Load test | `node scripts/load-test.ts --confirm` | **Not run** | Needs your live project. The script only checks it refuses to start without `--confirm` |

Not covered by anything automated: the pages as rendered in a browser (the owner reviewed the local demo by hand; record what they found here), real browsers, visual design, drag and drop, real phones, QR scanning, **Supabase Realtime
delivery**, Supabase's gateway and Auth, Cloudflare.

## 2. The 20 scenarios

Run on a live deployment. Record what you did and what you saw.

| # | Scenario | Built | Owner result | Notes |
|---|---|---|---|---|
| 1 | Admin creates a presentation | Yes | Not run | |
| 2 | Admin adds multiple slides | Yes | Not run | |
| 3 | Admin edits and saves | Yes | Not run | Include editing the description under the title |
| 4 | Admin launches an event | Yes | Not run | |
| 5 | Participant joins with a valid PIN | Yes | Not run | |
| 6 | Invalid PIN is rejected | Yes | Not run | |
| 7 | Participant submits a word | Yes | Not run | |
| 8 | Word cloud updates on the display | Yes | Not run | |
| 9 | Participant submits a poll response | Yes | Not run | |
| 10 | Poll results update live | Yes | Not run | |
| 11 | Duplicate votes are prevented | Yes | Not run | |
| 12 | Quiz answers are scored correctly | Yes (Phase 5) | Not run | Check: correct answer scores more when faster (speed bonus on), flat points when off, wrong answer 0, phone shows result only after Reveal |
| 13 | Leaderboard updates | Yes (Phase 5) | Not run | Check ties share a rank; nothing shows before Reveal |
| 14 | Q&A submissions appear | Yes | Not run | |
| 15 | Q&A upvotes work | Yes | Not run | Also try tapping upvote on many questions quickly: after 20 in 10 seconds the phone should say to slow down |
| 16 | Presenter closes an activity | Yes | Not run | |
| 17 | Participants cannot submit after closure | Yes | Not run | |
| 18 | Participant disconnects and reconnects | Yes | Not run | |
| 19 | Event ends | Yes | Not run | |
| 20 | Responses can be exported | Yes (Phase 5) | Not run | Export all three CSVs from the control bar, from the "Event ended" screen and from the dashboard card; open in Excel; confirm a response typed as `=1+1` shows as text starting with an apostrophe |

Extra checks: results for every slide type; Realtime dot green; moderation; event settings; phone preview; presenter signs in as a
second account and cannot open the first account's `/present/...` URL or export; a signed-out browser cannot call the export.

## 3. Risks to verify on the live project (HANDOVER section 11.1)

| ID | Risk | How to check | Status |
|---|---|---|---|
| R1 | PIN rate limiter keys on `x-forwarded-for`, may be shared or a chain on Supabase | Run `select public.client_key();` through a real request, or check join behaviour from two networks | Not run |
| R2 | Default function privileges revoke works from the SQL editor | After migrations: as anon, call an internal function, e.g. `rpc/visible_scores`, expect "permission denied" or 404 | Not run |
| R3 | `pgcrypto` in `extensions` and the `auth.users` trigger work | Migrations succeed; sign-up creates a `profiles` row | Not run |
| R4 | Publishable key maps to the anon role | First live join | Not run |
| R5 | Database load from polling at 100 phones | Load test | Not run |
| R6 | Broadcast fan-out at 100 phones against the 100 msg/s limit | Load test step "slideChange" | Not run |
| R7 | UI never seen rendered | Visual pass | Not run |
| R8 | iOS Safari specifics | Real iPhone | Not run |
| R9 | Realtime configuration and delivery | Green dot, vote updates in under a second | Not run |
| R10 | `realtime.messages` growth | Check table size after the load test | Not run |
| R11 | WebSockets blocked on a corporate network | Test on a restrictive network; display should poll every 2 s | Not run |
| R12 | Realtime must be enabled for the project | Dashboard | Not run |

New for Phases 5 and 6, also unverified: migrations 7 and 8 apply cleanly on Supabase; `submit_response` and
`get_participant_state` keep working after being replaced; the CSP in `public/_headers` does not block anything the app
needs (open the site with the browser console visible and look for "Refused to ..." messages, especially for fonts, images
from presenter-supplied URLs, the QR code and WebSocket connections).

## 4. Security review (code review only)

Done by reading the migration files on 2 December 2026. **Nothing here was run against a database.**

| Area | Finding |
|---|---|
| Function grants | Every function in migrations 1 to 8 was listed and its grant checked. Participant functions (`check_pin`, `join_event`, `get_participant_state`, `submit_response`, `vote_question`, `get_my_standing`) are granted to `anon` and `authenticated`. Presenter functions are granted to `authenticated` only. All helpers and trigger functions have no grant |
| Ownership checks | Every new presenter function (`get_leaderboard`, `export_responses`, `export_quiz_scores`, `export_questions`) starts with `owns_event(...)` and raises `event not found` otherwise |
| Quiz secrecy | `get_participant_state` reads `slide_secrets` only when the phase is `revealed`. `visible_scores` hides the current slide's scores until revealed, so rank and totals cannot leak correctness early |
| Server-side scoring | Points are computed in `submit_response` from the stored answer and server-measured time; the client sends only the chosen option. One score per participant per slide (unique constraint plus `on conflict do nothing`) |
| Exports | CSV is built in the browser from owner-only data. Cells starting `=`, `+`, `-`, `@`, tab or CR are prefixed with an apostrophe (unit tested) |
| Flooding | Submissions: 8 per 10 s per participant. Votes: 20 per 10 s per participant (migration 8). Joins: bounded by event capacity (default 200); not limited per address because a venue shares one address. PIN guessing: 30 failures per 10 min per address |
| Open item | Anonymous users can still call `get_participant_state` as often as they like with a valid token; it is a read, but it is the heaviest call. The load test will show whether this matters |
| Headers | `public/_headers` sets CSP, `X-Frame-Options: DENY`, `nosniff`, referrer and permissions policies, HSTS. Not yet tested on Cloudflare |
| Supabase security advisor | **Not run** (needs the live project) |

## 5. Accessibility

Code-level pass only. Full validation needs manual testing with assistive technologies and an expert review.

Checked by reading the code: form controls have labels; icon buttons have accessible names; dialogs use native `<dialog>`;
reduced motion is honoured for slide transitions; participant touch targets are large; focus styles exist on inputs (border
colour change); the export control is a button that discloses a group of buttons (it first used `role="menu"` without arrow-key
support, which was removed as misleading).

Not checked: colour contrast measured with a tool, screen reader behaviour, keyboard-only walkthrough of the builder,
text zoom to 200 percent, the projected display from the back of a room.

## 6. Load test

**Not run.** Run `node scripts/load-test.ts` as described at the top of that file, first with `--participants 50`, then 100.
Paste the printed summary here and the JSON file next to this report. Read it as:

- `join.failures` should be empty; `join.latencyMs.p95` is the time a new phone waits.
- `realtime.subscribed` should equal `realtime.of`. If lower, you are hitting the 200 connection limit or Realtime is off.
- `slideChange.received` against `realtime.subscribed` is how many phones heard the broadcast; `latencyMs` is RPC plus delivery.
  Phones that miss it still catch up by polling (about every 17 s with Realtime).
- `vote.failures` shows rejected votes. `rate_limited` is expected if the script is run twice quickly.

The script runs from one machine, so it does not test many networks, phones or Wi-Fi. It also cannot delete the participants
it creates: end or delete the test event afterwards.

| Participants | Joined | Subscribed | Slide-change received | p95 latency | Vote failures | Date |
|---|---|---|---|---|---|---|
| 50 | Not run | | | | | |
| 100 | Not run | | | | | |

## 7. Known limitations

See `README.md` ("Known limitations") and `HANDOVER.md` section 11.
