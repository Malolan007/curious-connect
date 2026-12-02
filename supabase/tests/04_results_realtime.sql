\set QUIET on
create table public.test_ctx4 (k text primary key, v text);
grant all on public.test_ctx4 to public;
create function pg_temp.expect_msg(q text, label text, msg text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm <> msg then raise exception 'WRONG ERROR for %: expected [%] got [%] %', label, msg, sqlstate, sqlerrm; end if;
    return;
  end;
  raise exception 'EXPECTED ERROR BUT SUCCEEDED: %', label;
end $$;
create function pg_temp.ctx(k text) returns text language sql as $$ select v from public.test_ctx4 where test_ctx4.k = ctx.k $$;
create function pg_temp.sub(tok text, slide text, payload text) returns jsonb language sql as
  $$ select public.submit_response(pg_temp.ctx(tok), pg_temp.ctx(slide)::uuid, payload::jsonb) $$;
create function pg_temp.join_as(pin text, nm text, key text) returns void language plpgsql as $$
declare r jsonb := public.join_event(pin, nm);
begin
  assert (r ->> 'ok')::boolean, 'join failed: ' || r::text;
  insert into public.test_ctx4 values (key, r ->> 'token');
end $$;
create function pg_temp.age() returns void language sql as
  $$ update public.responses set created_at = created_at - interval '1 minute' where created_at > now() - interval '30 seconds' $$;
-- results of the current slide as seen by the owner, compared with an expected JSON value
create function pg_temp.res(ev text, slide text) returns jsonb language sql as
  $$ select public.get_results(pg_temp.ctx(ev)::uuid, pg_temp.ctx(slide)::uuid) $$;
grant execute on function pg_temp.expect_msg(text,text,text), pg_temp.ctx(text), pg_temp.sub(text,text,text),
  pg_temp.join_as(text,text,text), pg_temp.age(), pg_temp.res(text,text) to public;

insert into auth.users (id, email) values
  ('a1a1a1a1-0000-0000-0000-00000000a001', 'gina@example.com'),
  ('b2b2b2b2-0000-0000-0000-00000000b002', 'hank@example.com');

-- ===== Gina builds a deck covering every result type and starts an event =====
set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
insert into public.presentations (id, owner_id, title) values
  ('c3c3c3c3-0000-0000-0000-00000000c001', 'a1a1a1a1-0000-0000-0000-00000000a001', 'Results deck'),
  ('c3c3c3c3-0000-0000-0000-00000000c002', 'a1a1a1a1-0000-0000-0000-00000000a001', 'Settings deck');
do $$
declare a uuid := 'c3c3c3c3-0000-0000-0000-00000000c001'; b uuid := 'c3c3c3c3-0000-0000-0000-00000000c002';
        ids uuid[] := array[]::uuid[]; q uuid; i int; ev uuid; pn text;
begin
  ids := ids || public.add_slide(a, 'poll', 'Poll', '{"options":["A","B","C"]}');
  ids := ids || public.add_slide(a, 'multi_poll', 'Multi', '{"options":["A","B","C"]}');
  q := public.add_slide(a, 'quiz', 'Quiz', '{"options":["w","x","y","z"],"time_limit":20,"points":1000}'); ids := ids || q;
  perform public.save_slide(q, 'quiz', 'Quiz', '{"options":["w","x","y","z"],"time_limit":20,"points":1000}', '{"correct":1}');
  ids := ids || public.add_slide(a, 'word_cloud', 'Cloud', '{"max_entries":3,"max_length":20}');
  ids := ids || public.add_slide(a, 'open_ended', 'Open', '{"max_length":50,"max_entries":5,"show_names":true}');
  ids := ids || public.add_slide(a, 'qa', 'QA', '{"max_length":100,"allow_anonymous":true}');
  ids := ids || public.add_slide(a, 'scale', 'Scale', '{"min":1,"max":5}');
  ids := ids || public.add_slide(a, 'ranking', 'Rank', '{"items":["i","j","k"]}');
  ids := ids || public.add_slide(a, 'heading', 'End', '{}');
  for i in 1..9 loop insert into public.test_ctx4 values ('s' || (i - 1), ids[i]::text); end loop;
  select event_id, pin into ev, pn from public.create_event(a);
  insert into public.test_ctx4 values ('ev', ev::text), ('pin', pn);
  perform public.add_slide(b, 'poll', 'Settings poll', '{"options":["A","B"]}');
  select event_id, pin into ev, pn from public.create_event(b);
  insert into public.test_ctx4 values ('evS', ev::text), ('pinS', pn);
  perform public.set_event_status(pg_temp.ctx('ev')::uuid, 'live');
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

-- helper block: Gina navigates to slide N
create function pg_temp.go(n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', 'a1a1a1a1-0000-0000-0000-00000000a001', true);
  perform public.set_active_slide(pg_temp.ctx('ev')::uuid, pg_temp.ctx('s' || n)::uuid);
end $$;
grant execute on function pg_temp.go(int) to public;

-- ===== poll =====
set role anon;
select pg_temp.sub('p1', 's0', '{"option":0}');
select pg_temp.sub('p2', 's0', '{"option":0}');
select pg_temp.sub('p3', 's0', '{"option":1}');
reset role; set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
do $$ declare r jsonb := pg_temp.res('ev', 's0'); begin
  assert r -> 'data' -> 'counts' = '[2,1,0]'::jsonb, 'poll counts: ' || r::text;
  assert r ->> 'type' = 'poll' and (r ->> 'responses')::int = 3 and (r ->> 'respondents')::int = 3, 'poll totals';
  assert (r ->> 'joined')::int = 4 and (r ->> 'connected')::int = 4 and r ->> 'status' = 'live', 'joined and connected';
  assert pg_temp.res('ev', 's0') = public.get_results(pg_temp.ctx('ev')::uuid), 'default slide is the active one';
end $$;
reset role; select pg_temp.age();

-- ===== multiple selection =====
select pg_temp.go(1);
set role anon;
select pg_temp.sub('p1', 's1', '{"options":[0,2]}');
select pg_temp.sub('p2', 's1', '{"options":[2]}');
select pg_temp.sub('p3', 's1', '{"options":[0,1]}');
reset role; set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
do $$ declare r jsonb := pg_temp.res('ev', 's1'); begin
  assert r -> 'data' -> 'counts' = '[2,1,2]'::jsonb, 'multi counts: ' || r::text;
  assert (r ->> 'responses')::int = 3 and (r ->> 'respondents')::int = 3, 'multi totals count people, not ticks';
end $$;
reset role; select pg_temp.age();

-- ===== quiz: the answer stays hidden until revealed =====
select pg_temp.go(2);
set role anon;
select pg_temp.sub('p1', 's2', '{"option":1}');
select pg_temp.sub('p2', 's2', '{"option":1}');
select pg_temp.sub('p3', 's2', '{"option":3}');
reset role; set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
do $$ declare r jsonb := pg_temp.res('ev', 's2'); begin
  assert r -> 'data' -> 'counts' = '[0,2,0,1]'::jsonb, 'quiz counts: ' || r::text;
  assert r -> 'data' -> 'correct' = 'null'::jsonb and r::text !~ '"correct": [0-9]', 'answer hidden while open';
  perform public.set_phase(pg_temp.ctx('ev')::uuid, 'closed');
  assert pg_temp.res('ev', 's2') -> 'data' -> 'correct' = 'null'::jsonb, 'answer hidden while closed';
  perform public.set_phase(pg_temp.ctx('ev')::uuid, 'revealed');
  assert pg_temp.res('ev', 's2') -> 'data' -> 'correct' = '1'::jsonb, 'answer shown once revealed';
end $$;
reset role; select pg_temp.age();

-- ===== word cloud =====
select pg_temp.go(3);
set role anon;
select pg_temp.sub('p1', 's3', '{"text":"Robots"}');
select pg_temp.sub('p2', 's3', '{"text":"ROBOTS"}');
select pg_temp.sub('p1', 's3', '{"text":"AI"}');
select pg_temp.sub('p3', 's3', '{"text":"  robots  "}');
reset role; set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
do $$ declare r jsonb := pg_temp.res('ev', 's3'); begin
  assert r -> 'data' -> 'words' -> 0 ->> 'count' = '3' and r -> 'data' -> 'words' -> 0 ->> 'text' = 'Robots', 'words group case-insensitively, first-seen spelling: ' || r::text;
  assert r -> 'data' -> 'words' -> 1 ->> 'text' = 'AI' and r -> 'data' -> 'words' -> 1 ->> 'count' = '1', 'second word';
  assert jsonb_array_length(r -> 'data' -> 'words') = 2 and (r ->> 'responses')::int = 4, 'word totals';
  -- moderating one 'robots' lowers its count; moderating the only 'ai' removes the word
  perform public.moderate_response((select id from public.responses where slide_id = pg_temp.ctx('s3')::uuid and normalized_text = 'robots' order by created_at limit 1), 'removed');
  perform public.moderate_response((select id from public.responses where slide_id = pg_temp.ctx('s3')::uuid and normalized_text = 'ai'), 'hidden');
  r := pg_temp.res('ev', 's3');
  assert jsonb_array_length(r -> 'data' -> 'words') = 1 and r -> 'data' -> 'words' -> 0 ->> 'count' = '2' and (r ->> 'responses')::int = 2, 'moderated words are excluded: ' || r::text;
end $$;
reset role; select pg_temp.age();

-- ===== open-ended with moderation =====
select pg_temp.go(4);
set role anon;
select pg_temp.sub('p1', 's4', '{"text":"Great"}');
select pg_temp.sub('p2', 's4', '{"text":"Fine"}');
select pg_temp.sub('p3', 's4', '{"text":"Meh"}');
reset role; set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
do $$ declare r jsonb := pg_temp.res('ev', 's4'); rid uuid; begin
  assert jsonb_array_length(r -> 'data' -> 'items') = 3, 'three answers';
  assert r -> 'data' -> 'items' -> 0 ->> 'text' = 'Meh' and r -> 'data' -> 'items' -> 0 -> 'name' = 'null'::jsonb, 'newest first; nameless participant has no name';
  assert r -> 'data' -> 'items' -> 2 ->> 'name' = 'Asha', 'names shown when the slide allows it';
  rid := (r -> 'data' -> 'items' -> 1 ->> 'id')::uuid;
  insert into public.test_ctx4 values ('ben_answer', rid::text);
  perform public.moderate_response(rid, 'removed');
  r := pg_temp.res('ev', 's4');
  assert jsonb_array_length(r -> 'data' -> 'items') = 2 and (r ->> 'responses')::int = 2, 'removed answer disappears from results and counts';
  perform public.moderate_response(rid, 'visible');
  assert jsonb_array_length(pg_temp.res('ev', 's4') -> 'data' -> 'items') = 3, 'moderation is reversible';
  perform public.moderate_response(rid, 'removed');
end $$;
reset role;
set role anon;
do $$ begin
  assert (public.get_participant_state(pg_temp.ctx('p2')) -> 'mine' ->> 'count')::int = 0, 'a removed answer no longer counts toward the participant limit';
end $$;
reset role;
select pg_temp.age();

-- ===== Q&A =====
select pg_temp.go(5);
set role anon;
select pg_temp.sub('p1', 's5', '{"text":"Q1","anonymous":false}');
select pg_temp.sub('p2', 's5', '{"text":"Q2","anonymous":true}');
do $$ declare qid text; begin
  select q ->> 'id' into qid from jsonb_array_elements(public.get_participant_state(pg_temp.ctx('p3')) -> 'questions') q where q ->> 'text' = 'Q2';
  perform public.vote_question(pg_temp.ctx('p3'), qid::uuid);
end $$;
reset role; set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
do $$ declare r jsonb := pg_temp.res('ev', 's5'); begin
  assert r -> 'data' -> 'items' -> 0 ->> 'text' = 'Q2' and r -> 'data' -> 'items' -> 0 ->> 'upvotes' = '1', 'most upvoted first: ' || r::text;
  assert r -> 'data' -> 'items' -> 0 -> 'author' = 'null'::jsonb and r -> 'data' -> 'items' -> 1 ->> 'author' = 'Asha', 'anonymous hides the author even from results';
  perform public.moderate_response((r -> 'data' -> 'items' -> 1 ->> 'id')::uuid, 'removed');
  assert jsonb_array_length(pg_temp.res('ev', 's5') -> 'data' -> 'items') = 1, 'removed question gone';
end $$;
reset role;
set role anon;
do $$ begin
  assert (select count(*) from jsonb_array_elements(public.get_participant_state(pg_temp.ctx('p3')) -> 'questions')) = 1, 'removed question also gone from phones';
end $$;
reset role; select pg_temp.age();

-- ===== scale =====
select pg_temp.go(6);
set role anon;
select pg_temp.sub('p1', 's6', '{"value":3}');
select pg_temp.sub('p2', 's6', '{"value":5}');
select pg_temp.sub('p3', 's6', '{"value":4}');
reset role; set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
do $$ declare r jsonb := pg_temp.res('ev', 's6'); begin
  assert r -> 'data' -> 'counts' = '[0,0,1,1,1]'::jsonb and (r -> 'data' ->> 'average')::numeric = 4.00, 'scale distribution and average: ' || r::text;
  assert (r -> 'data' ->> 'min') = '1' and (r -> 'data' ->> 'max') = '5', 'scale bounds';
end $$;
reset role; select pg_temp.age();

-- ===== ranking (Borda) =====
select pg_temp.go(7);
set role anon;
select pg_temp.sub('p1', 's7', '{"order":[2,0,1]}');
select pg_temp.sub('p2', 's7', '{"order":[0,2,1]}');
reset role; set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
do $$ declare r jsonb := pg_temp.res('ev', 's7'); begin
  assert r -> 'data' -> 'points' = '[3,0,3]'::jsonb, 'Borda points: ' || r::text;
  assert (r -> 'data' -> 'avg_position' ->> 0)::numeric = 1.5 and (r -> 'data' -> 'avg_position' ->> 1)::numeric = 3 and (r -> 'data' -> 'avg_position' ->> 2)::numeric = 1.5, 'average positions';
end $$;
reset role;

-- ===== content slide, empty slide, access control =====
select pg_temp.go(8);
set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
do $$ declare r jsonb := pg_temp.res('ev', 's8'); begin
  assert r ->> 'type' = 'heading' and r -> 'data' = 'null'::jsonb and (r ->> 'responses')::int = 0, 'content slide has no data';
  assert public.get_results(pg_temp.ctx('evS')::uuid) ->> 'type' is null, 'event without an active slide';
  assert public.get_results(pg_temp.ctx('ev')::uuid, pg_temp.ctx('s0')::uuid) ->> 'type' = 'poll', 'any slide of the event can be requested';
  perform pg_temp.expect_msg(format('select public.moderate_response(%L::uuid, ''hidden'')', (select id from public.responses where slide_id = pg_temp.ctx('s0')::uuid limit 1)), 'moderate a poll vote', 'Only words, answers and questions can be moderated');
end $$;
reset role; set role authenticated; set request.jwt.claim.sub = 'b2b2b2b2-0000-0000-0000-00000000b002';
do $$ begin
  perform pg_temp.expect_msg(format('select public.get_results(%L::uuid)', pg_temp.ctx('ev')), 'hank reads gina results', 'event not found');
  perform pg_temp.expect_msg(format('select public.moderate_response(%L::uuid, ''removed'')', pg_temp.ctx('ben_answer')), 'hank moderates', 'response not found');
end $$;
reset role; set role anon;
do $$ begin
  perform pg_temp.expect_msg(format('select public.get_results(%L::uuid)', pg_temp.ctx('ev')), 'anon results', 'permission denied for function get_results');
  perform pg_temp.expect_msg(format('select public.moderate_response(%L::uuid, ''removed'')', pg_temp.ctx('ben_answer')), 'anon moderate', 'permission denied for function moderate_response');
end $$;
reset role;

-- ===== Realtime hints =====
do $$ declare m record; n int; begin
  select * into m from realtime.messages where topic = 'event:' || pg_temp.ctx('ev') || ':state' order by id desc limit 1;
  assert m.private = false and m.event = 'state', 'state channel is public';
  assert (select array_agg(k order by k) from jsonb_object_keys(m.payload) k) = array['phase','phase_opened_at','server_now','slide_id','status'], 'state payload has only these keys: ' || m.payload::text;
  assert (m.payload ->> 'slide_id') = pg_temp.ctx('s8') and m.payload ->> 'status' = 'live', 'state payload reflects the current slide';
  select count(*) into n from realtime.messages where topic = 'event:' || pg_temp.ctx('ev') || ':responses' and private = true;
  assert n >= 25, 'a private hint per response change: ' || n;
  assert not exists (select 1 from realtime.messages where topic like '%:responses' and (private is not true or payload::text ~* '(robots|great|q1|q2|meh)' or (select count(*) from jsonb_object_keys(payload)) <> 2)),
         'hints are private, tiny and contain no response content';
  assert not exists (select 1 from realtime.messages where payload::text ~* '(answer|correct|token|secret)'), 'no secrets in any broadcast';
end $$;

-- a broadcast failure must never block a participant
create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void
language plpgsql as $$ begin raise exception 'realtime is down'; end $$;
select pg_temp.go(4);
set role anon;
select pg_temp.sub('p4', 's4', '{"text":"still works when realtime is down"}');
reset role;
do $$ begin assert exists (select 1 from public.responses where payload ->> 'text' = 'still works when realtime is down'), 'response stored despite broadcast failure'; end $$;
create or replace function realtime.send(payload jsonb, event text, topic text, private boolean default true) returns void
language sql as $$ insert into realtime.messages (topic, payload, event, private) values (topic, payload, event, private) $$;

-- who may receive the private channel
set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
select set_config('realtime.topic', 'event:' || pg_temp.ctx('ev') || ':responses', false);
do $$ begin assert (select count(*) from realtime.messages) > 0, 'owner can receive the responses channel'; end $$;
select set_config('realtime.topic', 'event:' || pg_temp.ctx('ev') || ':state', false);
do $$ begin assert (select count(*) from realtime.messages) = 0, 'policy covers only the private responses topic'; end $$;
select set_config('realtime.topic', 'event:not-a-uuid:responses', false);
do $$ begin assert (select count(*) from realtime.messages) = 0, 'malformed topic is simply refused, not an error'; end $$;
reset role; set role authenticated; set request.jwt.claim.sub = 'b2b2b2b2-0000-0000-0000-00000000b002';
select set_config('realtime.topic', 'event:' || pg_temp.ctx('ev') || ':responses', false);
do $$ begin assert (select count(*) from realtime.messages) = 0, 'another presenter cannot receive it'; end $$;
reset role; set role anon;
do $$ begin perform pg_temp.expect_msg('select * from realtime.messages', 'anon reads realtime.messages', 'permission denied for table messages'); end $$;
reset role;

-- ===== event settings =====
set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
do $$ declare n int; begin
  update public.event_settings set allow_names = false where event_id = pg_temp.ctx('evS')::uuid;
  get diagnostics n = row_count; assert n = 1, 'owner can change settings';
  perform pg_temp.expect_msg(format('update public.event_settings set max_participants = 0 where event_id = %L', pg_temp.ctx('evS')), 'zero capacity', 'new row for relation "event_settings" violates check constraint "event_settings_max_participants_check"');
end $$;
reset role; set role anon;
do $$ declare r jsonb; begin
  assert (public.check_pin(pg_temp.ctx('pinS')) ->> 'allow_names')::boolean = false, 'phones are told names are off';
  r := public.join_event(pg_temp.ctx('pinS'), 'Should be ignored');
  assert (r ->> 'ok')::boolean and r -> 'name' = 'null'::jsonb, 'names ignored when off';
end $$;
reset role; set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
update public.event_settings set max_participants = 1 where event_id = pg_temp.ctx('evS')::uuid;
reset role; set role anon;
do $$ begin assert public.join_event(pg_temp.ctx('pinS'), '') ->> 'reason' = 'full', 'capacity is enforced'; end $$;
reset role; set role authenticated; set request.jwt.claim.sub = 'b2b2b2b2-0000-0000-0000-00000000b002';
do $$ declare n int; begin
  update public.event_settings set allow_names = true where event_id = pg_temp.ctx('evS')::uuid;
  get diagnostics n = row_count; assert n = 0, 'another presenter cannot change settings';
end $$;
reset role; set role anon;
do $$ begin perform pg_temp.expect_msg('update public.event_settings set allow_names = true', 'anon updates settings', 'permission denied for table event_settings'); end $$;
reset role;
\echo 'results_realtime OK'
