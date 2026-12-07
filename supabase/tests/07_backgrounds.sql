\set QUIET on
-- Uploadable slide backgrounds: the storage policies and the design rules in validate_slide_config.
-- The case list in background-cases.json is checked against the database by demo/sql-tests.mjs and the parity script.
create function pg_temp.expect_state(q text, label text, want text) returns void language plpgsql as $$
begin
  begin execute q; exception when others then
    if sqlstate <> want then raise exception 'WRONG ERROR for %: expected % got % %', label, want, sqlstate, sqlerrm; end if;
    return;
  end;
  raise exception 'EXPECTED ERROR BUT SUCCEEDED: %', label;
end $$;
grant execute on function pg_temp.expect_state(text, text, text) to public;

insert into auth.users (id, email) values
  ('a1a1a1a1-0000-0000-0000-00000000a001', 'gina@example.com'),
  ('b2b2b2b2-0000-0000-0000-00000000b002', 'hank@example.com');

-- ===== the bucket =====
do $$ declare b storage.buckets; begin
  select * into b from storage.buckets where id = 'slide-backgrounds';
  assert b.id is not null, 'bucket exists';
  assert b.public, 'bucket is public (the big screen shows the picture)';
  assert b.file_size_limit = 5242880, 'five megabyte limit: ' || b.file_size_limit;
  assert b.allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'], 'only jpeg, png and webp: ' || b.allowed_mime_types::text;
end $$;

-- ===== who may write files =====
set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
insert into storage.objects (bucket_id, name, owner) values
  ('slide-backgrounds', 'a1a1a1a1-0000-0000-0000-00000000a001/3f2a9c1e-5b7d-4e86-9a10-c2d4e6f80a12.jpg', 'a1a1a1a1-0000-0000-0000-00000000a001');
select pg_temp.expect_state($q$insert into storage.objects (bucket_id, name) values ('slide-backgrounds', 'b2b2b2b2-0000-0000-0000-00000000b002/3f2a9c1e-5b7d-4e86-9a10-c2d4e6f80a13.jpg')$q$,
  'cannot write into another presenter''s folder', '42501');
select pg_temp.expect_state($q$insert into storage.objects (bucket_id, name) values ('slide-backgrounds', 'loose-file.jpg')$q$,
  'cannot write outside any user folder', '42501');
select pg_temp.expect_state($q$insert into storage.objects (bucket_id, name) values ('other-bucket', 'a1a1a1a1-0000-0000-0000-00000000a001/x.jpg')$q$,
  'the policy does not open other buckets', '42501');   -- refused by row level security before any bucket lookup
do $$ begin
  assert (select count(*) from storage.objects where bucket_id = 'slide-backgrounds') = 1, 'owner sees their own file';
end $$;
reset role;

-- another presenter sees none of it, and cannot delete it
set role authenticated; set request.jwt.claim.sub = 'b2b2b2b2-0000-0000-0000-00000000b002';
do $$ declare gone int; begin
  assert (select count(*) from storage.objects where bucket_id = 'slide-backgrounds') = 0, 'another presenter cannot list the file';
  delete from storage.objects where bucket_id = 'slide-backgrounds';
  get diagnostics gone = row_count;
  assert gone = 0, 'another presenter cannot delete the file';
end $$;
reset role;
do $$ begin assert (select count(*) from storage.objects) = 1, 'the file survived'; end $$;

-- the owner can delete their own file
set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
do $$ declare gone int; begin
  delete from storage.objects where bucket_id = 'slide-backgrounds';
  get diagnostics gone = row_count;
  assert gone = 1, 'owner can delete their own file';
end $$;
reset role;

-- participants and signed-out visitors cannot write at all
set role anon;
select pg_temp.expect_state($q$insert into storage.objects (bucket_id, name) values ('slide-backgrounds', 'a1a1a1a1-0000-0000-0000-00000000a001/3f2a9c1e-5b7d-4e86-9a10-c2d4e6f80a12.jpg')$q$,
  'anonymous cannot upload', '42501');
reset role;

-- ===== a slide can carry the picture =====
set role authenticated; set request.jwt.claim.sub = 'a1a1a1a1-0000-0000-0000-00000000a001';
insert into public.presentations (id, owner_id, title) values ('c3c3c3c3-0000-0000-0000-00000000c001', 'a1a1a1a1-0000-0000-0000-00000000a001', 'Backgrounds');
do $$ declare s uuid; dup uuid; begin
  s := public.add_slide('c3c3c3c3-0000-0000-0000-00000000c001', 'heading', 'Welcome', '{"subtitle":"","design":{"background":"navy"}}');
  perform public.save_slide(s, 'heading', 'Welcome', '{"subtitle":"","design":{"background":"image","image_path":"a1a1a1a1-0000-0000-0000-00000000a001/3f2a9c1e-5b7d-4e86-9a10-c2d4e6f80a12.jpg","dim":45}}', null);
  assert (select config #>> '{design,background}' from public.slides where id = s) = 'image', 'the slide stores an image background';
  assert (select (config #>> '{design,dim}')::int from public.slides where id = s) = 45, 'and its darkening';
  -- duplicating keeps the same picture reference
  dup := public.duplicate_slide(s);   -- called on its own: a query cannot see a row inserted by a function it is calling
  assert (select config #>> '{design,image_path}' from public.slides where id = dup) like '%/3f2a9c1e-5b7d-4e86-9a10-c2d4e6f80a12.jpg', 'a duplicate keeps the picture';
end $$;
select pg_temp.expect_state($q$select public.save_slide((select id from public.slides limit 1), 'heading', 'x', '{"subtitle":"","design":{"background":"image"}}', null)$q$,
  'image background without a picture is refused by the trigger', '23514');
select pg_temp.expect_state($q$select public.save_slide((select id from public.slides limit 1), 'heading', 'x', '{"subtitle":"","design":{"background":"image","image_path":"https://evil.example/x.jpg"}}', null)$q$,
  'an outside web address is refused by the trigger', '23514');
reset role;

\echo 07_backgrounds: ok
