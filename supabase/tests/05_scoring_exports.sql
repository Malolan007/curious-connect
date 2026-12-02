\set QUIET on
-- Phase 5: quiz scoring, reveal gating, leaderboard, standings and export functions.
-- NOTE: written without being run (no local PostgreSQL where this was authored). Run `npm run db:test`.
create table public.test_ctx5 (k text primary key, v text);
grant all on public.test_ctx5 to public;
create function pg_temp.expect_msg(q text, label text, msg text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm <> msg then raise exception 'WRONG ERROR for %: expected [%] got [%] %', label, msg, sqlstate, sqlerrm; end if;
    return;
  end;
  raise exception 'EXPECTED ERROR BUT SUCCEEDED: %', label;
end $$;
create function pg_temp.ctx(k text) returns text language sql as $$ select v from public.test_ctx5 where test_ctx5.k = ctx.k $$;
create function pg_temp.sub(tok text, slide text, payload text) returns jsonb language sql as
  $$ select public.submit_response(pg_temp.ctx(tok), pg_temp.ctx(slide)::uuid, payload::jsonb) $$;
create function pg_temp.join_as(pin text, nm text, key text) returns void language plpgsql as $$
declare r jsonb := public.join_event(pin, nm);
begin
  assert (r ->> 'ok')::boolean, 'join failed: ' || r::text;
  insert into public.test_ctx5 values (key, r ->> 'token');
end $$;
create function pg_temp.state(tok text) returns jsonb language sql as $$ select public.get_participant_state(pg_temp.ctx(tok)) $$;
create function pg_temp.go(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', 'a1a1a1a1-0000-0000-0000-00000000a001', true);
  perform public.set_active_slide(pg_temp.ctx('ev')::uuid, pg_temp.ctx('s' || n)::uuid);
end $$;
create function pg_temp.phase(ph public.slide_phase) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', 'a1a1a1a1-0000-0000-0000-00000000a001', true);
  perform public.set_phase(pg_temp.ctx('ev')::uuid, ph);
end $$;
grant execute on function pg_temp.expect_msg(text,text,text), pg_temp.ctx(text), pg_temp.sub(text,text,text),
  pg_temp.join_as(text,text,text), pg_temp.state(text), pg_temp.go(int), pg_temp.phase(public.slide_phase) to public;

insert into auth.users (id, email) values
  ('a1a1a1a1-0000-0000-0000-00000000a001', 'gina@example.com'),
  ('b2b2b2b2-0000-0000-0000-00000000b002', 'hank@example.com');

-- ===== Gina builds: q1 (speed bonus), q2 (flat points), a Q&A slide =====
set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
insert into public.presentations (id, owner_id, title) values
  ('c3c3c3c3-0000-0000-0000-00000000c001', 'a1a1a1a1-0000-0000-0000-00000000a001', 'Scoring deck');
do $$
declare a uuid := 'c3c3c3c3-0000-0000-0000-00000000c001'; q uuid; ids uuid[] := array[]::uuid[]; i int; ev uuid; pn text;
begin
  q := public.add_slide(a, 'quiz', 'Q1', '{"options":["w","x","y","z"],"time_limit":20,"points":1000,"speed_bonus":true}');
  perform public.save_slide(q, 'quiz', 'Q1', '{"options":["w","x","y","z"],"time_limit":20,"points":1000,"speed_bonus":true}', '{"correct":1}');
  ids := ids || q;
  q := public.add_slide(a, 'quiz', 'Q2', '{"options":["w","x","y","z"],"time_limit":20,"points":1000,"speed_bonus":false}');
  perform public.save_slide(q, 'quiz', 'Q2', '{"options":["w","x","y","z"],"time_limit":20,"points":1000,"speed_bonus":false}', '{"correct":2}');
  ids := ids || q;
  ids := ids || public.add_slide(a, 'qa', 'Questions', '{"max_length":100,"allow_anonymous":true}');
  for i in 1..3 loop insert into public.test_ctx5 values ('s' || (i - 1), ids[i]::text); end loop;
  select event_id, pin into ev, pn from public.create_event(a);
  insert into public.test_ctx5 values ('ev', ev::text), ('pin', pn);
  perform public.set_event_status(ev, 'live');
end $$;
reset role;

set role anon;
do $$ begin
  perform pg_temp.join_as(pg_temp.ctx('pin'), 'Asha', 'p1');
  perform pg_temp.join_as(pg_temp.ctx('pin'), 'Ben', 'p2');
  perform pg_temp.join_as(pg_temp.ctx('pin'), null, 'p3');
  perform pg_temp.join_as(pg_temp.ctx('pin'), 'Dee', 'p4');
end $$;
reset role;

-- Pretend Q1 opened 10 seconds ago so the speed bonus is measurable: 1000 * (0.5 + 0.5 * 10/20) = 750 (minus a hair).
update public.events set phase_opened_at = now() - interval '10 seconds' where id = pg_temp.ctx('ev')::uuid;

-- ===== Q1: scoring =====
set role anon;
select pg_temp.sub('p1', 's0', '{"option":1}');     -- correct
select pg_temp.sub('p2', 's0', '{"option":0}');     -- wrong
select pg_temp.sub('p3', 's0', '{"option":1}');     -- correct
select pg_temp.expect_msg($q$select pg_temp.sub('p1', 's0', '{"option":1}')$q$, 'second attempt', 'already_submitted');
reset role;
do $$ declare r public.quiz_scores; begin
  assert (select count(*) from public.quiz_scores where slide_id = pg_temp.ctx('s0')::uuid) = 3, 'one score per answer, none for the duplicate';
  select * into r from public.quiz_scores where slide_id = pg_temp.ctx('s0')::uuid
     and participant_id = (select id from public.participants where display_name = 'Asha');
  assert r.is_correct and r.points between 650 and 750, 'speed bonus points: ' || r.points;
  assert r.time_ms between 9500 and 15000, 'time recorded from the server clock: ' || r.time_ms;
  select * into r from public.quiz_scores where slide_id = pg_temp.ctx('s0')::uuid
     and participant_id = (select id from public.participants where display_name = 'Ben');
  assert not r.is_correct and r.points = 0, 'wrong answer scores nothing';
  assert (select response_id is not null from public.quiz_scores where id = r.id), 'score links to its response';
end $$;

-- ===== Q1 while open: nothing about correctness reaches phones or the leaderboard =====
set role anon;
do $$ declare s jsonb := pg_temp.state('p1'); st jsonb := public.get_my_standing(pg_temp.ctx('p1')); begin
  assert not (s ? 'result'), 'no result while open: ' || s::text;
  assert s::text !~ 'correct_option', 'answer not in state while open';
  assert (st ->> 'total_points')::int = 0 and st -> 'rank' = 'null'::jsonb, 'standing hides the open slide: ' || st::text;
end $$;
reset role;
select pg_temp.phase('closed');
set role anon;
do $$ begin assert not (pg_temp.state('p1') ? 'result'), 'no result while closed'; end $$;
reset role;
set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
do $$ begin
  assert public.get_leaderboard(pg_temp.ctx('ev')::uuid) -> 'entries' = '[]'::jsonb, 'leaderboard empty before reveal';
end $$;
reset role;

-- ===== Q1 revealed =====
select pg_temp.phase('revealed');
set role anon;
do $$ declare a jsonb := pg_temp.state('p1') -> 'result'; b jsonb := pg_temp.state('p2') -> 'result'; d jsonb := pg_temp.state('p4') -> 'result'; begin
  assert (a ->> 'answered')::boolean and (a ->> 'correct')::boolean and (a ->> 'points')::int between 650 and 750, 'p1 result: ' || a::text;
  assert (a ->> 'correct_option')::int = 1 and (a ->> 'total_points')::int = (a ->> 'points')::int, 'correct option and total: ' || a::text;
  assert (b ->> 'answered')::boolean and not (b ->> 'correct')::boolean and (b ->> 'points')::int = 0, 'p2 result: ' || b::text;
  assert (b ->> 'rank')::int = 3, 'wrong answer ranks last of three scorers: ' || b::text;
  assert not (d ->> 'answered')::boolean and (d ->> 'points')::int = 0 and d -> 'rank' = 'null'::jsonb, 'p4 never answered: ' || d::text;
end $$;
reset role;
set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
do $$ declare l jsonb := public.get_leaderboard(pg_temp.ctx('ev')::uuid); begin
  assert jsonb_array_length(l -> 'entries') = 3 and (l ->> 'players')::int = 3, 'three scorers: ' || l::text;
  assert l -> 'entries' -> 2 ->> 'name' = 'Ben' and (l -> 'entries' -> 2 ->> 'points')::int = 0, 'Ben is last';
  assert (select count(*) from jsonb_array_elements(l -> 'entries') e where e ->> 'name' like 'Anonymous #%') = 1, 'anonymous players get a label';
  assert jsonb_array_length(public.get_leaderboard(pg_temp.ctx('ev')::uuid, 1) -> 'entries') = 1, 'limit applies';
end $$;
reset role;

-- ===== Q2: flat points, a tie, and a wrong answer =====
select pg_temp.go(1);
set role anon;
select pg_temp.sub('p1', 's1', '{"option":2}');
select pg_temp.sub('p2', 's1', '{"option":2}');
select pg_temp.sub('p3', 's1', '{"option":0}');
select pg_temp.sub('p4', 's1', '{"option":2}');
reset role;
do $$ begin
  assert (select count(*) from public.quiz_scores where slide_id = pg_temp.ctx('s1')::uuid and points = 1000 and is_correct) = 3, 'flat points without speed bonus';
end $$;
select pg_temp.phase('revealed');
set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
do $$ declare l jsonb := public.get_leaderboard(pg_temp.ctx('ev')::uuid); begin
  -- Asha ~1745, Ben 1000, Dee 1000, anonymous ~745
  assert (select array_agg((e ->> 'rank')::int order by ord) from jsonb_array_elements(l -> 'entries') with ordinality t(e, ord)) = array[1,2,2,4],
    'ties share a rank (1,2,2,4): ' || l::text;
  assert l -> 'entries' -> 0 ->> 'name' = 'Asha', 'Asha leads';
end $$;
reset role;
set role anon;
do $$ declare r jsonb := pg_temp.state('p2') -> 'result'; begin
  assert (r ->> 'rank')::int = 2 and (r ->> 'total_points')::int = 1000 and (r ->> 'points')::int = 1000, 'Ben standing: ' || r::text;
  assert (public.get_my_standing(pg_temp.ctx('p4')) ->> 'rank')::int = 2, 'tied rank for Dee';
end $$;
reset role;

-- ===== Q&A for the export =====
select pg_temp.go(2);
set role anon;
select pg_temp.sub('p1', 's2', '{"text":"What next?","anonymous":false}');
select pg_temp.sub('p3', 's2', '{"text":"When?","anonymous":true}');
reset role;

-- ===== exports (owner only) =====
set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
do $$
declare ev uuid := pg_temp.ctx('ev')::uuid; r jsonb := public.export_responses(ev); q jsonb := public.export_quiz_scores(ev); qs jsonb := public.export_questions(ev);
begin
  assert jsonb_array_length(r) = 9, 'responses: 3 + 4 quiz answers and 2 questions: ' || jsonb_array_length(r);
  assert exists (select 1 from jsonb_array_elements(r) e
                  where e ->> 'participant' = 'Asha' and (e ->> 'slide_number')::int = 1 and e ->> 'answer' = 'x' and e ->> 'slide_type' = 'quiz'),
    'answers are exported as option text';
  assert jsonb_array_length(q) = 7, 'seven quiz scores: ' || jsonb_array_length(q);
  assert jsonb_array_length(qs) = 2, 'two questions';
  assert exists (select 1 from jsonb_array_elements(qs) e where e ->> 'author' = 'Asha' and e ->> 'question' = 'What next?'), 'named author';
  assert exists (select 1 from jsonb_array_elements(qs) e where e ->> 'author' = 'Anonymous' and e ->> 'question' = 'When?'), 'anonymous author stays anonymous';
end $$;
reset role;

-- ===== access control =====
set role authenticated; set request.jwt.claim.sub = 'b2b2b2b2-0000-0000-0000-00000000b002';
select pg_temp.expect_msg($q$select public.get_leaderboard(pg_temp.ctx('ev')::uuid)$q$, 'other owner leaderboard', 'event not found');
select pg_temp.expect_msg($q$select public.export_responses(pg_temp.ctx('ev')::uuid)$q$, 'other owner export responses', 'event not found');
select pg_temp.expect_msg($q$select public.export_quiz_scores(pg_temp.ctx('ev')::uuid)$q$, 'other owner export scores', 'event not found');
select pg_temp.expect_msg($q$select public.export_questions(pg_temp.ctx('ev')::uuid)$q$, 'other owner export questions', 'event not found');
reset role;
set role anon;
select pg_temp.expect_msg($q$select public.get_leaderboard(pg_temp.ctx('ev')::uuid)$q$, 'anon leaderboard', 'permission denied for function get_leaderboard');
select pg_temp.expect_msg($q$select public.export_responses(pg_temp.ctx('ev')::uuid)$q$, 'anon export', 'permission denied for function export_responses');
select pg_temp.expect_msg($q$select * from public.visible_scores(pg_temp.ctx('ev')::uuid)$q$, 'anon helper', 'permission denied for function visible_scores');
select pg_temp.expect_msg($q$select public.get_my_standing('short')$q$, 'bad token', 'session_not_found');
reset role;

\echo 05_scoring_exports: ok
