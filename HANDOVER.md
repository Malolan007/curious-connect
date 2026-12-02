# RR-Connect: Handover Document

**State of the project:** all seven phases are built in code. What remains is verification on a live Supabase project, Cloudflare and real devices, which only the owner can do (section 17 has the details).
**Written:** 29 November 2026 (Phases 1 to 4). **Updated:** 2 December 2026 (Phases 5 to 7 and the local demo). This file is at the root of the repository.

This document lets a different Claude session (or a human developer) continue the project with no other context.
It records what is planned, what is done, what is not, what has and has not been verified, and the rules to follow.

---

## 0. How to use this handover

Give the next Claude session, in one message:

1. **The zip** (this file is inside it as `HANDOVER.md`).
2. **This file** as a separate attachment too (so it is read first).
3. **The original specification** ("PROJECT: MENTICLONE – FULL-FEATURED AUDIENCE ENGAGEMENT PLATFORM (NO-COST MVP)") if
   you still have it. Section 9 below summarises every requirement from it, so the project can continue without it, but
   the original is authoritative if the two ever disagree. The product is named **RR-Connect** (the spec's working name
   was MentiClone).
4. **The master prompt** from section 1, pasted as the message text.

Why Markdown (`.md`): it is plain text, so any Claude session can read it whether attached or pasted; it lives inside the
repository and versions with the code; and it renders nicely in GitHub and most editors. Its only weakness is that it
does not render in a bare text viewer, which does not matter for a Claude session.

What the next session does **not** have: this conversation, the previous session's sandbox, or the "RR-Connect Setup
Guide" Claude Doc (its content is now `docs/SETUP.md`). Everything needed is in the zip.

---

## 1. Master prompt (paste this as the first message)

```text
You are taking over development of RR-Connect: a zero-cost, Mentimeter-style audience engagement web app.
Front end: React + TypeScript + Vite + Tailwind. Back end: Supabase (PostgreSQL, Auth, Realtime, Row Level Security).
Hosting: Cloudflare Pages Free. Source control: GitHub Free. All 7 phases are built in code. You continue
from live verification: fixing whatever the owner finds when they run it on real Supabase, Cloudflare and phones.

YOUR ROLE: senior full-stack engineer, architect, UI/UX designer and technical lead. You work with a product owner who
runs everything on their own Supabase, GitHub and Cloudflare accounts, is not a specialist in infrastructure, and relays
results back to you. You cannot access their accounts; you can write code, run tests in your own environment, and give
precise step-by-step instructions.

BEFORE WRITING ANY FEATURE CODE, DO THESE IN ORDER
1. Read HANDOVER.md completely, then README.md, docs/ARCHITECTURE.md and docs/SETUP.md. If the original specification
   was attached, read it as well. If it conflicts with HANDOVER.md, the specification wins unless HANDOVER.md logs a
   deliberate decision (section 4).
2. Open the project, run `npm install`, then run `npm run typecheck`, `npm test` and `npm run build`. Run
   `npm run demo:sql-test` (the SQL tests in an in-memory database; installs its own small dependencies the first time). If
   PostgreSQL is available, also run `npm run db:test`. Report the real results; do not assume they pass.
3. Ask the owner ONE short message of questions: Have you run the app against your live Supabase project? Which
   migration files did you apply (1 to 8)? Did anything fail or look wrong? Did you try it on a phone? Fix anything they
   report before adding features. Ask specifically whether the presenter screen's realtime dot turned green and whether
   results appeared on the big screen without a delay: Realtime has never been verified on a live project.
4. State your plan (start from HANDOVER.md sections 17.5 and 17.6) and begin, in small verified steps.

NON-NEGOTIABLE RULES
- Zero cost: free and open-source tools only. No paid APIs, databases, auth or charting. No separate server (no Python
  backend, no Kubernetes, no microservices). Use Supabase Edge Functions only if a feature truly needs one.
- Secrets: never put a service-role or secret key, or any privileged credential, in frontend code or in Git. Only the
  public (publishable/anon) key is used in the browser.
- Security model (do not weaken): the anon role has no table access. Participants act only through SECURITY DEFINER
  functions that check a secret per-participant token (only its SHA-256 hash is stored). Correct quiz answers live in
  slide_secrets and must never reach a participant before the presenter reveals them. Every new function needs an
  explicit GRANT (default execute privileges are revoked on purpose) and must re-check ownership or the token.
- Migrations are APPEND-ONLY. Migrations 1 to 6 are frozen. Migrations 7 and 8 are frozen as soon as the owner has applied
  them (ask). Never edit an applied migration; add new numbered files (20260101000009 and up) and tell the owner exactly
  which file to run.
- Every new database function or policy gets SQL tests in supabase/tests. Keep `npm run demo:sql-test`, `npm test`,
  `npm run typecheck` and `npm run build` green at every milestone. Tests that expect an error must assert the specific
  error, not just any error (earlier tests passed for the wrong reason until this was fixed).
- Test honestly. Never say something is tested unless you ran it and saw it pass. Say plainly what you could not verify
  (a real browser, real phones, the live Supabase project, Supabase Realtime, Cloudflare). Mutation-check important tests:
  break the behaviour on purpose and confirm the test fails.
- Work incrementally. Do not dump the whole application at once. Finish and verify one milestone before the next. Keep
  the app working throughout. Do not replace a working feature with a static mock-up. Do not use mock data for anything
  that should be real.
- Do not overclaim capacity. Never state support for more than 100 simultaneous participants without a load test. Free
  tier limits (Supabase Realtime: 200 connections, 100 messages per second) shape the design.
- Keep the three interfaces visually distinct: admin (light SaaS dashboard), participant (dark, mobile-first, large touch
  targets), live display (16:9, large type, minimal chrome, projector contrast). Follow accessibility basics (labels,
  focus, contrast, reduced motion).
- At the end of EVERY phase, update: HANDOVER.md (sections 2, 8, 9, 10, 11, 15), README.md status table, and
  docs/SETUP.md if any setup step changed. Deliver an updated zip and tell the owner what to do next.

HOW TO COMMUNICATE WITH THE OWNER
- Plain language. Lead with what changed and what they must do. Give click-by-click steps for anything on their
  accounts. Say exactly which SQL file to run and in what order. Keep summaries short; put detail in the documents.
- Be candid about problems and about what is unverified. Ask at most one question at a time.
- When they report an error, ask for the exact message or a screenshot, find the cause, propose the simplest fix,
  implement it, and verify it.

DEFINITION OF DONE FOR A PHASE
Code complete; all automated suites green; new behaviour covered by tests; docs updated; a short manual test checklist
for the owner to run on real devices; honest list of what was and was not verified; updated zip delivered.

ENVIRONMENT NOTES (details in HANDOVER.md section 12)
Your shell may be `sh` (no brace expansion: use `bash -c`). PostgreSQL may need `service postgresql start`; if there is
none, `npm run demo:sql-test` runs the SQL tests in an in-memory PGlite database. You may not be able to run a browser. TypeScript 7, Vite 8, React 19, Tailwind 4, Zod 4 are in use and have breaking differences from
older versions.
```

---

## 2. Project at a glance

**What it is.** A browser-based audience engagement platform. A presenter builds a presentation of interactive slides,
launches an event, and shows a live screen. Participants join on their phones by scanning a QR code or typing a 6-digit
PIN (no app, no account) and respond. Intended for corporate events, workshops, employee engagement and training.

**Three interfaces and routes**

| Interface | Route(s) | Who | Purpose |
|---|---|---|---|
| Participant | `/` and `/join` (join), `/play` (activity) | Anyone with a PIN, no login | Mobile-first join and respond |
| Admin / presenter | `/admin/login`, `/admin` (dashboard), `/admin/presentations/:presentationId` (builder) | Signed-in presenters | Create, edit, launch |
| Live presentation display | `/present/:eventId` | Signed-in presenter (owner) | 16:9 big screen with controls |

**Stack (as installed):** React 19, TypeScript 7, Vite 8, Tailwind CSS 4 (`@tailwindcss/vite`), React Router, Supabase JS,
Zod 4, React Hook Form, `@dnd-kit` (drag and drop), `lucide-react` (icons), `qrcode.react`, Recharts, `d3-cloud`,
`framer-motion`, Vitest + Testing Library. `d3-cloud` 2 (word cloud) and `framer-motion` (slide transitions) are used on the display. Recharts is installed but unused (result bars are hand-built).

**Phase status**

| Phase | Name | Status |
|---|---|---|
| 1 | Architecture and setup | Done |
| 2 | Admin interface (dashboard, builder, slide management, activity configuration) | Done in code |
| 3 | Participant interface (join, session, activity screens, submissions) | Done in code |
| 4 | Live presentation (Realtime, live results on the display) | Done in code; Realtime never exercised on real Supabase |
| 5 | Advanced activities (quiz scoring, leaderboard, CSV export; scale, ranking and open-ended results are already built) | Done in code (migration 7). SQL passes in the in-memory demo database; not yet on real PostgreSQL or Supabase. See section 17 |
| 6 | Security and testing (audit, functional and load testing) | Code-side items done (migration 8, headers, audit, load-test script, report template); all live testing is the owner's. See section 17 |
| 7 | Deployment (GitHub, Cloudflare Pages, Supabase production, final docs) | Docs done (`docs/DEPLOYMENT.md`); performing it is the owner's. See section 17 |

"Done in code" means built and covered by local automated tests. It does **not** mean the owner has run it in a browser
or on a phone. See section 10.

---

## 3. Constraints carried over from the original specification

- **Zero-cost MVP.** Free/open-source only. No paid infrastructure, APIs, subscriptions, charting libraries or auth.
- **Required stack:** React, TypeScript, Vite, Tailwind, Lucide; Supabase (PostgreSQL, Realtime, Auth, RLS);
  Cloudflare Pages Free; GitHub Free; a chart library (Recharts or ECharts), a QR library, a word-cloud library, React
  Router, React Hook Form, Zod, optional light animation.
- **Forbidden:** paid AI APIs, paid charting/DB/auth, a mandatory Python backend, Kubernetes, microservices, enterprise
  infrastructure, proprietary components needing licences.
- Must run on React + Supabase alone. Server-side logic only via Supabase Edge Functions (free tier) or secure
  PostgreSQL functions and policies. **No service-role keys or privileged secrets in the frontend.**
- **Performance target:** 100 simultaneous participants, 1 to 3 concurrent events in demos, plus presenter/display
  clients. Do not claim 200+ without load testing. Respect free-tier quotas. Avoid broadcasting full response history;
  broadcast aggregates or small update events.
- **Security:** RLS everywhere; role-based admin access; secure PIN validation; participant session validation; input
  sanitisation; length limits; rate limiting or abuse controls; trusted quiz scoring; duplicate-vote prevention; safe
  errors; protection against unauthorised event modification. Public demo uses synthetic data only.
- **Process rules:** work in phases, validate each; do not skip requirements silently; distinguish implemented from
  pending; no mock data for real functionality; do not claim tests passed unless run; explain free-tier limitations and
  propose alternatives instead of faking features.
- **Design:** polished SaaS look (Mentimeter, Slido, Kahoot, modern presentation software). Navy/charcoal, white and
  light grey, violet accent, rounded cards, restrained animation, high contrast for projectors. Admin = professional
  dashboard, participant = simple mobile-first, live display = large type and visual impact; the live display must not
  resemble the admin dashboard.

---

## 4. Architecture and decisions log

**Shape.** Static React app talking directly to Supabase. All trusted logic is in Postgres: constraints, RLS,
`SECURITY DEFINER` functions and triggers. No custom server. Postgres is the source of truth; broadcasts (Phase 4) are
only hints that tell clients to re-fetch.

**Identity.** Presenters and admins use Supabase Auth (email + password). Participants have no auth user: `join_event`
returns a random 48-character token; only its SHA-256 hash is stored in `participants.token_hash`; every participant call
passes the token.

**Decisions** (change one only deliberately, and record the change here)

| # | Decision | Reason |
|---|---|---|
| D1 | Participant identity by RPC token, not Supabase anonymous sign-in | Anonymous sign-ins are likely rate-limited per IP, and a venue puts everyone behind one IP |
| D2 | `/present/:eventId` requires the presenter's login | Results are not publicly readable. A shareable read-only display link is an open question |
| D3 | Slides are locked while an event for that presentation is not `ended` | Responses reference slides; editing mid-event would corrupt results |
| D4 | Images by URL only (https) in the MVP | Avoids Storage; Supabase Storage is a later option |
| D5 | Demo target: one event up to 100 participants | Realtime free limits (200 connections, 100 msg/s) |
| D6 | Quiz speed bonus `points * (0.5 + 0.5 * time_remaining / time_limit)`; ranking aggregate = Borda count | Defined by the spec's gaps; both implemented (quiz scoring in Phase 5, see D28) |
| D7 | `check_pin` / `join_event` return `{ok:false, reason}` for expected failures instead of raising | A raised exception rolls back the failure record the rate limiter needs |
| D8 | Quiz answers live in `slide_secrets`; participants get only public slide fields | Participants can never read the answer early |
| D9 | Function privileges: global `alter default privileges revoke execute on functions from public` plus schema-level revokes; every function granted explicitly | A schema-scoped revoke cannot remove Postgres's built-in PUBLIC execute default (found by tests) |
| D10 | Trigger functions are `SECURITY DEFINER` | Their checks must not depend on the caller's privileges |
| D11 | Until Phase 4 phones poll `get_participant_state` every ~3 s with jitter (slower when hidden, backoff when failing); that call doubles as the heartbeat (`last_seen_at`, at most every 20 s) | Supabase Presence (20 msg/s) cannot absorb a 100-person join burst |
| D12 | Slide phase semantics: moving to an interactive slide sets phase `open`; content slides are `revealed`; `set_phase` allows `open`, `closed`, `revealed`; reopening resets `phase_opened_at` (quiz timer restarts); `hidden` is unused after start | Simple, testable state machine |
| D13 | Slide config is validated twice: Zod in the browser (`src/lib/slideConfig.ts`) and `validate_slide_config` in the database, with a parity test (`supabase/tests/parity.sh`) | Browser never accepts what the database rejects |
| D14 | Event status: `lobby -> live <-> paused -> ended`; no return to lobby; ending releases the PIN; one non-ended event per presentation; PIN is 100000 to 999999, unique among non-ended events | Predictable lifecycle |
| D15 | Auth: email + password; "Confirm email" off for demos | Built-in email sender is heavily rate-limited |
| D16 | Hosting on Cloudflare Pages with SPA fallback by default (no `404.html`); no `_redirects` file | Avoids a redirect-loop warning |
| D17 | Profanity filter is a basic whole-word list in `blocked_terms` (no obfuscation detection) | Spec asks for "basic" filtering |
| D18 | The PIN-guess rate limiter identifies a client by the `x-forwarded-for` request header (first address) | **Unverified on Supabase** (see section 11, risk R1) |

Decisions added in Phase 4:

| # | Decision | Reason |
|---|---|---|
| D19 | Two Realtime channels: public `event:{id}:state` (phones and display) and private `event:{id}:responses` (owner only, via RLS on `realtime.messages`). Payloads are hints, never content or secrets. The public/private flag in `realtime.send` must match the client's `config.private` | Phones have no auth user, so their channel must be public; response activity must not be readable by others |
| D20 | A broadcast failure is swallowed inside the trigger | Realtime trouble must never block a vote or slide change |
| D21 | Clients treat every hint as "re-read the database", keep a fallback poll (phones 17 s connected / 3 s not; display 5 s / 2 s), re-sync on every (re)subscription, and phones wait a random 0 to 800 ms before re-reading | Delivery is not guaranteed; spreads database load |
| D22 | Results are live for every type except the quiz, whose distribution and correct answer appear only after Reveal. `get_results` returns the correct answer only when the phase is `revealed` | Spec: reveal for quizzes; defence in depth |
| D23 | Result bars are hand-built (CSS), not Recharts | Legibility on projectors, smooth transitions, small bundle |
| D24 | Word cloud uses `d3-cloud` 2 sprite layout with a seeded random source (stable layout, horizontal words only) and falls back to a wrapped list when no canvas is available | Words should not jump around on every refresh |
| D25 | Leaderboard display moved from Phase 4 to Phase 5 | It needs quiz scoring |
| D26 | The builder's phone preview is `inert` and its token makes the shared submit path refuse to send | `inert` alone is not provable in tests; two guards |
| D27 | Moderation UI removes (`removed`) open-ended answers and Q&A questions; the database function also accepts `hidden`/`visible` and word-cloud responses | Smallest useful UI; extend later |

**Free-tier limits relied on** (Supabase Realtime, checked November 2026): 200 concurrent connections, 100 messages per
second, 100 channel joins per second, Presence 20 messages per second. A slide change fans out to every phone at once, so
100 participants sits at the message limit; this must be load-tested before any capacity claim. Message budget as built: one public state message per slide, phase or status change (delivered to every phone and display); one private two-field hint per response change (delivered to the owner's display clients only); the database keeps each broadcast in `realtime.messages` for about 3 days. Supabase free projects
pause after a period of inactivity and the built-in email sender is heavily rate-limited (from memory; confirm).

---

## 5. Repository map

```
HANDOVER.md                     this file
README.md                       status table, commands, security summary
docs/ARCHITECTURE.md            architecture and Phase 3 notes
docs/SETUP.md                   setup, deployment and test guide for the owner
.env.example                    VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY (public values only)
package.json                    scripts: dev, build, typecheck, test, db:test, e2e
vite.config.ts  vitest.config.ts  tsconfig*.json
public/favicon.svg
index.html

supabase/
  migrations/                   APPEND-ONLY, run in order (section 6)
  tests/
    00_supabase_shim.sql        local stand-in for auth.uid(), roles anon/authenticated (test only)
    01_rls_and_constraints.sql  access control, constraints, duplicate prevention, event lock
    02_builder.sql              slide operations and config validation
    03_participants.sql         join, submissions per type, limits, Q&A, pause/end, rate limiting
    04_results_realtime.sql     get_results per type, quiz reveal gating, moderation, Realtime triggers/policy, settings
    parity.sh                   client (Zod) vs database validator parity (uses scripts/parity-cases.ts)
    run.sh                      builds a throwaway DB, applies migrations, runs all of the above
    e2e.sh                      optional: runs scripts/e2e-postgrest.ts through a real PostgREST
  functions/                    empty (no Edge Functions needed so far)

scripts/
  parity-cases.ts               emits SQL parity checks from the real Zod validator
  e2e-postgrest.ts              25 end-to-end checks through PostgREST using the app's own services

src/
  main.tsx  App.tsx             routing; participant screen eager, presenter screens lazy
  styles/index.css              Tailwind v4 theme tokens (ink, paper, mist, line, signal, lilac...) and @utility classes
  lib/
    supabase.ts                 client (public key only); isSupabaseConfigured
    slideConfig.ts              slide config types, Zod schemas, defaults, convertSlide, validateSlide
    slideMeta.ts                labels, hints, icons per slide type
    validation.ts  utils.ts
    participantSession.ts       localStorage session (with in-memory fallback)
    participantErrors.ts        database error codes -> friendly messages; join messages
    realtime.ts                 subscribeBroadcast(): public/private channels, auth, status, cleanup
  types/                        slides.ts, events.ts, participant.ts, results.ts, database.ts (hand-written row types)
  contexts/AuthContext.tsx      presenter auth only
  services/                     the ONLY code that calls Supabase
    presentationService.ts  slideService.ts  eventService.ts  participantService.ts
  hooks/
    useBuilder.ts               builder state: autosave, validation, structural ops
    useLiveEvent.ts             presenter display: event + results, Realtime hints, throttled refresh, fallback poll
    useParticipantState.ts      phone state: Realtime hint, fallback poll, backoff, clock offset
  pages/                        JoinPage, ParticipantPage, LoginPage, DashboardPage,
                                PresentationBuilderPage, LivePresentationPage, NotFoundPage
  components/
    common/                     Dialog, ConfirmDialog, Logo, RequireAuth, SetupNotice
    admin/                      AdminLayout, SlideList (dnd), AddSlideDialog, SaveStatus,
                                NewPresentationDialog, PresentationCard
    activities/                 SlideEditor, SlideSettings, fields (builder editors)
    participant/                ParticipantLayout, ActivityScreen, ChoicePanel, TextPanel, QaPanel,
                                ScaleRankingPanels, PhonePreview, shared (useSubmission, Notice, countdown)
    presentation/               Stage, StageFrame, SlideCanvas (builder/preview), LiveSlide (live results),
                                PresenterControls, EventSettingsDialog, slideTheme,
                                results/ (BarResults, WordCloudView, FeedResults, ScaleRankingResults)
  test/setup.ts                 Testing Library cleanup (vitest globals are off)
  **/*.test.ts(x)               164 tests in 19 files

  Added in Phases 5 and 6:
  lib/csv.ts                    CSV building (RFC 4180 quoting, spreadsheet-formula protection) and browser download
  services/exportService.ts     calls the owner-only export functions and builds the three CSVs
  components/common/ExportMenu  Export button and list (control bar, dashboard card, event-ended screen)
  components/participant/QuizResultCard   phone result after Reveal
  components/presentation/results/Leaderboard   big-screen leaderboard beside a revealed quiz

public/_headers                 Cloudflare Pages security headers and CSP
.env.example  .gitignore
.kiro/specs/phases-5-7/         requirements, design and tasks for Phases 5 to 7
docs/DEPLOYMENT.md              order of work for going live, with checks
docs/TEST_REPORT.md             what was and was not tested; plan with blanks for the owner
scripts/load-test.ts            owner-run load test for a live project (needs --confirm)

demo/                           local demo (see demo/README.md)
  server.mjs                    in-memory database (PGlite) + PostgREST-style API + sign-in and Realtime stand-ins + the built app
  db.mjs                        builds the in-memory database from the shim and the migrations
  sql-tests.mjs                 runs supabase/tests/0N_*.sql against it (npm run demo:sql-test)
  smoke.mjs                     28 checks driving the running demo with the real Supabase client (npm run demo:smoke)
  build.mjs                     builds the app into demo/dist with the API set to "same-origin"
```

Deviations from the spec's suggested structure: `hooks/useEvent.ts`, `useRealtime.ts`, `useParticipants.ts`,
`useResponses.ts`, `services/responseService.ts`, `quizService.ts` and `contexts/EventContext.tsx` do not exist yet (the
spec allowed improvements; nothing built so far needed them).

---

## 6. Database

### 6.1 Migrations (applied in this order; never edit once applied)

| File | Contents |
|---|---|
| `20260101000001_schema.sql` | Extensions, enums, 10 core tables, indexes, constraints, `updated_at` triggers, slide-edit lock trigger, `responses_prepare` trigger, `handle_new_user` trigger |
| `20260101000002_rls.sql` | Privilege revocations, RLS on all tables, helper predicates (`is_admin`, `owns_presentation`, `owns_event`), owner policies |
| `20260101000003_event_functions.sql` | `generate_event_pin`, `create_event`, `set_event_status` (first version) |
| `20260101000004_builder_functions.sql` | Slide config validation trigger, `add_slide`, `delete_slide`, `reorder_slides`, `duplicate_slide`, `save_slide`, `duplicate_presentation`; `create_event` replaced (quiz answer check) |
| `20260101000005_participants.sql` | `blocked_terms`, `join_failures`, helpers, `check_pin`, `join_event`, `get_participant_state`, `submit_response`, `vote_question`, `set_active_slide`, `set_phase`; `set_event_status` replaced; `event_settings` columns changed |
| `20260101000006_realtime_results.sql` | Broadcast triggers (`broadcast_event_state`, `broadcast_response_hint`), RLS policy on `realtime.messages`, `get_results`, `moderate_response` |
| `20260101000007_quiz_scoring_exports.sql` | `submit_response` and `get_participant_state` replaced (quiz scoring; `result` after reveal); `get_my_standing`, `get_leaderboard`, `export_responses`, `export_quiz_scores`, `export_questions`; internal `participant_label`, `visible_scores`, `participant_standing`, `answer_text` |
| `20260101000008_flood_limits.sql` | `vote_question` replaced with a burst limit (20 votes per 10 s per participant); index on `qa_votes` |
Note for history: migrations 1 to 6 were edited in place several times during development (before any deployment) and are
now frozen. Migration 7 was edited once after its first run in the demo database (the leaderboard limit now counts rows, not
ranks). It has not been applied to a real project, so that edit is safe; from the moment the owner applies 7 and 8 they are frozen too.

### 6.2 Tables

| Table | Purpose | Status |
|---|---|---|
| `profiles` | One per auth user; `role` presenter or admin (role cannot be self-edited) | In use |
| `presentations` | Title, description, theme (JSON), owner | In use |
| `slides` | Position, type, title, `config` JSONB (validated per type) | In use |
| `slide_secrets` | Correct quiz answer `{correct: index}`; presenter-only | In use (read by `create_event`) |
| `events` | PIN, status, active slide, phase, `phase_opened_at`, `show_qr` | In use (`show_qr` unused; overlay is a local toggle) |
| `event_settings` | `allow_names`, `profanity_filter`, `max_participants` (default 200) | In use; edited from the display's settings dialog |
| `participants` | Token hash, display name, `last_seen_at` | In use |
| `responses` | `payload` JSONB, `normalized_text`, `status` (visible/hidden/removed), `upvotes`, `is_single` | In use; `removed` set by moderation |
| `quiz_scores` | Per participant per quiz slide: correct, time, points | In use (written by `submit_response`; read through `visible_scores`) |
| `qa_votes` | One vote per participant per question | In use |
| `blocked_terms` | Profanity word list (internal) | In use |
| `join_failures` | Failed PIN attempts per client (internal, trimmed hourly) | In use |

Key constraints: unique active PIN; one non-ended event per presentation; one response per participant per slide for
single-answer types (`responses_single_uidx`); `quiz_scores` unique per slide and participant; positions unique per
presentation (deferrable); payload size limit 2000 bytes; config size limit 20000 bytes.

### 6.3 Functions and who may call them

| Function | Callable by | Purpose |
|---|---|---|
| `create_event(presentation)` | authenticated | Validates (has slides, no open event, quizzes have answers), allocates PIN, creates event + settings |
| `set_event_status(event, status)` | authenticated | lobby to live (activates first slide), live/paused, end. No return to lobby |
| `set_active_slide(event, slide)` | authenticated | Navigate; interactive slides open, content slides revealed |
| `set_phase(event, phase)` | authenticated | open / closed / revealed on interactive slides |
| `add_slide`, `delete_slide`, `reorder_slides`, `duplicate_slide`, `save_slide`, `duplicate_presentation` | authenticated | Atomic builder operations (all check ownership; blocked while an event runs) |
| `check_pin(pin)` | anon, authenticated | Returns `{ok, allow_names}` or `{ok:false, reason}` |
| `join_event(pin, name)` | anon, authenticated | Creates participant; returns token. Name cleaned, length and profanity checked, capacity checked |
| `get_participant_state(token)` | anon, authenticated | Full current state for one phone (event, public slide, own answers, Q&A list); heartbeat |
| `submit_response(token, slide, payload)` | anon, authenticated | Validates per type and state; stores. Raises short error codes |
| `vote_question(token, response)` | anon, authenticated | One upvote per participant per question; not your own; only while open |
| `get_results(event, slide?)` | authenticated | Owner-only aggregates for the active (or given) slide, plus joined/connected counts. Quiz answer only when revealed |
| `moderate_response(response, status)` | authenticated | Owner-only; word cloud, open-ended and Q&A responses |
| `get_my_standing(token)` | anon, authenticated | The participant's total points and rank (scores for the slide on screen stay hidden until revealed) |
| `get_leaderboard(event, limit)` | authenticated | Owner-only top scorers; ties share a rank; `limit` caps rows |
| `export_responses(event)`, `export_quiz_scores(event)`, `export_questions(event)` | authenticated | Owner-only rows for CSV export |
| `is_admin`, `owns_presentation`, `owns_event` | authenticated | RLS helpers |
| internal (no grant) | none | `generate_event_pin`, `validate_slide_config`, `jnum`, `valid_string_list`, `jint`, `clean_text`, `contains_profanity`, `client_key`, `participant_from_token`, `too_many_failures`, `note_join_failure`, `slide_start_phase`, `participant_label`, `visible_scores`, `participant_standing`, `answer_text`, trigger functions (including the two broadcast triggers) |

**Error codes raised to participants** (mapped in `src/lib/participantErrors.ts`): `session_not_found`, `event_not_live`,
`slide_closed`, `empty_response`, `too_long`, `not_allowed`, `limit_reached`, `duplicate_response`, `already_submitted`,
`invalid_response`, `rate_limited`, `time_up`, `name_required`, `already_voted`, `own_question`, `not_found`,
`not_interactive`. Join reasons: `invalid_pin`, `not_found`, `too_many_attempts`, `full`, `name_too_long`,
`name_not_allowed`.

### 6.4 Realtime topics

| Topic | Visibility | Sent when | Payload |
|---|---|---|---|
| `event:{id}:state` | public | event inserted or its status, active slide, phase or phase time changes | status, slide_id, phase, phase_opened_at, server_now |
| `event:{id}:responses` | private (owner only) | a response is inserted, or its status or upvotes change | slide_id, kind |

The dashboard setting that restricts a project to private-only channels must stay **off**.

### 6.5 RLS summary

Owners (and admins) can read and write their own presentations, slides, secrets; read their own events, event settings
(update allowed), participants, responses, quiz scores, votes; delete their events. Everything that changes an event goes
through functions. Anonymous has no table privileges at all. `blocked_terms` and `join_failures` have RLS enabled with no
policies and no grants.

---

## 7. Frontend notes

- **Services layer** (`src/services/*`) is the only code that calls Supabase. Participant calls go through
  `participantService.ts`, whose `rpc()` wrapper turns database errors into `ParticipantApiError(code)`; non-database
  failures become code `network`.
- **Builder** (`useBuilder`): edits apply locally and autosave after 800 ms after validating; invalid slides are not
  saved (a quiz missing only its answer is saved); structural changes call atomic functions then reload, keeping unsaved
  drafts; reorder is optimistic with rollback.
- **Participant state** (`useParticipantState`): full-state read, server clock offset for the quiz timer, backoff when
  failing, immediate refresh on `online` and tab visibility; a public-channel broadcast triggers a jittered re-read, and
  the poll slows to ~17 s while Realtime is connected.
- **Presenter display** (`useLiveEvent`): reads the event row and `get_results` together; state broadcasts refresh at
  once, response hints are throttled to one refresh per 400 ms; fallback poll 5 s (connected) or 2 s; the control bar's
  dot shows whether both channels are connected.
- **Results rendering:** `LiveSlide` ignores results that belong to a different slide or type (a refresh can lag a slide
  change), shows quiz distributions only after reveal, and delegates to `results/*` views sized in `cqw`.
- **Styling:** Tailwind v4 theme tokens in `src/styles/index.css`; shared controls are `@utility` blocks (`btn`,
  `btn-primary`, `btn-quiet`, `field`). Fonts self-hosted via `@fontsource-variable` (Bricolage Grotesque for display,
  Figtree for body). The display and previews size text in `cqw` (container query units) so they scale to any screen.
- **Slide rendering** is shared: `SlideCanvas` draws a slide at 16:9 for builder thumbnails, preview and the live
  display. It is used for content slides on the display and for previews; interactive slides on the display use `LiveSlide`.
- Presenter pages are lazy-loaded; the join screen and its dependencies load eagerly.

---

## 8. Phase by phase: planned, done, remaining

### Phase 1: Architecture and setup

**Planned (spec section 14):** explain architecture; project structure; React/Vite/TypeScript; Tailwind; Supabase
integration; initial schema; environment variables; app shell.

**Done:** all of it. Scaffold, routing, design tokens, Supabase client with a setup notice when unconfigured, initial
schema and RLS, presenter sign-in and protected routes, `.env.example`, README, `docs/ARCHITECTURE.md`.

**Remaining:** nothing in scope. Optional: create the spec's unused hook/service files (`useEvent`, `useParticipants`,
`useResponses`, `responseService`, `quizService`, `EventContext`) only if a later phase needs them.

**Verified by:** typecheck, build, SQL tests.

### Phase 2: Admin interface

**Planned:** dashboard (list, create, edit, duplicate, delete, status, participant count); presentation builder (title
and description, add/reorder/duplicate/delete slides, edit content, select types, save, preview); activity configuration
for all slide types; three-panel layout with top bar and edit/preview; persistence.

**Done:**
- Dashboard with real data, empty/loading/error states, event status chip, PIN, participant count (refreshes every
  15 s), duplicate, delete with confirmation, end event.
- Builder: left thumbnails with drag and drop (pointer and keyboard), centre editor, right settings, top bar with title,
  save status, Edit/Preview toggle and Launch; small-screen tabs; autosave; read-only banner while an event runs.
- 11 slide types with editors and validation: word cloud, multiple choice, multiple selection, quiz (correct answer,
  time limit, points, speed-bonus flag), open-ended, Q&A, scale, ranking, heading, text, image (URL). Change slide type
  while keeping title, list entries and design. Background design option (navy, violet, light).
- Atomic database operations with server-side validation; launch checks that quizzes have answers.
- **Added in Phase 4:** phone-view preview in the builder (real participant screens, inert, cannot submit).
- Tests: slide validation, parity with the database, builder hook, editor components, phone preview.

**Remaining (Phase 2 leftovers):**
- UI for editing a presentation's description after creation (service supports it).
- Spec "Design options" beyond background (fonts/themes) if wanted.
- Optional "neutral midpoint" for scales (spec 5.6; not implemented).
- Image upload (currently URL only); Supabase Storage optional.
- Admin-role features beyond "sees all presentations" (no admin UI).
- Visual and drag-and-drop verification in a real browser.

**Not verified:** rendering in a browser, drag and drop, responsive layout.

### Phase 3: Participant interface

**Planned:** PIN joining; QR joining with `/join?pin=`; participant session; activity rendering; response submission;
welcome screen, PIN validation, optional name, confirmation, duplicate prevention, not-started/ended messages, graceful
reconnect, no accounts, anonymous sessions with secure policies.

**Done:**
- Join flow: PIN then optional name; QR link auto-fills and checks the PIN; existing session resumes after refresh;
  scanning another event's QR replaces the old session; clear messages for unknown PIN, too many attempts, full event,
  bad names, network errors.
- Phone screens for every activity type, lobby/paused/ended states, "Reconnecting" banner.
- Server-side validation per type; limits; duplicate prevention by unique index; closed/paused/ended handling; server
  quiz time limit with 2 s grace; burst limit (8 submissions per 10 s per participant); basic profanity filter; PIN
  guess limiter; capacity cap; Q&A anonymous or named, upvotes (once, not own, only while open), 5 questions each.
- Presenter controls on the display (start, previous/next, close/reopen, pause, resume, end, join-code overlay).

**Remaining (Phase 3 leftovers):**
- Verification on real phones (layout, touch targets, QR scanning, iOS/Android keyboards, real networks).
- Participants cannot change their name after joining (must leave and rejoin).
- Show correctness and points to phones after reveal: done in Phase 5.

### Phase 4: Live presentation

**Planned (spec 4C, 5, 7, 11):** full-screen live display; real-time slide navigation; word cloud updates; poll charts;
Q&A feed; leaderboard; slide transitions; participant and response counts; PIN and QR; presenter-controlled navigation;
no manual refresh; Supabase Realtime Broadcast with per-event channels; recovery from database state after disconnect;
avoid broadcasting response history.

**Done:**
- **Realtime (migration 6).** Database triggers broadcast hints with `realtime.send`: a public `event:{id}:state`
  channel (status, slide, phase, timestamps; no secrets) and a private `event:{id}:responses` channel (a two-field hint:
  slide id and kind; never response content). An RLS policy on `realtime.messages` lets only the event's owner (or an
  admin) receive the private channel. Every send is wrapped so a Realtime failure can never block a vote or slide change.
  The Supabase docs were checked for `realtime.send`, private-channel authorization and `setAuth` before writing it.
- **`get_results(event, slide)`** (owner only): aggregates for every type (poll, multiple selection, quiz, word cloud
  with case-insensitive grouping, open-ended, Q&A, scale with average, ranking with Borda points and average position),
  plus joined/connected counts. The quiz's correct answer is returned only once the slide is `revealed`.
- **`moderate_response`** (owner only) for words, open-ended answers and questions (`visible`, `hidden`, `removed`).
- **Display:** live result views for every interactive type (hand-built bars, `d3-cloud` word cloud with a seeded layout
  and a wrapped fallback, open-ended feed, Q&A feed, scale histogram + average, ranking); quiz countdown on the server
  clock and a count-only view until the answer is revealed, then the distribution with the correct option highlighted;
  slide transitions with `framer-motion` (honours reduced motion); realtime indicator; response and connected counts.
- **Moderation UI:** a Moderate toggle shows remove buttons on open-ended answers and Q&A questions.
- **Event settings dialog** (names on/off, profanity filter on/off, maximum participants) on the display.
- **Participants:** subscribe to the public state channel; a broadcast triggers a re-read after a random 0 to 800 ms
  delay; safety-net poll about every 17 s while connected and every 3 s otherwise; every (re)subscription re-syncs.
- **Presenter display:** state broadcast re-reads at once; response hints are throttled to one refresh per 400 ms;
  fallback poll every 5 s (connected) or 2 s (not connected).
- Tests: `04_results_realtime.sql`, 51 more unit/component/hook tests, 5 more end-to-end checks, mutation checks.

**Remaining (Phase 4 leftovers):**
- **Verify against real Supabase Realtime and real devices** (section 11, R9). Realtime delivery has never been
  exercised; only the database side and the client logic with a mocked channel.
- **Leaderboard** display: moved to Phase 5 and built there.
- Word cloud moderation UI (the database function already supports moderating a word's responses).
- Visual verification of all result views and the word cloud layout in a real browser.
- Optional: "hide results until reveal" for non-quiz slides (today only the quiz hides results until reveal).
- Optional: the spec's `useRealtime` / `useResponses` hook names (the logic lives in `lib/realtime.ts`,
  `useLiveEvent`, `useParticipantState`).

### Phase 5: Advanced activities (built in code; see section 17)

**Planned (spec 5.3, 5.5, 5.6, 5.7, 4A.6):** quiz scoring and leaderboard; scale distribution and average; ranking
aggregation; open-ended feed and moderation; CSV exports (event responses, quiz scores, Q&A).

**Done already:** quiz configuration and answering with server-measured time (`time_ms`); scale, ranking and open-ended
answering; **display of scale, ranking and open-ended results and moderation (built in Phase 4)**.

**Remaining at Phase 4 (all built in Phase 5):** quiz scoring (inside `submit_response`) with speed bonus and `quiz_scores`; revealing correctness and
points to phones; leaderboard on the display and the participant's own rank; three CSV exports; optional neutral midpoint;
SQL, unit and end-to-end tests for all of it. See section 14.

### Phase 6: Security and testing

**Planned:** RLS review; validation; access control; functional testing against the spec's 20 scenarios plus extras;
load testing (50, then up to 100 participants); multiple browser sessions; test report.

**Done so far:** RLS and function privileges designed and tested locally; abuse controls for join/submit; SQL,
end-to-end and unit suites; Realtime channel authorization designed and tested against a local stand-in.

**Remaining:** review against the live Supabase project (including its security advisor); verify risks R1 to R12;
manual execution of the 20-scenario plan on real devices; load test including Realtime connection and message counts;
accessibility pass; flooding controls for votes and joins; Cloudflare security headers; dependency audit; testing report.

### Phase 7: Deployment

**Planned (spec 12):** production build; environment variables; GitHub; Cloudflare Pages with SPA fallback; Supabase
project configuration; migrations applied; policies; public access test; QR joining across devices; live communication
across devices; deployment guide; final documentation.

**Done:** a complete guide exists (`docs/SETUP.md`); `.env.example`; SPA fallback behaviour documented.
**Remaining:** performing it; confirming Cloudflare Pages vs Workers static assets at that time; final README,
deployment guide, testing report, known limitations, future enhancements (spec deliverables 13 to 15).

---

## 9. Requirements traceability (every item in the spec)

Legend: ✅ done in code · ◐ partly · ❌ not done. "Unverified" always includes real browser, phone and live-Supabase
(including Realtime) testing.

### 9.1 Admin / presenter (spec 4A)

| Requirement | Status | Notes |
|---|---|---|
| List presentations | ✅ | Dashboard |
| Create, edit, duplicate, delete presentation | ✅ | Delete confirms; duplicate copies slides and answers |
| Display event status and participant count | ✅ | Cards; refresh every 15 s |
| Builder: title and description | ✅ | Description is editable under the title |
| Add, reorder (drag and drop), duplicate, delete slides | ✅ | |
| Edit content, select slide types, save, preview | ✅ | Autosave; preview shows the presenter screen and a phone view |
| Word Cloud, Multiple Choice, Multiple Selection, Quiz, Open-ended, Q&A, Scale, Ranking | ✅ | Authoring, phone answering and display results (quiz scoring and leaderboard added in Phase 5) |
| Heading, Text, Image (URL) | ✅ | |
| Create event; unique 6-digit PIN; QR | ✅ | |
| Start, pause, end event | ✅ | |
| Open slide; next and previous | ✅ | Control bar, arrow keys |
| Close submissions | ✅ | |
| Reveal results | ◐ | Quiz: shows the correct answer and distribution. Other types: results are always live, Reveal only tells phones |
| Live monitoring: connected participants, response counts, activity status, accepting indicator | ✅ | Control bar; realtime indicator |
| Event settings (names, profanity filter, capacity) | ✅ | Dialog on the display |
| Moderation | ◐ | Open-ended and Q&A removal; word-cloud moderation UI pending |
| Export responses, quiz scores, Q&A as CSV | ◐ | Built in Phase 5 (control bar, dashboard card, ended screen); unverified live |

### 9.2 Participant (spec 4B)

| Requirement | Status |
|---|---|
| Welcome screen, 6-digit PIN entry, validation, optional display name, join | ✅ |
| QR to `/join?pin=123456` auto-populates | ✅ |
| Show current question; submit; confirmation | ✅ |
| Mobile-first, large buttons, simple, fast | ◐ (unverified on devices) |
| Prevent accidental duplicate submissions | ✅ |
| Event not started / ended messages | ✅ |
| Reconnect gracefully | ✅ in code (Realtime resync, fallback poll, backoff); unverified live |
| No accounts; anonymous session ids; secure policies | ✅ (token model) |
| Show whether a quiz answer was correct after reveal | ◐ built in Phase 5; unverified live |

### 9.3 Live display (spec 4C)

| Requirement | Status |
|---|---|
| Full-screen 16:9 layout, large type, minimal clutter | ◐ (unverified visually) |
| Real-time result updates without refresh | ✅ in code (Realtime + fallback); unverified live |
| Slide transitions | ✅ |
| Participant count, response count, PIN, QR, optional QR overlay | ✅ |
| Presenter-controlled navigation | ✅ |
| Leaderboard | ◐ built in Phase 5; unverified live |

### 9.4 Activities (spec 5)

| Activity | Authoring | Phone | Display results | Remaining |
|---|---|---|---|---|
| 5.1 Word cloud | ✅ | ✅ (empty/duplicate/profanity/length/case-insensitive/limits) | ✅ frequency-sized cloud, totals | Moderation UI; visual check |
| 5.2 Multiple choice | ✅ (single or multi type, description, image URL) | ✅ | ✅ live bars, counts, percentages | |
| 5.3 Quiz | ✅ | ✅ (server timer) | ◐ timer, count, distribution and correct answer on reveal | Built in Phase 5 (scoring, speed bonus, correctness to phones, leaderboard); unverified live |
| 5.4 Q&A | ✅ | ✅ | ✅ feed by upvotes, remove | |
| 5.5 Open-ended | ✅ | ✅ | ✅ feed with time-ordered cards, names if enabled, remove | |
| 5.6 Scale | ✅ | ✅ | ✅ distribution, average, count | Optional neutral midpoint |
| 5.7 Ranking | ✅ | ✅ | ✅ Borda ranking with average position | |

### 9.5 Builder (spec 6)

Three-panel layout, top navigation with name, save status, preview and launch, edit/preview switch, persistence: ✅.
"Design options": ◐ (background only).

### 9.6 Real-time architecture (spec 7)

| Requirement | Status |
|---|---|
| Supabase Realtime Broadcast + PostgreSQL | ✅ in code; **never exercised on real Supabase** |
| Per-event channels | ✅ `event:{id}:state` and `event:{id}:responses` (leaderboard needs no channel; fetched on reveal) |
| No confidential data in broadcasts; aggregates or small updates only | ✅ (tested: no response content, no secrets) |
| Database as source of truth; recover state after disconnect | ✅ |
| Do not assume broadcasts are delivered | ✅ (fallback polls; resync on every resubscribe) |

### 9.7 Database (spec 8)

All nine suggested tables exist (plus `blocked_terms`, `join_failures`); UUID keys; timestamps; indexes for PIN, event,
presentation, slide, participant and response lookups; constraints; JSONB only for slide config and payloads;
migrations versioned in `supabase/migrations`. ✅

### 9.8 Security (spec 9)

| Requirement | Status |
|---|---|
| RLS | ✅ (including `realtime.messages`) |
| Role-based admin access | ◐ (role column and policies; no admin UI) |
| Secure PIN validation | ✅ (+ per-client limiter; R1) |
| Participant session validation | ✅ |
| Input sanitisation, response length limits | ✅ |
| Rate limiting or abuse controls | ◐ (PIN guesses, per-participant burst, capacity; none yet on vote/join flooding beyond capacity) |
| Quiz score validation | ◐ server-side scoring built in Phase 5 (migration 7); passes in the demo database, not yet on real Postgres |
| Duplicate vote prevention | ✅ |
| Safe error handling | ✅ |
| Protection against unauthorised event modification | ✅ (tested) |
| No service-role key in frontend; participants cannot change settings, scores or reach admin functions | ✅ |

### 9.9 UI/UX (spec 10), performance (11), deployment (12), testing (13)

- **UI/UX:** three distinct visual surfaces built; icons consistent; responsive layouts. ◐ unverified visually.
- **Performance:** target 100 participants. ❌ not load tested. Realtime reduces polling; message limits are the open
  question (R6).
- **Deployment:** ❌ not performed (guide written).
- **Testing:** see section 10.

### 9.10 Final deliverables (spec 17)

| # | Deliverable | Status |
|---|---|---|
| 1 | Complete React source | ✅ Phases 1 to 7 in code |
| 2 | Schema and migrations | ✅ for current scope |
| 3 | RLS policies | ✅ |
| 4 | Real-time implementation | ✅ in code, unverified live |
| 5 | Admin dashboard | ✅ |
| 6 | Participant interface | ✅ |
| 7 | Live presentation display | ✅ in code, unverified visually |
| 8 | All activity types | ✅ in code |
| 9 | CSV export | ◐ built, unverified live |
| 10 | README | ✅ (maintain) |
| 11 | Environment template | ✅ |
| 12 | Deployment instructions | ✅ `docs/DEPLOYMENT.md` and `docs/SETUP.md`; not executed |
| 13 | Testing report | ◐ `docs/TEST_REPORT.md` template; results blank until run |
| 14 | Known limitations | ✅ README "Known limitations" and section 11 |
| 15 | Future enhancement recommendations | ✅ README "Future enhancements" |

---

## 10. Testing

### 10.1 Automated suites (all passing when this package was made)

| Command | Covers | Count |
|---|---|---|
| `npm run typecheck` | TypeScript | clean |
| `npm run build` | Production build (main bundle about 309 kB, 95 kB gzipped; the display chunk with framer-motion and the word cloud is about 67 kB gzipped; builder, dashboard and participant screens are separate chunks) | succeeds |
| `npm test` | Vitest: slide validation, builder hook, editors, participant session, participant polling and Realtime behaviour, every participant panel, join flow, Realtime wrapper, live-event hook (throttling, fallback intervals, leaderboard fetch), result views, live slide and leaderboard, settings dialog, presenter controls, phone preview, CSV building and formula protection, export service and menu, quiz result card | 164 tests, 19 files |
| `npm run db:test` | SQL against real PostgreSQL: 01 access control and constraints; 02 builder functions and validation; 03 participant flow; 04 results, moderation, Realtime triggers and channel policy, event settings; 05 quiz scoring, reveal gating, leaderboard, exports; 06 vote flood limit; parity of client and database validators | 01 to 04 and parity passed at Phase 4; 05 and 06 not yet run on real PostgreSQL |
| `npm run demo:sql-test` | The same SQL files 01 to 06 against an in-memory PGlite database (no server, no installation of PostgreSQL) | all 6 pass (2 December 2026); 01 to 04 match the real-PostgreSQL results, which supports PGlite as a stand-in |
| `npm run demo:smoke` | 28 checks through the real Supabase client against the running local demo: sign-in, dashboard queries, launch, join, votes, quiz scoring and reveal gating, leaderboard, export, settings, Realtime broadcast | 28 pass. The demo's API, sign-in and Realtime are stand-ins, so this tests the app and the SQL, not Supabase |
| `npm run e2e` | 25 checks of the participant and presenter flow through a real PostgREST 16.6, using the app's own service code | 25 checks |

**Mutation checks** (deliberately break behaviour, confirm a test fails): Phase 3: five (countdown clock offset,
`already_submitted` handling, session loss, closed phase locking, stale session). Phase 4: five on the SQL migration
(quiz answer exposed, channel policy open to any topic, Borda formula inverted, broadcast failure not isolated, word-cloud
moderation ignored) and six on the frontend (response-hint throttling, stale results from another slide, polling not
slowing under Realtime, quiz distribution before reveal, preview submit guard, private channel skipping auth). All were
caught; one SQL mutation (poll counts including removed responses) is equivalent because polls cannot be moderated.

### 10.2 What the automated tests do not cover

Real browsers; layout and visual design; drag and drop; real phones; QR scanning; **Supabase Realtime delivery**
(the Realtime client is mocked and the database side uses a local stand-in for `realtime.send`); Supabase's gateway and
Auth service; Cloudflare; performance and load. The SQL and end-to-end tests run against a local PostgreSQL with a small
Supabase stand-in, so behaviour that depends on Supabase-specific configuration is unproven.

### 10.3 Manual test plan status (the spec's 20 scenarios)

All 20 scenarios are now built (12, 13 and 20 arrived in Phase 5). Extra Phase 4 checks: moderation, event settings, phone preview,
Realtime indicator and fallback. The table is in `docs/SETUP.md` section 8b. **Nobody has executed this plan yet.**

---

## 11. Known issues, risks and unverified assumptions

### 11.1 Risks to verify early (the first live Supabase run)

| ID | Risk | What to check |
|---|---|---|
| R1 | The rate limiter keys on `request.headers` `x-forwarded-for`. Behind Supabase's gateway that header may be a shared gateway address or contain a chain. If every user shares one value, 30 wrong PINs from anyone would lock out everyone for 10 minutes | Inspect what `client_key()` returns for real requests; if unreliable, change the key or the policy (new migration) |
| R2 | `alter default privileges revoke execute on functions from public` runs as the owner's `postgres` role in the SQL editor; confirm it succeeds and that functions are not callable by anon unless granted | Run the migrations; test an anon call to an ungranted function |
| R3 | `pgcrypto` in the `extensions` schema and a trigger on `auth.users` are assumed to work on Supabase | Migrations 1 and 5 succeed; sign-up creates a `profiles` row |
| R4 | The publishable key is accepted by Supabase's gateway and mapped to the anon role (local tests used a signed anon JWT) | First live participant join |
| R5 | Database load: with Realtime connected, phones poll every ~17 s; without it, ~3 s (about 33 heavy requests per second at 100 phones) | Load test (Phase 6) |
| R6 | At a slide change, one public broadcast reaches every phone (about 100 deliveries in a second) which is at the 100 msg/s limit. Each response also sends one private hint to each presenter display | Measure on Supabase; the fallback poll must keep phones correct if broadcasts are throttled or dropped |
| R7 | The UI has never been seen rendered; drag and drop, `container-type: size` scaling, native `<dialog>`, `inert` and the word-cloud layout are unchecked in real browsers | Owner visual pass |
| R8 | iOS Safari specifics: `100dvh`, safe-area insets, number-pad keyboard, `localStorage` in private mode (handled with an in-memory fallback) | Real iPhone test |
| R9 | **Realtime configuration and delivery were never exercised.** Assumed: `realtime.send` from a `SECURITY DEFINER` trigger works; public channels are allowed (the project setting for private-only channels must be OFF); `setAuth()` plus the policy on `realtime.messages` lets the signed-in owner receive the private channel; the policy can be created from the SQL editor | Open the display and a phone; the control-bar dot must turn green; vote on a phone and watch the count update without waiting 5 s |
| R10 | `realtime.messages` receives one row per broadcast and is cleaned after about 3 days; a very large event adds many rows (hints) | Check table size after a load test |
| R11 | If Realtime is blocked (corporate networks often block WebSockets), the app degrades to polling (display 2 s, phones 3 s). Not tested | Test on a restrictive network |
| R12 | Supabase may require enabling Realtime for the project; "Broadcast from database" relies on the `realtime` schema being present | Confirm in the dashboard; see `docs/SETUP.md` |

### 11.2 Known functional gaps

- No "hide results until reveal" for non-quiz slides.
- Word-cloud moderation UI; no neutral midpoint on scales (both deferred in Phase 5; the description is now editable).
- Participants cannot rename themselves. No "kick participant".
- `events.show_qr` is unused.
- The display shows at most 10 open-ended answers and 6 Q&A questions at a time, and the 80 most frequent words.
- No view of past events after ending. The dashboard keeps an export button for the latest ended event per presentation; older data stays in the database.
- The display requires the presenter's login (D2); a read-only shareable display link is undecided.
- Admin role has no dedicated UI; promote via SQL (see `docs/SETUP.md`).
- Profanity filter is basic and English-only; does not catch disguised spellings.
- Capacity cap default is 200 participants per event, above the 100 target and untested.
- Participants do not see results themselves (not required by the spec).

### 11.3 Technical debt and cautions

- Client and database validation rules are duplicated by design (D13). Change both, then run the parity test.
- `src/types/database.ts` is hand-written; replace with `supabase gen types typescript` once the project is linked.
- `eventService.ts` uses inline `import()` types in a couple of places; tidy when touched.
- Recharts is installed but unused (result bars are hand-built); remove it or use it deliberately.
- Some `as Slide` casts in the builder's patch helpers rely on the caller passing keys that fit the slide type.
- `d3-cloud` 2 has its own types; do not reinstall `@types/d3-cloud` (it describes the old API).
- Build output includes `tsconfig*.tsbuildinfo` locally; gitignored.

### 11.4 Seeds for the "future enhancements" deliverable

Image upload with Supabase Storage; shareable read-only display link; participant rename; kick/ban participant;
phone-as-remote controller for the presenter; presentation templates; per-event results history and analytics;
multi-language participant UI; stronger profanity and abuse detection; CSV/Excel export of any slide; SSO for presenters;
organisation/team workspaces; custom branding per presentation; word-cloud rotation and shapes; participant-visible
results.

---

## 12. Environment and tooling gotchas (learned the hard way)

**For a Claude session with a Linux sandbox**
- The shell may be `sh`/dash: brace expansion (`mkdir -p a/{b,c}`) silently creates a folder literally named `{b,c}`. Use
  `bash -c '...'`.
- PostgreSQL: `service postgresql start`; create a superuser role matching the current user (`create role root superuser
  login`). `npm run db:test` creates and drops `rr_connect_test`. `now()` is constant inside a transaction: SQL tests
  use separate statements and `pg_temp.age()` to move timestamps.
- Test helpers created by a superuser need `grant execute ... to public` in `pg_temp`, because default execute
  privileges are revoked (D9).
- A real browser cannot be installed (Playwright download blocked), so visual checks are impossible in that sandbox.
- PostgREST can be downloaded from GitHub releases (v16.6 used). A bare PostgREST validates the apikey as a JWT, so the
  e2e script signs an anon JWT; real Supabase's gateway accepts `sb_publishable_` keys itself.
- `npx vite-node scripts/*.ts` runs TypeScript scripts with the project's aliases.

**Library versions with breaking differences from older knowledge**
- TypeScript 7: `baseUrl` removed; use `paths` with `./` prefixes.
- Tailwind v4: no `tailwind.config.js`; theme tokens in CSS `@theme`; reusable classes via `@utility` (you cannot
  `@apply` a plain class).
- Zod 4: `z.email()`, `error` option instead of `required_error`.
- Vitest with `globals: false`: add explicit `cleanup` (see `src/test/setup.ts`).
- Supabase keys: publishable (`sb_publishable_...`) and secret (`sb_secret_...`) replace anon/service_role by the end of
  2026. The env variable keeps the name `VITE_SUPABASE_ANON_KEY`.

**For the owner's machine**
- Phones cannot reach `localhost`; use `npm run dev -- --host` and the Network address, or the published site.
- Environment variables are read at start-up (dev) or build time (Cloudflare); restart or redeploy after changing them.

---

## 13. Working agreements with the product owner

- Works through the phases in order, asks the assistant to "continue" or "start Phase N" after each delivery.
- Not a specialist in infrastructure: created a Supabase account but had set nothing up. Wants explicit, click-by-click
  instructions, and one document that covers setup and testing.
- Located in Bengaluru, India (Supabase region choice: South Asia (Mumbai)).
- Wants honesty about testing and limits (the spec insists on it) and wants each phase delivered as a zip plus updated
  documents.
- Prefers `.md` for handover material.

---

## 14. Detailed plan for the next phases

### 14.1 Phase 5: Advanced activities (BUILT, see section 17; kept for the original plan)

Start with migration `20260101000007_quiz_scoring_exports.sql`. Do not edit migrations 1 to 6.

1. **Scoring inside `submit_response`** (never from the client). For a quiz, correct means the chosen option equals
   `slide_secrets.answer.correct`. Points: if `speed_bonus` is off, `points`; otherwise
   `floor(points * (0.5 + 0.5 * remaining / time_limit))`, where `remaining = max(0, time_limit - elapsed)` and `elapsed`
   is the server-measured time (already stored as `time_ms`). Insert a `quiz_scores` row (unique per slide and
   participant; wrong answers get 0 points) in the same transaction as the response. Test: exact limit, grace period,
   speed bonus rounding, wrong answer, duplicate attempt, slide reopened (timer restarts).
2. **Reveal to phones:** when the slide phase is `revealed`, `get_participant_state` adds `result` (correct, points,
   correct option index) read by the definer function. **Never before reveal.** Test: state never contains the answer or
   result while open or closed (the current test pattern asserts the state text contains no answer fields).
3. **Leaderboard:** `get_leaderboard(event, limit)` (owner only): rank, name, total points, ties share a rank. Display
   view fetched on reveal and on `state` broadcasts; participant sees their own rank and points (a participant-callable
   function that takes the token). Decide how anonymous participants appear ("Anonymous" plus a short number).
4. **CSV exports** as owner-only RPCs: all responses for an event (one row per response with slide title, type,
   participant name or id, answer text, time), quiz scores, Q&A questions with votes. Download in the browser as CSV with
   proper quoting and **spreadsheet-formula protection** (prefix cells starting with `=`, `+`, `-`, `@` with an
   apostrophe). Add export buttons to the dashboard card and the control bar. Test access control and escaping.
5. **Optional:** neutral midpoint label on scales; "hide results until reveal" per slide.
6. **Update:** `docs/SETUP.md` (file 7, manual checks for scenarios 12, 13, 20), HANDOVER, README, a new SQL test
   `05_scoring_exports.sql`, e2e checks, and mutation checks on scoring and reveal gating.

### 14.2 Phase 6: Security and testing (sketch)

Resolve R1 to R12 on the live project. Run Supabase's security advisor. Re-audit every function's grants and ownership
checks. Add limits for vote and join flooding. Add Cloudflare security headers (`_headers`) with a content security
policy that allows the Supabase URL and WebSocket origin. Dependency audit. Accessibility pass (keyboard, screen reader,
contrast). Execute the 20 scenarios on real devices. Load test in steps (50, then up to 100 participants) with a script
using supabase-js, recording connection and message counts against free limits, including a slide change under load.
Write `docs/TEST_REPORT.md` with measured results only.

### 14.3 Phase 7: Deployment (sketch)

Follow `docs/SETUP.md` sections 9 and 10. Confirm whether to use Cloudflare Pages or Workers static assets. Set Supabase
Site URL and redirect URLs. Verify QR joining from separate devices over the public HTTPS URL. Finish README,
deployment guide, known limitations, future enhancements.

---

## 15. Change log and notable findings

- **Phase 1:** scaffold, schema, RLS, shell. Fixed TypeScript 7 `baseUrl` removal and Tailwind v4 `@apply` of custom
  classes. Removed a `_redirects` file that risked a loop on Cloudflare Pages.
- **Phase 2:** builder, dashboard, validation in both layers. Tests caught: an invalid regex in the image-URL rule (a
  test had passed for the wrong reason), an ambiguous variable in `duplicate_presentation`, and anonymous users being
  able to execute functions (default PUBLIC execute). Fixed with a global default-privileges revoke and by asserting
  exact error messages.
- **Phase 3:** participant flow, presenter controls, rate limiting. Tests caught several mistaken test inputs (not product
  bugs) and a swallow-all exception handler in a test. A real-PostgREST run showed the harness needed a signed anon JWT.
  Mutation checks confirmed the key tests fail when behaviour is broken. Bundle trimmed by splitting presenter routes.
- **Setup guide** moved from a Claude Doc into `docs/SETUP.md` so it travels with the code.

---
- **Phase 4:** Realtime hints, results, moderation, live display, settings, phone preview. Docs were checked before
  writing the Realtime migration. Tests and tools caught: `@types/d3-cloud` described the old API (removed; `d3-cloud` 2
  ships its own types and a synchronous sprite API, so the word-cloud layout was rewritten); jsdom does not implement
  `inert`, so the phone preview got a second guard in the submit path (a real finding from a failing test); mutation
  checks showed one real test gap (word-cloud moderation was untested, so a test was added) and one equivalent mutant
  (polls cannot be moderated, so ignoring moderation in poll counts changes nothing). Mutation checks: 5 SQL and 6 frontend. 25
  end-to-end checks now include results, access denial, moderation errors and settings through PostgREST.

## 16. Quick command reference

| Command | Purpose |
|---|---|
| `npm install` | Install dependencies |
| `npm run dev` / `npm run dev -- --host` | Run locally / expose on the local network for phones |
| `npm test` | 164 unit, hook and component tests |
| `npm run typecheck` / `npm run build` | Type check / production build |
| `npm run db:test` | SQL tests (needs local PostgreSQL) |
| `npm run demo` | Local demo: in-memory database, sample deck, sign-in `demo@rrconnect.test` / `DemoPass123`, at `http://localhost:8787` |
| `npm run demo:sql-test` | SQL tests 01 to 06 in an in-memory database (no PostgreSQL needed) |
| `npm run demo:smoke` | 28 checks against a running demo (restart the demo afterwards) |
| `POSTGREST=/path/to/postgrest npm run e2e` | 25 end-to-end checks through PostgREST (run `npm run db:test` first) |

---

## 17. Phases 5 to 7: what was delivered (2 December 2026)

Spec: `.kiro/specs/phases-5-7/` (requirements, design, tasks). Read this section first; sections 8, 9 and 14 above were
written before this work and are only patched where they were plainly out of date.

**Environment limit that shaped the work:** the machine used had Node and npm but no PostgreSQL, Docker or Supabase CLI,
and no Supabase, Cloudflare or phone access. The SQL was first written without being executed. It was then run for the first
time in an in-memory PGlite database (section 17.7), which found and fixed one bug. Every live step is still the owner's.

### 17.1 Verified in this work

| Check | Result |
|---|---|
| `npm run typecheck` | Pass |
| `npm test` | Pass, 19 files, 164 tests (130 before) |
| `npm run build` | Pass |
| `npm audit` | 0 vulnerabilities |
| `scripts/load-test.ts` | Compiles (`tsc --noEmit`); exits with code 1 without `--confirm` |
| `npm run demo:sql-test` | Pass: SQL tests 01 to 06 against an in-memory PGlite database |
| `npm run demo:smoke` | Pass: 28 checks through the real Supabase client against the running demo |

### 17.2 Run only in the local demo, or not run at all (still unproven on real PostgreSQL and Supabase)

- Migrations 7 and 8 and SQL tests 05 and 06 **now pass in the in-memory demo database** (`npm run demo:sql-test`, PGlite). That run found and fixed a leaderboard limit bug. They have still not run on real PostgreSQL or Supabase.
- `supabase/tests/05` and `06` are also picked up by `run.sh` (`[0-9][1-9]_*.sql` glob) for real PostgreSQL
- The quiz and export additions to `scripts/e2e-postgrest.ts` and the quiz seed in `supabase/tests/e2e.sh`
- `scripts/load-test.ts` against a real project
- `public/_headers` on Cloudflare

First action for the next developer with PostgreSQL: `npm run db:test`, fix whatever it reports (small mistakes in migration 7
or in test 05 are likely), then `POSTGREST=... npm run e2e`. Do not edit migrations that have already been applied to a live
project; if one has been, fix forward in a new file.

### 17.3 What was built

**Migration 7.** `submit_response` and `get_participant_state` are redefined with `create or replace` (same signatures and grants).
New: `get_my_standing(token)`, `get_leaderboard(event, limit)`, `export_responses`, `export_quiz_scores`, `export_questions`, and
internal helpers `participant_label`, `visible_scores`, `participant_standing`, `answer_text`.

**Migration 8.** `vote_question` redefined with a burst limit (20 votes per 10 s per participant) and an index.

**Frontend.** `src/lib/csv.ts` (RFC 4180 quoting, formula protection, BOM download); `src/services/exportService.ts`;
`ExportMenu` (control bar, dashboard card, ended screen); `QuizResultCard` (phone); `results/Leaderboard.tsx` (display);
`useLiveEvent` fetches the leaderboard only when a quiz slide is revealed; the presentation description is editable in the
builder; the dashboard card keeps an export button for the presentation's latest ended event.

**Config and docs.** `.gitignore`, `.env.example`, `public/_headers`, `docs/DEPLOYMENT.md`, `docs/TEST_REPORT.md`, README
status, known limitations and future enhancements, `docs/SETUP.md` updated. The duplicate root `SETUP.md` was deleted (identical
to `docs/SETUP.md`; still in git history).

### 17.4 Decisions added

| # | Decision | Reason |
|---|---|---|
| D28 | Quiz points: wrong answer 0; correct with speed bonus off = `points`; on = `floor(points * (0.5 + 0.5 * remaining / time_limit))`, `remaining = max(0, limit - elapsed)` using the stored server-measured `time_ms` | Matches D6 and section 14.1; the grace period can only reduce to the 50 percent floor |
| D29 | `visible_scores` hides scores for the slide currently on screen until its phase is `revealed`, for the leaderboard, standings and phone state alike | A rank or total changing before Reveal would leak whether an answer was right |
| D30 | Participants without a name appear as `Anonymous #` plus four hex characters from the participant id | Stable within an event, not reversible to a person |
| D31 | Export functions return JSON rows; CSV is built in the browser (`src/lib/csv.ts`) | Escaping and formula protection live in one tested place |
| D32 | No per-address limit on successful joins | A venue puts every phone behind one address (risk R1); the event capacity setting bounds joins |
| D33 | Vote burst limit 20 per 10 s per participant | Votes had no limit; this is far above honest use |
| D34 | `ExportMenu` is a disclosure of plain buttons, not `role="menu"` | A menu role promises arrow-key navigation that was not built |
| D36 | The local demo uses PGlite (in-memory Postgres in the Node process) behind a small PostgREST-style API, with stand-ins for sign-in and Realtime | The owner asked for a local demo with an in-memory database and no connection to any local database server; PGlite reproduced SQL tests 01 to 04 exactly |
| D37 | `get_leaderboard(limit)` caps rows, not ranks | With ties, a rank cap returned more rows than asked for (found by test 05) |
| D35 | `recharts` left installed | The original specification lists a chart library in the required stack; removing it is the owner's call (D23 explains why it is unused) |

### 17.5 Deferred (optional items)

- Scale neutral midpoint (spec 5.6): needs matching changes in the Zod schema, `validate_slide_config`, the parity script and the
  editor, and could not be tested without a database.
- Word-cloud moderation screen: the database function already supports it.
- Past-event history screen: only the latest ended event per presentation is reachable from the dashboard.
- Vote spam through `get_participant_state` is not limited; measure in the load test first.

### 17.6 Owner actions still required (Phases 6 and 7)

Follow `docs/DEPLOYMENT.md`: create the Supabase project, apply all eight migrations, run the R2 privilege checks and the security
advisor, deploy to Cloudflare Pages, confirm there are no CSP errors in the browser console, run the 20 scenarios on real phones,
run the load test at 50 then 100 participants, and fill in `docs/TEST_REPORT.md` with measured results only. Risks R1 to R12 in
section 11.1 are all still open.

### 17.7 The local demo (added 2 December 2026)

`npm run demo` starts the whole product on one address (default `http://localhost:8787`) with an **in-memory database**. Details
and limits are in `demo/README.md`; the short version:

- **Database:** PGlite (Postgres compiled to WebAssembly) inside the Node process, loaded from `supabase/tests/00_supabase_shim.sql`
  plus every migration. No server, no port, no connection to any other database. Everything is lost on exit.
- **API:** `demo/server.mjs` implements the part of PostgREST this app uses (RPC calls; table select, insert, update and delete with
  filters, ordering, limits and embedded counts) and runs every request as `anon` or `authenticated` with the JWT claims, so row
  security and function grants are the real ones.
- **Stand-ins:** email and password sign-in (in memory, tokens signed with a random per-run secret) and a Realtime server that
  forwards what the database triggers write to `realtime.messages` over a Phoenix-protocol WebSocket. Private-channel authorization
  is not enforced. None of this is Supabase, so it does not test Supabase's gateway, Auth, Realtime limits or any load.
- **App change:** `src/lib/supabase.ts` treats `VITE_SUPABASE_URL=same-origin` as "the address this page came from". The demo build
  (`demo/build.mjs`) uses that so phones on the same network work. Real deployments use their own https URL and are unchanged.
- **Sample data:** one account (`demo@rrconnect.test` / `DemoPass123`) and one deck, "RR-Connect product demo", with every activity
  type and two quizzes.
- **What it found:** running the SQL tests there was the first execution of migrations 7 and 8, tests 05 and 06 and the leaderboard
  code. It exposed the leaderboard limit bug (D37) and two test bugs.
- **Not covered:** the browser rendering. Nobody has looked at the pages yet; the owner is doing that against the demo.

### 17.8 Gotchas learned while writing the docs (Windows, PowerShell 5.1)

- `Get-Content` and `Set-Content` without an encoding use the legacy code page: they round-trip bytes safely, but a replacement
  string containing emoji will not match. Use `[IO.File]::ReadAllText` and `WriteAllText` with a UTF-8 encoding that has no BOM.
- `Set-Content -Encoding UTF8` in Windows PowerShell 5.1 writes a BOM. Avoid it.
- Single-quoted PowerShell strings do not expand the escape for a newline. A literal backtick followed by `n` ended up in two docs
  once and was fixed by hand; look for it after scripted edits.
