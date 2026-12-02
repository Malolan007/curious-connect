# RR-Connect architecture

## Shape
Static React app (Cloudflare Pages) talking directly to Supabase. All trusted logic is Postgres:
constraints, RLS, `SECURITY DEFINER` functions and triggers. No separate server.

## Identity
- Presenters/admins: Supabase Auth (email + password).
- Participants: no auth user. `join_event(pin, name)` (Phase 3) returns a random secret token; only its
  SHA-256 hash is stored in `participants.token_hash`. Every participant call passes the token.
  Reason: anonymous sign-ins are likely rate-limited per IP, and a venue puts everyone behind one IP.

## Real-time (built in Phase 4)
Postgres is the source of truth; broadcasts are hints.
- `event:{id}:state` (participants + display): slide, phase, status, server time. Nothing secret.
- `event:{id}:responses` (private, owner only): tiny pings; the display debounces and calls
  `get_results(slide_id)` for aggregates. Participants never receive other people's answers.
- Leaderboard is fetched when a slide enters `revealed`; it needs no channel of its own.
- Recovery: re-fetch state on subscribe, tab focus and `online`; participants also poll every 15-20 s
  with jitter, so a missed broadcast never strands a phone.
- Participant count: `participants.last_seen_at`, refreshed by the state poll (at most every 20 s). Supabase Presence is avoided
  because its free-plan rate (20 msg/s) cannot absorb a 100-person join burst.

## Free-tier constraints (Supabase Realtime, checked November 2026)
200 concurrent connections, 100 messages/s, 100 channel joins/s, Presence 20 msg/s. One 100-person event
fits; several 100-person events do not. A slide change fans out to every phone at once, so 100
participants sits at the message limit: load test before promising it.

## Decisions
1. Participant identity via RPC tokens, not anonymous auth.
2. `/present/:eventId` requires the presenter's login.
3. Slides are locked while an event is not ended (responses reference slides).
4. Images by URL only in the MVP.
5. Demo target: one event, up to 100 participants.
6. Quiz speed bonus: `points * (0.5 + 0.5 * time_remaining / time_limit)`; ranking uses Borda count.

## Phase 3 notes
- Join: `check_pin` then `join_event` return `{ok:false, reason}` for expected failures instead of raising, so the
  failed attempt is still recorded for rate limiting (a raised exception would roll the record back).
- Rate limit: 30 failed PIN attempts per client address per 10 minutes. The address comes from the
  `x-forwarded-for` header PostgREST exposes; behind one venue Wi-Fi only wrong guesses count, so honest typos are fine.
- Submissions: one function, `submit_response`, validates by slide type against the slide's own config, checks that the
  event is live and the slide is open, applies per-slide limits, a 10-second burst limit, and the profanity filter.
  Duplicates are stopped by a partial unique index, not just by application checks.
- Errors are short codes (for example `slide_closed`) so the UI can show a plain-language message.
- The participant state function returns only public slide fields. Quiz answers stay in `slide_secrets`.
- The quiz time limit is enforced on the server using the time the slide was opened, with a 2-second grace period.
- Until Phase 4, phones poll every ~3 s (with jitter, and slower when the tab is hidden); the presenter display polls every 2 s.

## Phase 4 notes
- Channels: public `event:{id}:state` (phones and display) and private `event:{id}:responses` (owner only). Database
  triggers call `realtime.send`; each call is wrapped so a Realtime failure never blocks a vote or a slide change.
  The public/private flag must match `config.private` on the client channel. Private channels need `setAuth()` on the
  client and an RLS policy on `realtime.messages` (present in migration 6).
- Hints, not data: clients always re-read the database. The display calls `get_results` (aggregates only); phones call
  `get_participant_state`. Fallback polls keep everyone correct if a message is missed.
- Load shaping: phones wait a random 0 to 800 ms after a hint; the display throttles response hints to one refresh per
  400 ms. With Realtime connected phones poll about every 17 s (3 s otherwise); the display every 5 s (2 s otherwise).
- Results: quiz distribution and correct answer appear only after the slide is revealed (`get_results` returns the
  answer only then). Other types are live.
- Moderation: owner-only function; removed items disappear from results and from phones' Q&A lists.
- Known unknowns: real Realtime delivery, message-rate behaviour at 100 phones, and the exact dashboard setting names
  are unverified (see `HANDOVER.md` risks R6 and R9).

## Phase 5 and 6 notes
- Scoring: `submit_response` scores a quiz answer inside the same transaction as the response, from `slide_secrets` and the
  server-measured time. Wrong answers score 0. With the speed bonus, points fall from 100 percent to 50 percent as the time
  limit runs out. One score per participant per slide.
- Reveal gating: phones receive `result` (correct, points, correct option, total, rank) only when the phase is `revealed`.
  `visible_scores` hides the current slide's scores until then, so a rank cannot leak correctness early.
- Leaderboard: `get_leaderboard(event, limit)` (owner only; `limit` caps rows, and tied players share a rank), fetched by the display only for a revealed quiz slide. No Realtime channel of its
  own. Phones get their own rank inside `get_participant_state`; `get_my_standing(token)` returns the same standing.
- Export: owner-only functions return rows; the browser builds the CSV (`src/lib/csv.ts`), neutralising cells that start with
  `=`, `+`, `-`, `@`, tab or CR.
- Flooding: submissions 8 per 10 s, votes 20 per 10 s (per participant); wrong PINs 30 per 10 min (per address). Joins are bounded
  by event capacity, not by address, because a venue shares one address.
- Headers: `public/_headers` (Cloudflare Pages) sets a CSP that allows only the app, HTTPS images, and Supabase over HTTPS and
  WSS.

## Local demo
`npm run demo` runs everything on one address with no external services (see `demo/README.md`):

    browser / phone ---> demo/server.mjs ---> PGlite (in-memory Postgres, same process)
                          |  /rest/v1       PostgREST-style API; each request runs as anon or authenticated with the JWT claims
                          |  /auth/v1       email and password sign-in stand-in (in memory)
                          |  /realtime/v1   WebSocket stand-in; forwards rows the triggers write to realtime.messages
                          |  everything else  the built app (demo/dist)

The database is the real migrations, so access rules, scoring and limits are the real ones. The API, sign-in and Realtime are
written for the demo and are not Supabase. `src/lib/supabase.ts` accepts `VITE_SUPABASE_URL=same-origin` so the app talks to the
address it was loaded from.