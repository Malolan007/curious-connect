\set QUIET on
-- helpers (superuser-owned, callable by every role)
create table public.test_ctx (k text primary key, v text);
grant all on public.test_ctx to public;
create function pg_temp.expect_msg(q text, label text, msg text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm <> msg then raise exception 'WRONG ERROR for %: expected [%] got [%] %', label, msg, sqlstate, sqlerrm; end if;
    return;
  end;
  raise exception 'EXPECTED ERROR BUT SUCCEEDED: %', label;
end $$;
create function pg_temp.ctx(k text) returns text language sql as $$ select v from public.test_ctx where test_ctx.k = ctx.k $$;
create function pg_temp.sub(tok text, slide text, payload text) returns jsonb language sql as
  $$ select public.submit_response(pg_temp.ctx(tok), pg_temp.ctx(slide)::uuid, payload::jsonb) $$;
create function pg_temp.bad(tok text, slide text, payload text, msg text) returns void language sql as
  $$ select pg_temp.expect_msg(format('select pg_temp.sub(%L,%L,%L)', tok, slide, payload), tok || ' ' || slide || ' ' || payload, msg) $$;
create function pg_temp.join_as(pin text, nm text, key text) returns void language plpgsql as $$
declare r jsonb := public.join_event(pin, nm);
begin
  assert (r ->> 'ok')::boolean, 'join failed: ' || r::text;
  insert into public.test_ctx values (key, r ->> 'token');
end $$;
create function pg_temp.age() returns void language sql as
  $$ update public.responses set created_at = created_at - interval '1 minute' where created_at > now() - interval '30 seconds' $$;
grant execute on function pg_temp.expect_msg(text,text,text), pg_temp.ctx(text), pg_temp.sub(text,text,text),
  pg_temp.bad(text,text,text,text), pg_temp.join_as(text,text,text), pg_temp.age() to public;

insert into auth.users (id, email) values
  ('eeeeeeee-0000-0000-0000-000000000005', 'erin@example.com'),
  ('ffffffff-0000-0000-0000-000000000006', 'frank@example.com');

-- ===== Erin builds two presentations and launches events =====
set role authenticated; set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000005';
insert into public.presentations (id, owner_id, title) values
  ('44444444-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000005', 'Deck A'),
  ('55555555-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000005', 'Deck B');
do $$
declare a uuid := '44444444-0000-0000-0000-000000000001'; b uuid := '55555555-0000-0000-0000-000000000002';
        q uuid; ev uuid; pn text; ids text[] := array[]::text[]; i int; sid uuid;
begin
  sid := public.add_slide(a, 'word_cloud', 'First word?', '{"max_entries":2,"max_length":10}'); ids := ids || sid::text;
  sid := public.add_slide(a, 'poll', 'Pick one', '{"options":["A","B","C"]}'); ids := ids || sid::text;
  sid := public.add_slide(a, 'multi_poll', 'Pick two', '{"options":["A","B","C"],"max_choices":2}'); ids := ids || sid::text;
  q := public.add_slide(a, 'quiz', 'Quiz', '{"options":["w","x","y","z"],"time_limit":20,"points":1000}'); ids := ids || q::text;
  perform public.save_slide(q, 'quiz', 'Quiz', '{"options":["w","x","y","z"],"time_limit":20,"points":1000}', '{"correct":1}');
  sid := public.add_slide(a, 'scale', 'Rate', '{"min":1,"max":5}'); ids := ids || sid::text;
  sid := public.add_slide(a, 'ranking', 'Rank', '{"items":["i","j","k"]}'); ids := ids || sid::text;
  sid := public.add_slide(a, 'open_ended', 'Thoughts', '{"max_length":50,"max_entries":20}'); ids := ids || sid::text;
  sid := public.add_slide(a, 'qa', 'Questions', '{"max_length":100,"allow_anonymous":true}'); ids := ids || sid::text;
  sid := public.add_slide(a, 'heading', 'The end', '{}'); ids := ids || sid::text;
  for i in 1..9 loop insert into public.test_ctx values ('s' || (i - 1), ids[i]); end loop;
  sid := public.add_slide(b, 'qa', 'Named only', '{"max_length":100,"allow_anonymous":false}');
  insert into public.test_ctx values ('b0', sid::text);
  select event_id, pin into ev, pn from public.create_event(a);
  insert into public.test_ctx values ('evA', ev::text), ('pinA', pn);
  select event_id, pin into ev, pn from public.create_event(b);
  insert into public.test_ctx values ('evB', ev::text), ('pinB', pn);
end $$;
reset role;

-- ===== joining (anonymous role) =====
set role anon;
do $$
declare r jsonb; pin text := pg_temp.ctx('pinA');
begin
  assert (public.check_pin(pin) ->> 'ok')::boolean and (public.check_pin(pin) ->> 'allow_names')::boolean, 'valid pin';
  assert public.check_pin('100000') ->> 'reason' = 'not_found', 'unknown pin';
  assert public.check_pin('abc') ->> 'reason' = 'invalid_pin', 'malformed pin';
  assert public.check_pin('012345') ->> 'reason' = 'invalid_pin', 'leading zero pin';
  assert public.join_event(pin, repeat('x', 41)) ->> 'reason' = 'name_too_long', 'long name';
  assert public.join_event(pin, 'what a bitch') ->> 'reason' = 'name_not_allowed', 'profane name';
  assert public.join_event('100000', 'x') ->> 'reason' = 'not_found', 'join unknown pin';
  r := public.join_event(pin, '   Asha    Rao ');
  assert r ->> 'name' = 'Asha Rao' and char_length(r ->> 'token') = 48 and r ->> 'title' = 'Deck A', 'join cleans name: ' || r::text;
  insert into public.test_ctx values ('tokA', r ->> 'token');
  perform pg_temp.join_as(pin, null, 'tokB');
  perform pg_temp.join_as(pin, 'Chen', 'tokC');
  perform pg_temp.join_as(pin, 'Dee', 'tokD');
  perform pg_temp.join_as(pin, 'Eli', 'tokE');
  perform pg_temp.join_as(pg_temp.ctx('pinB'), null, 'tokBanon');
  perform pg_temp.join_as(pg_temp.ctx('pinB'), 'Nia', 'tokBnamed');
end $$;
do $$
declare st jsonb := public.get_participant_state(pg_temp.ctx('tokA'));
begin
  assert st -> 'event' ->> 'status' = 'lobby' and st -> 'slide' = 'null'::jsonb, 'lobby state has no slide';
  assert st -> 'me' ->> 'name' = 'Asha Rao', 'me name';
  perform pg_temp.bad('tokA', 's0', '{"text":"hi"}', 'event_not_live');
  perform pg_temp.expect_msg($q$select public.get_participant_state('not-a-real-token-not-a-real-token')$q$, 'bad token', 'session_not_found');
  perform pg_temp.expect_msg($q$select public.get_participant_state(null)$q$, 'null token', 'session_not_found');
  perform pg_temp.expect_msg($q$select public.get_participant_state(repeat('a', 48))$q$, 'guessed token', 'session_not_found');
end $$;
reset role;

do $$ begin
  assert (select count(*) from public.participants where event_id = pg_temp.ctx('evA')::uuid) = 5, 'five participants in A';
  assert not exists (select 1 from public.participants p join public.test_ctx t on t.v = p.token_hash), 'raw token never stored';
  assert exists (select 1 from public.participants p where p.token_hash = encode(extensions.digest(pg_temp.ctx('tokA'), 'sha256'), 'hex')), 'hash of token stored';
  assert (select display_name from public.participants where token_hash = encode(extensions.digest(pg_temp.ctx('tokB'), 'sha256'), 'hex')) is null, 'anonymous participant has no name';
end $$;

-- ===== Erin starts the event: first slide (word cloud) opens =====
set role authenticated; set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000005';
select public.set_event_status(pg_temp.ctx('evA')::uuid, 'live');
select public.set_event_status(pg_temp.ctx('evB')::uuid, 'live');
reset role;
do $$ begin
  assert (select active_slide_id::text from public.events where id = pg_temp.ctx('evA')::uuid) = pg_temp.ctx('s0'), 'first slide active';
  assert (select phase from public.events where id = pg_temp.ctx('evA')::uuid) = 'open', 'phase open';
end $$;

-- ===== word cloud =====
set role anon;
do $$ begin
  perform pg_temp.sub('tokA', 's0', '{"text":"  Robots "}');
  perform pg_temp.bad('tokA', 's0', '{"text":"robots"}', 'duplicate_response');
  perform pg_temp.bad('tokA', 's0', '{"text":"ROBOTS"}', 'duplicate_response');
  perform pg_temp.bad('tokA', 's0', '{"text":"averyverylongword"}', 'too_long');
  perform pg_temp.bad('tokA', 's0', '{"text":"   "}', 'empty_response');
  perform pg_temp.bad('tokA', 's0', '{}', 'empty_response');
  perform pg_temp.bad('tokA', 's0', '{"text":"shit"}', 'not_allowed');
  perform pg_temp.bad('tokA', 's0', '{"text":"FUCK!!"}', 'not_allowed');
  perform pg_temp.sub('tokA', 's0', '{"text":"AI"}');
  perform pg_temp.bad('tokA', 's0', '{"text":"third"}', 'limit_reached');
  perform pg_temp.sub('tokB', 's0', '{"text":"ROBOTS"}');
  perform pg_temp.bad('tokB', 's0', '"just a string"', 'invalid_response');
  perform pg_temp.bad('tokB', 's0', '[1,2]', 'invalid_response');
  perform pg_temp.bad('tokB', 's1', '{"option":0}', 'slide_closed');            -- not the active slide
  perform pg_temp.bad('tokBnamed', 's0', '{"text":"x"}', 'slide_closed');       -- a slide from a different event
  perform pg_temp.expect_msg(format('select public.submit_response(%L, %L::uuid, ''{"text":"x"}'')', pg_temp.ctx('tokA'), pg_temp.ctx('b0')), 'cross-event submit', 'slide_closed');
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.responses where normalized_text = 'robots') = 2, 'case-insensitive grouping key';
  assert (select count(*) from public.responses where event_id = pg_temp.ctx('evA')::uuid) = 3, 'only valid words stored';
end $$;
select pg_temp.age();

-- ===== poll (single choice) =====
set role authenticated; set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000005';
select public.set_active_slide(pg_temp.ctx('evA')::uuid, pg_temp.ctx('s1')::uuid);
reset role; set role anon;
do $$ declare st jsonb; begin
  perform pg_temp.sub('tokA', 's1', '{"option":1}');
  perform pg_temp.bad('tokA', 's1', '{"option":2}', 'already_submitted');
  perform pg_temp.bad('tokB', 's1', '{"option":5}', 'invalid_response');
  perform pg_temp.bad('tokB', 's1', '{"option":-1}', 'invalid_response');
  perform pg_temp.bad('tokB', 's1', '{"option":1.5}', 'invalid_response');
  perform pg_temp.bad('tokB', 's1', '{"option":"1"}', 'invalid_response');
  perform pg_temp.bad('tokB', 's1', '{"option":null}', 'invalid_response');
  perform pg_temp.bad('tokB', 's1', '{"option":1e30}', 'invalid_response');
  st := public.get_participant_state(pg_temp.ctx('tokA'));
  assert st -> 'slide' ->> 'type' = 'poll' and (st -> 'mine' ->> 'count')::int = 1 and (st -> 'mine' -> 'payloads' -> 0 ->> 'option') = '1', 'state remembers my vote';
  assert (public.get_participant_state(pg_temp.ctx('tokB')) -> 'mine' ->> 'count')::int = 0, 'others have none';
end $$;
reset role;

-- closed phase rejects; re-open accepts
set role authenticated; set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000005';
select public.set_phase(pg_temp.ctx('evA')::uuid, 'closed');
reset role; set role anon;
select pg_temp.bad('tokC', 's1', '{"option":0}', 'slide_closed');
reset role; set role authenticated; set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000005';
select public.set_phase(pg_temp.ctx('evA')::uuid, 'open');
reset role; set role anon;
select pg_temp.sub('tokC', 's1', '{"option":0}');
reset role;
select pg_temp.age();

-- ===== multiple selection =====
set role authenticated; set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000005';
select public.set_active_slide(pg_temp.ctx('evA')::uuid, pg_temp.ctx('s2')::uuid);
reset role; set role anon;
do $$ begin
  perform pg_temp.sub('tokA', 's2', '{"options":[0,2]}');
  perform pg_temp.bad('tokB', 's2', '{"options":[0,1,2]}', 'invalid_response');   -- more than max_choices
  perform pg_temp.bad('tokB', 's2', '{"options":[1,1]}', 'invalid_response');     -- duplicates
  perform pg_temp.bad('tokB', 's2', '{"options":[]}', 'invalid_response');
  perform pg_temp.bad('tokB', 's2', '{"options":[3]}', 'invalid_response');
  perform pg_temp.bad('tokB', 's2', '{"options":["a"]}', 'invalid_response');
  perform pg_temp.bad('tokB', 's2', '{"options":0}', 'invalid_response');
  perform pg_temp.sub('tokB', 's2', '{"options":[2,0]}');
  perform pg_temp.bad('tokB', 's2', '{"options":[1]}', 'already_submitted');
end $$;
reset role;
do $$ begin
  assert (select payload from public.responses where participant_id = (select id from public.participants where token_hash = encode(extensions.digest(pg_temp.ctx('tokB'), 'sha256'), 'hex')) and slide_id = pg_temp.ctx('s2')::uuid) = '{"options":[0,2]}', 'multi choices stored sorted';
end $$;
select pg_temp.age();

-- ===== quiz: no answer leak, time limit enforced =====
set role authenticated; set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000005';
select public.set_active_slide(pg_temp.ctx('evA')::uuid, pg_temp.ctx('s3')::uuid);
reset role; set role anon;
do $$ declare st jsonb; begin
  st := public.get_participant_state(pg_temp.ctx('tokA'));
  assert st -> 'slide' ->> 'type' = 'quiz', 'quiz active';
  assert st::text !~* '(correct|answer|secret)', 'state must not reveal the answer: ' || st::text;
  perform pg_temp.sub('tokA', 's3', '{"option":2}');
  perform pg_temp.bad('tokA', 's3', '{"option":1}', 'already_submitted');
  perform pg_temp.bad('tokB', 's3', '{"option":4}', 'invalid_response');
end $$;
reset role;
do $$ begin
  assert (select (payload ->> 'time_ms')::int from public.responses where slide_id = pg_temp.ctx('s3')::uuid) between 0 and 5000, 'server stores elapsed time';
  update public.events set phase_opened_at = now() - interval '30 seconds' where id = pg_temp.ctx('evA')::uuid;   -- 30s elapsed, limit 20s + 2s grace
end $$;
set role anon;
select pg_temp.bad('tokB', 's3', '{"option":1}', 'time_up');
reset role;
update public.events set phase_opened_at = now() - interval '21 seconds' where id = pg_temp.ctx('evA')::uuid;   -- inside the 2s grace? no: 21 < 22
set role anon;
select pg_temp.sub('tokB', 's3', '{"option":1}');
reset role;
select pg_temp.age();

-- ===== scale and ranking =====
set role authenticated; set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000005';
select public.set_active_slide(pg_temp.ctx('evA')::uuid, pg_temp.ctx('s4')::uuid);
reset role; set role anon;
do $$ begin
  perform pg_temp.sub('tokA', 's4', '{"value":3}');
  perform pg_temp.bad('tokB', 's4', '{"value":6}', 'invalid_response');
  perform pg_temp.bad('tokB', 's4', '{"value":0}', 'invalid_response');
  perform pg_temp.bad('tokB', 's4', '{"value":2.5}', 'invalid_response');
  perform pg_temp.sub('tokB', 's4', '{"value":5}');
end $$;
reset role; set role authenticated; set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000005';
select public.set_active_slide(pg_temp.ctx('evA')::uuid, pg_temp.ctx('s5')::uuid);
reset role; set role anon;
do $$ begin
  perform pg_temp.sub('tokA', 's5', '{"order":[2,0,1]}');
  perform pg_temp.bad('tokB', 's5', '{"order":[0,0,1]}', 'invalid_response');
  perform pg_temp.bad('tokB', 's5', '{"order":[0,1]}', 'invalid_response');
  perform pg_temp.bad('tokB', 's5', '{"order":[0,1,3]}', 'invalid_response');
  perform pg_temp.bad('tokB', 's5', '{"order":[0,1,2,2]}', 'invalid_response');
  perform pg_temp.bad('tokB', 's5', '{"order":"012"}', 'invalid_response');
  perform pg_temp.sub('tokB', 's5', '{"order":[1,0,2]}');
end $$;
reset role;
select pg_temp.age();

-- ===== open-ended + rate limiting =====
set role authenticated; set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000005';
select public.set_active_slide(pg_temp.ctx('evA')::uuid, pg_temp.ctx('s6')::uuid);
reset role; set role anon;
do $$ declare i int; begin
  perform pg_temp.bad('tokD', 's6', format('{"text":"%s"}', repeat('x', 51)), 'too_long');
  for i in 1..8 loop perform pg_temp.sub('tokD', 's6', format('{"text":"answer %s"}', i)); end loop;
  perform pg_temp.bad('tokD', 's6', '{"text":"one too many"}', 'rate_limited');
  perform pg_temp.sub('tokE', 's6', '{"text":"another person is unaffected"}');
end $$;
reset role;
select pg_temp.age();

-- ===== Q&A =====
set role authenticated; set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000005';
select public.set_active_slide(pg_temp.ctx('evA')::uuid, pg_temp.ctx('s7')::uuid);
reset role; set role anon;
do $$ declare st jsonb; qc text; qa text; begin
  perform pg_temp.sub('tokA', 's7', '{"text":"When is lunch?","anonymous":true}');
  perform pg_temp.sub('tokC', 's7', '{"text":"Will slides be shared?","anonymous":false}');
  perform pg_temp.sub('tokB', 's7', '{"text":"Is this recorded?","anonymous":false}');       -- no name: forced anonymous
  perform pg_temp.bad('tokB', 's7', format('{"text":"%s"}', repeat('q', 101)), 'too_long');
  perform pg_temp.bad('tokB', 's7', '{"text":"damn shit"}', 'not_allowed');
  st := public.get_participant_state(pg_temp.ctx('tokA'));
  select q ->> 'id' into qc from jsonb_array_elements(st -> 'questions') q where q ->> 'text' = 'Will slides be shared?';
  insert into public.test_ctx values ('qC', qc);
  select q ->> 'id' into qa from jsonb_array_elements(st -> 'questions') q where q ->> 'text' = 'When is lunch?';
  insert into public.test_ctx values ('qA', qa);
  assert (select q ->> 'author' from jsonb_array_elements(st -> 'questions') q where q ->> 'text' = 'Will slides be shared?') = 'Chen', 'named author shown';
  assert (select q ->> 'author' from jsonb_array_elements(st -> 'questions') q where q ->> 'text' = 'When is lunch?') is null, 'anonymous hides author';
  assert (select q ->> 'author' from jsonb_array_elements(st -> 'questions') q where q ->> 'text' = 'Is this recorded?') is null, 'nameless participant is anonymous';
  -- voting
  assert public.vote_question(pg_temp.ctx('tokA'), qc::uuid) ->> 'upvotes' = '1', 'first vote';
  perform pg_temp.expect_msg(format('select public.vote_question(%L, %L::uuid)', pg_temp.ctx('tokA'), qc), 'double vote', 'already_voted');
  perform pg_temp.expect_msg(format('select public.vote_question(%L, %L::uuid)', pg_temp.ctx('tokC'), qc), 'self vote', 'own_question');
  perform pg_temp.expect_msg(format('select public.vote_question(%L, %L::uuid)', pg_temp.ctx('tokA'), gen_random_uuid()), 'unknown question', 'not_found');
  assert public.vote_question(pg_temp.ctx('tokB'), qc::uuid) ->> 'upvotes' = '2', 'second voter';
  st := public.get_participant_state(pg_temp.ctx('tokA'));
  assert st -> 'questions' -> 0 ->> 'text' = 'Will slides be shared?' and (st -> 'questions' -> 0 ->> 'upvotes') = '2', 'most popular first';
  assert (st -> 'questions' -> 0 ->> 'voted') = 'true' and (st -> 'questions' -> 1 ->> 'voted') = 'false', 'voted flag is per participant';
  assert (st -> 'questions' -> 0 ->> 'mine') = 'false', 'mine flag';
end $$;
-- question limit per participant
do $$ declare i int; begin
  for i in 1..4 loop perform pg_temp.sub('tokE', 's7', format('{"text":"extra question %s"}', i)); end loop;
  perform pg_temp.sub('tokE', 's7', '{"text":"fifth"}');
  perform pg_temp.bad('tokE', 's7', '{"text":"sixth"}', 'limit_reached');
end $$;
-- voting closes with the slide
reset role; set role authenticated; set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000005';
select public.set_phase(pg_temp.ctx('evA')::uuid, 'closed');
reset role; set role anon;
select pg_temp.expect_msg(format('select public.vote_question(%L, %L::uuid)', pg_temp.ctx('tokD'), pg_temp.ctx('qA')), 'vote while closed', 'slide_closed');
reset role;
-- Q&A requiring a name
set role anon;
do $$ begin
  perform pg_temp.bad('tokBanon', 'b0', '{"text":"hi"}', 'name_required');
  perform pg_temp.sub('tokBnamed', 'b0', '{"text":"I have a question","anonymous":true}');   -- anonymous not allowed: author stays visible
  assert (select q ->> 'author' from jsonb_array_elements(public.get_participant_state(pg_temp.ctx('tokBnamed')) -> 'questions') q limit 1) = 'Nia', 'name enforced';
end $$;
reset role;
select pg_temp.age();

-- ===== content slide, pause, end =====
set role authenticated; set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000005';
select public.set_active_slide(pg_temp.ctx('evA')::uuid, pg_temp.ctx('s8')::uuid);
do $$ begin
  assert (select phase from public.events where id = pg_temp.ctx('evA')::uuid) = 'revealed', 'content slides are shown at once';
  perform pg_temp.expect_msg(format('select public.set_phase(%L::uuid, ''closed'')', pg_temp.ctx('evA')), 'close a heading', 'This slide has nothing to open or close');
end $$;
reset role; set role anon;
select pg_temp.bad('tokA', 's8', '{"text":"x"}', 'slide_closed');
reset role; set role authenticated; set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000005';
select public.set_active_slide(pg_temp.ctx('evA')::uuid, pg_temp.ctx('s1')::uuid);
select public.set_event_status(pg_temp.ctx('evA')::uuid, 'paused');
do $$ begin
  perform pg_temp.expect_msg(format('select public.set_active_slide(%L::uuid, %L::uuid)', pg_temp.ctx('evA'), pg_temp.ctx('s0')), 'navigate while paused', 'Start the event (and resume it if paused) before changing slides');
  perform pg_temp.expect_msg(format('select public.set_event_status(%L::uuid, ''lobby'')', pg_temp.ctx('evA')), 'back to lobby', 'an event cannot go back to the lobby');
end $$;
reset role; set role anon;
select pg_temp.bad('tokD', 's1', '{"option":0}', 'event_not_live');
do $$ begin assert public.get_participant_state(pg_temp.ctx('tokD')) -> 'event' ->> 'status' = 'paused', 'paused is visible to phones'; end $$;
reset role; set role authenticated; set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000005';
select public.set_event_status(pg_temp.ctx('evA')::uuid, 'live');
reset role; set role anon;
select pg_temp.sub('tokD', 's1', '{"option":2}');
reset role; set role authenticated; set request.jwt.claim.sub = 'eeeeeeee-0000-0000-0000-000000000005';
select public.set_event_status(pg_temp.ctx('evA')::uuid, 'ended');
reset role; set role anon;
do $$ begin
  assert public.get_participant_state(pg_temp.ctx('tokA')) -> 'event' ->> 'status' = 'ended', 'ended is visible to phones';
  assert public.check_pin(pg_temp.ctx('pinA')) ->> 'reason' = 'not_found', 'ended event releases its PIN';
  perform pg_temp.bad('tokE', 's1', '{"option":0}', 'event_not_live');
  assert public.join_event(pg_temp.ctx('pinA'), 'late') ->> 'reason' = 'not_found', 'cannot join an ended event';
end $$;
reset role;

-- ===== presenter-only controls and internal objects =====
set role authenticated; set request.jwt.claim.sub = 'ffffffff-0000-0000-0000-000000000006';
do $$ begin
  perform pg_temp.expect_msg(format('select public.set_active_slide(%L::uuid, %L::uuid)', pg_temp.ctx('evB'), pg_temp.ctx('b0')), 'frank navigates erin event', 'event not found');
  perform pg_temp.expect_msg(format('select public.set_phase(%L::uuid, ''closed'')', pg_temp.ctx('evB')), 'frank closes erin slide', 'event not found');
  perform pg_temp.expect_msg('select * from public.blocked_terms', 'authenticated reads blocked_terms', 'permission denied for table blocked_terms');
end $$;
do $$ begin assert (select count(*) from public.participants) = 0 and (select count(*) from public.responses) = 0, 'frank cannot see erin participants or responses'; end $$;
reset role; set role anon;
do $$ begin
  perform pg_temp.expect_msg(format('select public.set_phase(%L::uuid, ''closed'')', pg_temp.ctx('evB')), 'anon set_phase', 'permission denied for function set_phase');
  perform pg_temp.expect_msg(format('select public.set_event_status(%L::uuid, ''ended'')', pg_temp.ctx('evB')), 'anon end event', 'permission denied for function set_event_status');
  perform pg_temp.expect_msg('select public.participant_from_token(''x'')', 'anon internal fn', 'permission denied for function participant_from_token');
  perform pg_temp.expect_msg('select public.contains_profanity(''x'')', 'anon profanity fn', 'permission denied for function contains_profanity');
  perform pg_temp.expect_msg('select * from public.join_failures', 'anon join_failures', 'permission denied for table join_failures');
  perform pg_temp.expect_msg('select * from public.blocked_terms', 'anon blocked_terms', 'permission denied for table blocked_terms');
  perform pg_temp.expect_msg('select * from public.responses', 'anon responses', 'permission denied for table responses');
end $$;

-- ===== PIN guessing is rate limited per client =====
do $$ declare i int; r jsonb; begin
  perform set_config('request.headers', '{"x-forwarded-for":"10.0.0.1, 172.16.0.5"}', true);
  for i in 1..30 loop assert public.check_pin('999999') ->> 'reason' = 'not_found', 'failure ' || i; end loop;
  r := public.check_pin('999999');
  assert r ->> 'reason' = 'too_many_attempts', 'blocked after 30 failures: ' || r::text;
  assert public.check_pin(pg_temp.ctx('pinB')) ->> 'reason' = 'too_many_attempts', 'a correct PIN is also refused while blocked';
  assert public.join_event(pg_temp.ctx('pinB'), 'x') ->> 'reason' = 'too_many_attempts', 'join refused while blocked';
  perform set_config('request.headers', '{"x-forwarded-for":"10.0.0.2"}', true);
  assert (public.check_pin(pg_temp.ctx('pinB')) ->> 'ok')::boolean, 'other clients are unaffected';
end $$;
reset role;
do $$ begin
  assert (select count(*) from public.join_failures where client = '10.0.0.1') = 30, 'failures recorded against the first forwarded address';
end $$;
\echo 'participants OK'
