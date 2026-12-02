# Design: RR-Connect Phases 5 to 7

## Verification limits in this environment
No local PostgreSQL, Docker or Supabase CLI. The SQL was first written and reviewed by reading, then run in an in-memory PGlite database (`npm run demo:sql-test`), which passes all six test files. `npm run db:test` on real PostgreSQL and the PostgREST e2e remain unrun. Frontend code is verified by `npm run typecheck`, `npm test` and `npm run build`.

## Phase 5 database (`20260101000007_quiz_scoring_exports.sql`)

Before writing, read migrations 05 and 06 to match `submit_response`, `get_participant_state`, `participant_from_token` and `get_results` exactly. Redefine functions with `create or replace`; keep signatures and grants.

- **Scoring** inside `submit_response`: after the response row is stored for a `quiz` slide, compute correctness from `slide_secrets`, elapsed from the already-recorded `time_ms`, points per the formula, then `insert into quiz_scores ... on conflict (slide_id, participant_id) do nothing`. Same transaction.
- **`get_participant_state`**: add `result` only when `events.phase = 'revealed'` and the active slide is a quiz. Contains `correct`, `points`, `correct_index`, `total_points`, `rank`.
- **`get_leaderboard(p_event, p_limit)`**: owner only (`owns_event`). Rank via `rank()` (ties share a rank, 1,2,2,4); `limit` caps rows via `row_number()`. Name is the participant name or `'Anonymous ' || short_number`.
- **`get_my_standing(p_token)`**: anon and authenticated. Returns own rank and points.
- **Exports**: `export_responses(p_event)`, `export_quiz_scores(p_event)`, `export_questions(p_event)`. Owner only, return rows as JSON arrays. CSV formatting is done client side so escaping lives in one tested place.
- Grants: revoke from public, grant explicitly (decision D9).
- Realtime: leaderboard needs no channel; fetched on reveal and on state hints.

## Phase 5 frontend
- `src/lib/csv.ts`: `toCsv(rows, columns)` with RFC 4180 quoting and formula neutralisation. `downloadCsv(filename, text)` using a Blob. UTF-8 BOM so Excel reads non-ASCII.
- `src/services/exportService.ts`: calls the export RPCs.
- `src/services/eventService.ts`: add `getLeaderboard`.
- `src/services/participantService.ts`: add `getMyStanding`.
- `src/types/participant.ts` and `results.ts`: add `result` and leaderboard types.
- `src/components/presentation/results/Leaderboard.tsx`: rank list sized in `cqw`, shown in `LiveSlide` for revealed quiz slides.
- `src/components/participant/ChoicePanel.tsx`: show result card after reveal.
- `src/components/presentation/PresenterControls.tsx` and `src/components/admin/PresentationCard.tsx`: Export menu.
- Neutral midpoint: add optional `midpoint_label` to scale config in Zod and in `validate_slide_config` (new migration), keeping parity.

## Phase 6
- `20260101000008_flood_limits.sql`: `join_attempts` window limit per client key, per-participant vote limit in `vote_question`. Mirrors `join_failures` pattern.
- `public/_headers`: CSP (`default-src 'self'`, `connect-src 'self' https://*.supabase.co wss://*.supabase.co`, `img-src 'self' https: data:`, `style-src 'self' 'unsafe-inline'`), `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options: DENY`, `Permissions-Policy`.
- `scripts/load-test.ts`: run with `npx vite-node`. Needs presenter credentials and a live event PIN from env. Records per-step timings and a summary JSON.
- `docs/TEST_REPORT.md`: template, all results "Not run".

## Phase 7
- `docs/DEPLOYMENT.md` (condensing `docs/SETUP.md` sections 9 and 10), final README, HANDOVER update, `docs/FUTURE.md` merged into README or HANDOVER.

## Testing strategy
- Vitest for `csv.ts` (quoting, formula injection, BOM), Leaderboard component, result card in ChoicePanel, export menu, services with mocked supabase.
- SQL test `05_scoring_exports.sql` and `06_flood_limits.sql` written following `03_participants.sql` conventions, unrun here.
- Parity script extended for `midpoint_label`.

## Risks
- Migrations 7 and 8 have run only in PGlite (in-memory Postgres), so differences on real PostgreSQL or Supabase remain a risk. Mitigation: small functions, proven patterns, `npm run demo:sql-test` plus the owner running `npm run db:test` and the checks in `docs/DEPLOYMENT.md`.
- Redefining `submit_response` and `get_participant_state` touches hot paths; keep diffs minimal.
