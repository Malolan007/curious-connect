-- Assertions are plain DO blocks: any failure aborts the run (ON_ERROR_STOP).
\set QUIET on
create or replace function pg_temp.expect_error(q text, label text, want text default null) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if want = 'perm' and sqlerrm not like 'permission denied%' then raise exception 'WRONG ERROR for %: got [%] %', label, sqlstate, sqlerrm; end if;
    raise notice 'blocked [%] %: %', sqlstate, label, sqlerrm; return; end;
  raise exception 'EXPECTED ERROR BUT SUCCEEDED: %', label;
end $$;
grant execute on function pg_temp.expect_error(text, text, text) to public;   -- test helper only

-- fixtures (as superuser)
insert into auth.users (id, email) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'alice@example.com'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'bob@example.com');
do $$ begin
  assert (select count(*) from public.profiles) = 2, 'profiles auto-created';
end $$;

-- Alice builds a presentation
set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
insert into public.presentations (id, owner_id, title) values
  ('11111111-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000001', 'Alice deck');
insert into public.slides (id, presentation_id, position, type, title, config) values
  ('22222222-0000-0000-0000-000000000001', '11111111-0000-0000-0000-000000000001', 0, 'word_cloud', 'First word?', '{"max_entries":3,"max_length":30}'),
  ('22222222-0000-0000-0000-000000000002', '11111111-0000-0000-0000-000000000001', 1, 'poll', 'Pick one', '{"options":["A","B"]}');
-- reorder inside one transaction (deferred unique constraint)
begin;
  update public.slides set position = 1 where id = '22222222-0000-0000-0000-000000000001';
  update public.slides set position = 0 where id = '22222222-0000-0000-0000-000000000002';
commit;
do $$ begin assert (select count(*) from public.presentations) = 1, 'alice sees her deck'; end $$;

-- Bob cannot see, edit, extend or launch Alice's deck
set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000002';
do $$ begin
  assert (select count(*) from public.presentations) = 0, 'bob sees nothing';
  assert (select count(*) from public.slides) = 0, 'bob sees no slides';
  perform pg_temp.expect_error($q$insert into public.slides (presentation_id, position, type) values ('11111111-0000-0000-0000-000000000001', 9, 'text')$q$, 'bob inserts slide into alice deck');
  perform pg_temp.expect_error($q$insert into public.presentations (owner_id, title) values ('aaaaaaaa-0000-0000-0000-000000000001', 'spoof')$q$, 'bob creates deck as alice');
  perform pg_temp.expect_error($q$select public.create_event('11111111-0000-0000-0000-000000000001')$q$, 'bob launches alice deck');
end $$;
do $$ declare n int; begin
  update public.presentations set title = 'hacked' where id = '11111111-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  assert n = 0, 'bob updated alice deck: ' || n;
  delete from public.presentations where id = '11111111-0000-0000-0000-000000000001';
  get diagnostics n = row_count;
  assert n = 0, 'bob deleted alice deck';
end $$;

-- Role escalation blocked
do $$ begin
  perform pg_temp.expect_error($q$update public.profiles set role = 'admin' where id = auth.uid()$q$, 'self-promote to admin');
  perform pg_temp.expect_error($q$update public.presentations set owner_id = auth.uid()$q$, 'change owner_id');
end $$;

-- Anonymous (participant) role has no table access at all
reset request.jwt.claim.sub; reset role; set role anon;
do $$ declare t text; begin
  foreach t in array array['profiles','presentations','slides','slide_secrets','events','event_settings',
                           'participants','responses','quiz_scores','qa_votes'] loop
    perform pg_temp.expect_error(format('select * from public.%I', t), 'anon reads ' || t, 'perm');
  end loop;
  perform pg_temp.expect_error($q$select public.create_event(gen_random_uuid())$q$, 'anon calls create_event', 'perm');
end $$;

-- Alice launches an event
reset role; set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$
declare ev uuid; pn text;
begin
  select event_id, pin into ev, pn from public.create_event('11111111-0000-0000-0000-000000000001');
  assert pn ~ '^[1-9][0-9]{5}$', 'six digit pin';
  assert (select count(*) from public.event_settings where event_id = ev) = 1, 'settings row created';
  assert (select status from public.events where id = ev) = 'lobby', 'starts in lobby';
  perform pg_temp.expect_error($q$select public.create_event('11111111-0000-0000-0000-000000000001')$q$, 'second open event for same deck');
  -- structure locked while event active
  perform pg_temp.expect_error($q$update public.slides set title = 'x' where position = 0$q$, 'edit slide during event');
  perform pg_temp.expect_error($q$delete from public.slides$q$, 'delete slide during event');
  -- Bob cannot change Alice's event status
end $$;

set request.jwt.claim.sub = 'bbbbbbbb-0000-0000-0000-000000000002';
do $$ begin
  perform pg_temp.expect_error(format($q$select public.set_event_status(%L, 'live')$q$, (select id from public.events limit 1)), 'bob sets status');
end $$;
reset role;

-- Constraints & duplicate prevention (as superuser, simulating the later RPC layer)
do $$
declare ev uuid := (select id from public.events limit 1);
        sc uuid := '22222222-0000-0000-0000-000000000001';  -- word cloud
        sp uuid := '22222222-0000-0000-0000-000000000002';  -- poll
        pa uuid; pb uuid;
begin
  insert into public.participants (event_id, token_hash) values (ev, 'h1') returning id into pa;
  insert into public.participants (event_id, token_hash) values (ev, 'h2') returning id into pb;
  -- word cloud allows many per participant
  insert into public.responses (event_id, slide_id, participant_id, payload) values (ev, sc, pa, '{"t":"ai"}'), (ev, sc, pa, '{"t":"robots"}');
  -- poll is single-submission: second insert must fail
  insert into public.responses (event_id, slide_id, participant_id, payload) values (ev, sp, pa, '{"o":[0]}');
  perform pg_temp.expect_error(format($q$insert into public.responses (event_id, slide_id, participant_id, payload) values (%L,%L,%L,'{"o":[1]}')$q$, ev, sp, pa), 'duplicate poll vote');
  insert into public.responses (event_id, slide_id, participant_id, payload) values (ev, sp, pb, '{"o":[1]}');
  -- oversize payload
  perform pg_temp.expect_error(format($q$insert into public.responses (event_id, slide_id, participant_id, payload) values (%L,%L,%L, jsonb_build_object('t', repeat('x', 3000)))$q$, ev, sc, pb), 'oversize payload');
  -- wrong-event participant / slide
  perform pg_temp.expect_error(format($q$insert into public.responses (event_id, slide_id, participant_id, payload) values (%L,%L,%L,'{}')$q$, ev, gen_random_uuid(), pb), 'unknown slide');
  -- bad PIN format
  perform pg_temp.expect_error($q$insert into public.events (presentation_id, owner_id, pin) values ('11111111-0000-0000-0000-000000000001','aaaaaaaa-0000-0000-0000-000000000001','12ab56')$q$, 'non numeric pin');
  -- ending the event releases the lock and the PIN
  perform set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-0000-0000-000000000001', true);
end $$;

set role authenticated; set request.jwt.claim.sub = 'aaaaaaaa-0000-0000-0000-000000000001';
do $$
declare ev uuid := (select id from public.events limit 1);
begin
  perform public.set_event_status(ev, 'live');
  assert (select status from public.events where id = ev) = 'live';
  perform public.set_event_status(ev, 'ended');
  assert (select ended_at from public.events where id = ev) is not null, 'ended_at set';
  perform pg_temp.expect_error(format($q$select public.set_event_status(%L, 'live')$q$, ev), 'reopen ended event');
  update public.slides set title = 'edited after end' where position = 0;     -- allowed again
  assert (select count(*) from public.responses where event_id = ev) = 4, 'alice reads responses of her event';
  assert (select count(*) from public.create_event('11111111-0000-0000-0000-000000000001')) = 1, 'can relaunch after end';
end $$;
reset role;
\echo 'rls_and_constraints OK'
