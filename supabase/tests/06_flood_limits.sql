\set QUIET on
-- Phase 6: vote flooding limit. NOTE: written without being run (no local PostgreSQL where this was authored).
create table public.test_ctx6 (k text primary key, v text);
grant all on public.test_ctx6 to public;
create function pg_temp.expect_msg(q text, label text, msg text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlerrm <> msg then raise exception 'WRONG ERROR for %: expected [%] got [%] %', label, msg, sqlstate, sqlerrm; end if;
    return;
  end;
  raise exception 'EXPECTED ERROR BUT SUCCEEDED: %', label;
end $$;
create function pg_temp.ctx(k text) returns text language sql as $$ select v from public.test_ctx6 where test_ctx6.k = ctx.k $$;
create function pg_temp.join_as(pin text, nm text, key text) returns void language plpgsql as $$
declare r jsonb := public.join_event(pin, nm);
begin
  assert (r ->> 'ok')::boolean, 'join failed: ' || r::text;
  insert into public.test_ctx6 values (key, r ->> 'token');
end $$;
-- every author posts five questions; ages them so the per-participant submission burst limit never interferes
create function pg_temp.ask(author text, n int) returns void language plpgsql as $$
begin
  for i in 1..n loop
    perform public.submit_response(pg_temp.ctx(author), pg_temp.ctx('qa')::uuid,
      jsonb_build_object('text', author || ' question ' || i, 'anonymous', false));
  end loop;
end $$;
-- Tests run as anon, which (correctly) cannot read tables. These look rows up as the definer (the superuser that created them).
create function pg_temp.qid(n int) returns uuid language sql security definer as $$
  select id from (select id, row_number() over (order by created_at, id) rn from public.responses
                   where slide_id = pg_temp.ctx('qa')::uuid) x where rn = n $$;
create function pg_temp.qid_of(nm text) returns uuid language sql security definer as $$
  select r.id from public.responses r join public.participants p on p.id = r.participant_id
   where p.display_name = nm and r.slide_id = pg_temp.ctx('qa')::uuid order by r.created_at, r.id limit 1 $$;
grant execute on function pg_temp.expect_msg(text,text,text), pg_temp.ctx(text), pg_temp.join_as(text,text,text), pg_temp.ask(text,int),
  pg_temp.qid(int), pg_temp.qid_of(text) to public;

insert into auth.users (id, email) values ('a1a1a1a1-0000-0000-0000-00000000a001', 'gina@example.com');

set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
insert into public.presentations (id, owner_id, title) values
  ('c3c3c3c3-0000-0000-0000-00000000c001', 'a1a1a1a1-0000-0000-0000-00000000a001', 'Votes deck');
do $$
declare a uuid := 'c3c3c3c3-0000-0000-0000-00000000c001'; q uuid; ev uuid; pn text;
begin
  q := public.add_slide(a, 'qa', 'Questions', '{"max_length":100,"allow_anonymous":true}');
  insert into public.test_ctx6 values ('qa', q::text);
  select event_id, pin into ev, pn from public.create_event(a);
  insert into public.test_ctx6 values ('ev', ev::text), ('pin', pn);
  perform public.set_event_status(ev, 'live');
end $$;
reset role;

set role anon;
do $$ begin
  perform pg_temp.join_as(pg_temp.ctx('pin'), 'A1', 'a1'); perform pg_temp.join_as(pg_temp.ctx('pin'), 'A2', 'a2');
  perform pg_temp.join_as(pg_temp.ctx('pin'), 'A3', 'a3'); perform pg_temp.join_as(pg_temp.ctx('pin'), 'A4', 'a4');
  perform pg_temp.join_as(pg_temp.ctx('pin'), 'A5', 'a5'); perform pg_temp.join_as(pg_temp.ctx('pin'), 'Voter', 'v');
end $$;
select pg_temp.ask('a1', 5); select pg_temp.ask('a2', 5); select pg_temp.ask('a3', 5); select pg_temp.ask('a4', 5); select pg_temp.ask('a5', 5);
reset role;

do $$ begin assert (select count(*) from public.responses where slide_id = pg_temp.ctx('qa')::uuid) = 25, 'twenty-five questions exist'; end $$;

-- the voter casts 20 votes quickly, then is told to slow down
set role anon;
do $$
declare i int;
begin
  for i in 1..20 loop perform public.vote_question(pg_temp.ctx('v'), pg_temp.qid(i)); end loop;
  begin
    perform public.vote_question(pg_temp.ctx('v'), pg_temp.qid(21));
    raise exception 'EXPECTED rate_limited on the 21st vote';
  exception when others then
    if sqlerrm <> 'rate_limited' then raise; end if;
  end;
end $$;
reset role;

do $$ begin
  assert (select count(*) from public.qa_votes where participant_id = (select id from public.participants where display_name = 'Voter')) = 20, 'the rejected vote was not stored';
  assert (select sum(upvotes) from public.responses where slide_id = pg_temp.ctx('qa')::uuid) = 20, 'upvote totals match the stored votes';
end $$;

-- a different participant is not affected by the voter's limit
set role anon;
do $$ begin
  perform public.vote_question(pg_temp.ctx('a2'), pg_temp.qid_of('A1'));
end $$;
reset role;

-- once the window has passed the voter may vote again
update public.qa_votes set created_at = created_at - interval '1 minute';
set role anon;
do $$ begin
  perform public.vote_question(pg_temp.ctx('v'), pg_temp.qid(21));
end $$;
reset role;

-- unchanged behaviour: duplicate votes and own questions are still refused
set role anon;
select pg_temp.expect_msg($q$select public.vote_question(pg_temp.ctx('v'), pg_temp.qid(1))$q$, 'duplicate vote', 'already_voted');
select pg_temp.expect_msg($q$select public.vote_question(pg_temp.ctx('a1'), pg_temp.qid_of('A1'))$q$, 'own question', 'own_question');
reset role;

\echo 06_flood_limits: ok
