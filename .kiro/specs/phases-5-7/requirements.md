# Requirements: RR-Connect Phases 5 to 7

Source of truth for intent: `HANDOVER.md` (sections 3, 9, 14). Baseline: Phase 4 complete, typecheck clean, 130 tests passing.

## Constraints

- Zero-cost stack only. No service-role key in the frontend. No custom server.
- Migrations 1 to 6 are frozen. All DB changes go in new migrations (`20260101000007_*` onward).
- Trusted logic (scoring, access control) lives in Postgres, never in the client.
- Do not claim anything is verified unless it was run. Items needing a live Supabase project, Cloudflare or real devices are marked **[Owner]**.

## Phase 5: Advanced activities

### R5.1 Quiz scoring
As a presenter, I want quiz answers scored on the server so that results cannot be tampered with.
- WHEN a participant submits a quiz answer THEN the server SHALL insert one `quiz_scores` row in the same transaction as the response, with `correct`, `time_ms` and `points`.
- WHEN the answer equals `slide_secrets.answer.correct` THEN `correct` SHALL be true, otherwise false with 0 points.
- IF `speed_bonus` is off THEN points SHALL equal the slide's `points` for a correct answer.
- IF `speed_bonus` is on THEN points SHALL equal `floor(points * (0.5 + 0.5 * remaining / time_limit))` with `remaining = max(0, time_limit - elapsed)`, using server-measured elapsed time.
- A second attempt on the same slide SHALL NOT create a second score. Reopening a slide SHALL restart the timer as it does today.

### R5.2 Correctness on phones after reveal
- WHEN the slide phase is `revealed` THEN `get_participant_state` SHALL include `result` (correct, points, correct option index) for that participant.
- WHILE the phase is `open` or `closed` THEN the state SHALL NOT contain the correct answer or the result.
- The phone SHALL show correct or incorrect, points earned and running total.

### R5.3 Leaderboard
- The owner SHALL be able to fetch `get_leaderboard(event, limit)` returning rank, display name, total points. Ties SHALL share a rank, and `limit` SHALL cap the number of rows returned.
- Anonymous participants SHALL appear as "Anonymous" plus a short stable number.
- The live display SHALL show a leaderboard for a quiz slide once revealed, refreshed on state broadcasts.
- A participant SHALL be able to see their own rank and points via a token-based function.

### R5.4 CSV export
- The owner SHALL be able to export, per event: all responses, quiz scores, Q&A questions with votes. Each is an owner-only RPC.
- Non-owners and anonymous callers SHALL be denied.
- CSV SHALL be correctly quoted and SHALL neutralise spreadsheet formulas (cells starting `=`, `+`, `-`, `@`, tab or CR are prefixed with `'`).
- Export buttons SHALL appear on the dashboard event card and the presenter control bar.

### R5.5 Optional extras (do after R5.1 to R5.4)
- Scale slides may have an optional neutral midpoint label.
- Presentation description editable after creation.
- Word-cloud moderation toggle on the display (DB function already supports it).

### R5.6 Quality
- New SQL test `05_scoring_exports.sql`, unit and component tests, and additional e2e checks.
- Mutation-style checks for scoring and reveal gating.

## Phase 6: Security and testing

### R6.1 Hardening that can be done in code
- Add flooding limits for joins (per client address) and votes (per participant), via a new migration.
- Ship `public/_headers` with security headers and a CSP allowing the Supabase HTTPS and WSS origins.
- Run `npm audit` and resolve or document findings.
- Remove unused dependency `recharts` unless a deliberate use is found.
- Accessibility pass on code: labels, focus order, contrast tokens, reduced motion, touch target size.
- Re-audit every function's grants and owner checks; record in the test report.

### R6.2 Test assets
- A load test script (`scripts/load-test.ts`) using supabase-js: joins N participants (50, then 100), changes slides, records connection counts, message counts and latency. It SHALL read credentials from the environment and SHALL refuse to run without an explicit `--confirm` flag.
- `docs/TEST_REPORT.md` template listing the 20 scenarios, risks R1 to R12 and load results, with every result marked **Not run** until it has been run.

### R6.3 **[Owner]** Live verification
- Resolve R1 to R12 on the live project, run the Supabase security advisor, execute the 20 scenarios on real devices, run the load test, and fill in the report with measured results only.

## Phase 7: Deployment

### R7.1 Code and documentation
- Production build succeeds. SPA fallback configured without a redirect loop.
- Final `README.md`, `docs/DEPLOYMENT.md`, known limitations, future enhancements, and updated `HANDOVER.md`.
- Branch workflow: all work on a feature branch, never pushed to `main` without request.

### R7.2 **[Owner]**
- Create Supabase project, apply migrations, set Site URL, create Cloudflare Pages project, set env vars, verify QR join over public HTTPS from separate devices.

## Out of scope
Image upload to Storage, shareable read-only display link, participant rename or kick, SSO, analytics history. These are listed under future enhancements.
