\set QUIET on
create or replace function pg_temp.expect_error(q text, label text, want text default null) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if want = 'perm' and sqlerrm not like 'permission denied%' then raise exception 'WRONG ERROR for %: got [%] %', label, sqlstate, sqlerrm; end if;
    if want is not null and want <> 'perm' and sqlstate <> want then raise exception 'WRONG ERROR for %: got [%] %', label, sqlstate, sqlerrm; end if;
    raise notice 'blocked [%] %: %', sqlstate, label, sqlerrm; return; end;
  raise exception 'EXPECTED ERROR BUT SUCCEEDED: %', label;
end $$;
grant execute on function pg_temp.expect_error(text, text, text) to public;   -- test helper only

insert into auth.users (id, email) values
  ('cccccccc-0000-0000-0000-000000000003', 'carol@example.com'),
  ('dddddddd-0000-0000-0000-000000000004', 'dave@example.com');

set role authenticated; set request.jwt.claim.sub = 'cccccccc-0000-0000-0000-000000000003';
insert into public.presentations (id, owner_id, title) values
  ('33333333-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000003', 'Carol deck');

do $$
declare pid uuid := '33333333-0000-0000-0000-000000000001';
        a uuid; b uuid; c uuid; d uuid; dup uuid; pres2 uuid; ev uuid;
begin
  -- add: append, then insert in the middle
  a := public.add_slide(pid, 'heading', 'Welcome', '{}');
  b := public.add_slide(pid, 'poll', 'Pick', '{"options":["A","B"]}');
  c := public.add_slide(pid, 'quiz', 'Quiz?', '{"options":["X","Y","Z"],"time_limit":20,"points":1000}');
  d := public.add_slide(pid, 'text', 'Mid', '{}', 1);
  assert (select array_agg(id order by position) from public.slides where presentation_id = pid) = array[a, d, b, c], 'insert at position shifts others';

  -- config validation
  perform pg_temp.expect_error(format($q$select public.add_slide(%L,'poll','bad','{"options":["only one"]}')$q$, pid), 'poll with one option', '23514');
  perform pg_temp.expect_error(format($q$select public.add_slide(%L,'scale','bad','{"min":5,"max":3}')$q$, pid), 'scale min>=max', '23514');
  perform pg_temp.expect_error(format($q$select public.add_slide(%L,'image','bad','{"url":"http://x.test/a.png"}')$q$, pid), 'non-https image', '23514');
  perform pg_temp.expect_error(format($q$select public.add_slide(%L,'quiz','bad','{"options":["a","b"],"time_limit":1,"points":10}')$q$, pid), 'quiz time too short', '23514');
  perform pg_temp.expect_error(format($q$select public.add_slide(%L,'word_cloud','bad','{"max_entries":0,"max_length":30}')$q$, pid), 'word cloud 0 entries', '23514');
  perform pg_temp.expect_error(format($q$select public.add_slide(%L,'heading','bad','{"design":{"background":"red"}}')$q$, pid), 'bad background', '23514');
  perform pg_temp.expect_error(format($q$select public.add_slide(%L,'multi_poll','bad','{"options":["a","b"],"max_choices":5}')$q$, pid), 'max_choices > options', '23514');

  -- launching blocked until the quiz has an answer
  perform pg_temp.expect_error(format($q$select public.create_event(%L)$q$, pid), 'launch quiz without answer', 'P0001');
  perform pg_temp.expect_error(format($q$select public.save_slide(%L,'quiz','Quiz?',%L::jsonb,'{"correct":3}')$q$, c, '{"options":["X","Y","Z"],"time_limit":20,"points":1000}'), 'correct answer out of range', '23514');
  perform public.save_slide(c, 'quiz', 'Quiz? edited', '{"options":["X","Y","Z"],"time_limit":20,"points":1000}', '{"correct":2}');
  assert (select answer ->> 'correct' from public.slide_secrets where slide_id = c) = '2', 'answer stored';
  assert (select title from public.slides where id = c) = 'Quiz? edited', 'title saved';

  -- duplicate slide copies the secret
  dup := public.duplicate_slide(c);
  assert (select position from public.slides where id = dup) = (select position from public.slides where id = c) + 1, 'duplicate placed after original';
  assert (select answer ->> 'correct' from public.slide_secrets where slide_id = dup) = '2', 'duplicate copied the answer';

  -- reorder: valid, then invalid lists
  perform public.reorder_slides(pid, array[c, dup, b, d, a]);
  assert (select array_agg(id order by position) from public.slides where presentation_id = pid) = array[c, dup, b, d, a], 'reordered';
  perform pg_temp.expect_error(format($q$select public.reorder_slides(%L, array[%L::uuid])$q$, pid, a), 'reorder with missing slides', 'P0001');
  perform pg_temp.expect_error(format($q$select public.reorder_slides(%L, array[%L::uuid,%L::uuid,%L::uuid,%L::uuid,%L::uuid])$q$, pid, a, a, b, c, d), 'reorder with duplicates', 'P0001');

  -- changing type away from quiz removes the secret
  perform public.save_slide(dup, 'poll', 'Now a poll', '{"options":["X","Y"]}');
  assert not exists (select 1 from public.slide_secrets where slide_id = dup), 'secret removed when type changes';

  -- delete renumbers
  perform public.delete_slide(b);
  assert (select array_agg(position order by position) from public.slides where presentation_id = pid) = array[0,1,2,3], 'positions compact after delete';

  -- duplicate presentation: independent copy with slides and secrets
  pres2 := public.duplicate_presentation(pid);
  assert (select count(*) from public.slides where presentation_id = pres2) = 4, 'copied slides';
  assert (select count(*) from public.slide_secrets sc join public.slides s on s.id = sc.slide_id where s.presentation_id = pres2) = 1, 'copied secrets';
  assert (select title from public.presentations where id = pres2) = 'Copy of Carol deck', 'copy title';
  assert (select array_agg(type order by position) from public.slides where presentation_id = pres2)
       = (select array_agg(type order by position) from public.slides where presentation_id = pid), 'same order and types';

  -- launch works now; slide operations then lock
  select event_id into ev from public.create_event(pid);
  perform pg_temp.expect_error(format($q$select public.add_slide(%L,'heading','x','{}')$q$, pid), 'add slide during event', 'P0001');
  perform pg_temp.expect_error(format($q$select public.reorder_slides(%L, array[%L::uuid,%L::uuid,%L::uuid,%L::uuid])$q$, pid, a, c, dup, d), 'reorder during event', 'P0001');
  perform pg_temp.expect_error(format($q$select public.delete_slide(%L)$q$, a), 'delete during event', 'P0001');
  perform pg_temp.expect_error(format($q$select public.save_slide(%L,'heading','x','{}')$q$, a), 'save during event', 'P0001');
  -- the copy is unaffected
  perform public.add_slide(pres2, 'heading', 'Copy edit ok', '{}');
end $$;

-- Dave cannot use any of Carol's slides or presentations
set request.jwt.claim.sub = 'dddddddd-0000-0000-0000-000000000004';
do $$
declare s uuid; begin
  select id into s from public.slides limit 1;
  assert s is null, 'dave sees no slides';
  perform pg_temp.expect_error($q$select public.add_slide('33333333-0000-0000-0000-000000000001','heading','x','{}')$q$, 'dave adds slide', '42501');
  perform pg_temp.expect_error($q$select public.duplicate_presentation('33333333-0000-0000-0000-000000000001')$q$, 'dave duplicates carol deck', '42501');
  perform pg_temp.expect_error($q$select public.reorder_slides('33333333-0000-0000-0000-000000000001', array[]::uuid[])$q$, 'dave reorders', '42501');
end $$;
reset role;
-- anon cannot execute builder functions
set role anon;
do $$ begin
  perform pg_temp.expect_error($q$select public.add_slide(gen_random_uuid(),'heading','x','{}')$q$, 'anon add_slide', 'perm');
  perform pg_temp.expect_error($q$select public.save_slide(gen_random_uuid(),'heading','x','{}')$q$, 'anon save_slide', 'perm');
  perform pg_temp.expect_error($q$select public.validate_slide_config('poll','{}')$q$, 'anon validate fn', 'perm');
end $$;
reset role;
\echo 'builder OK'
