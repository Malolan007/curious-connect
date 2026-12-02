# Tasks: RR-Connect Phases 5 to 7

## Phase 5
- [x] 5.1 Read migrations 05 and 06 and the existing SQL tests for conventions
- [x] 5.2 Write migration 7: quiz scoring in `submit_response` (written, NOT RUN)
- [x] 5.3 Migration 7: `result` in `get_participant_state` (revealed only), `get_leaderboard`, `get_my_standing`
- [x] 5.4 Migration 7: owner-only export functions and grants
- [x] 5.5 Write `supabase/tests/05_scoring_exports.sql` (written, NOT RUN)
- [x] 5.6 `src/lib/csv.ts` with tests (quoting, formula neutralisation, BOM)
- [x] 5.7 Services and types: `exportService`, `getLeaderboard`, result types (no client `getMyStanding`: phones already get rank in `get_participant_state`; the DB function exists)
- [x] 5.8 Participant result card after reveal, with tests
- [x] 5.9 Display `Leaderboard` component wired into `LiveSlide`, with tests
- [x] 5.10 Export menu on dashboard card and control bar, with tests
- [ ] 5.11 Optional: scale neutral midpoint (DEFERRED: needs SQL that cannot be tested here)
- [x] 5.12 Optional: description editing after creation
- [ ] 5.13 Optional: word-cloud moderation toggle (DEFERRED)
- [x] 5.14 Extend `scripts/e2e-postgrest.ts` for scoring and exports (written, NOT RUN)
- [x] 5.15 Checkpoint: typecheck, tests, build all pass

## Phase 6
- [x] 6.1 Migration 8: vote flood limit plus SQL test (written, NOT RUN; joins deliberately not limited per address, D32)
- [x] 6.2 `public/_headers` with CSP and security headers
- [x] 6.3 `npm audit` (0 vulnerabilities). `recharts` kept: spec lists a chart library; owner decision (D35)
- [x] 6.4 Accessibility code pass (labels, focus, contrast, touch targets)
- [x] 6.5 Function grants and ownership re-audit, recorded in the report
- [x] 6.6 `scripts/load-test.ts` with `--confirm` guard
- [x] 6.7 `docs/TEST_REPORT.md` template, all results "Not run"
- [x] 6.8 Checkpoint: typecheck, tests, build all pass
- [ ] 6.9 **[Owner]** Run migrations on live Supabase, resolve R1 to R12, run 20 scenarios, load test

## Phase 7
- [x] 7.1 `docs/DEPLOYMENT.md`, final README, known limitations, future enhancements
- [x] 7.2 Update `HANDOVER.md` status, traceability, test counts
- [x] 7.3 Final build, typecheck, tests
- [ ] 7.4 **[Owner]** Supabase project, Cloudflare Pages, env vars, QR join test on real devices
