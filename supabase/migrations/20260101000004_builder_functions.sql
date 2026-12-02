-- Phase 2: presentation builder. Slide config validation and atomic slide operations.

-- ---------- config validation (returns an error message, or null when valid) ----------
create function public.jnum(c jsonb, k text) returns numeric
language sql immutable set search_path = '' as
$$ select case when jsonb_typeof(c -> k) = 'number' then (c ->> k)::numeric end $$;

create function public.valid_string_list(arr jsonb, lo int, hi int) returns boolean
language sql immutable set search_path = '' as $$
  select jsonb_typeof(arr) = 'array'
     and jsonb_array_length(arr) between lo and hi
     and not exists (
       select 1 from jsonb_array_elements(arr) as e(v)
       where jsonb_typeof(e.v) <> 'string' or char_length(btrim(e.v #>> '{}')) not between 1 and 120);
$$;

create function public.validate_slide_config(p_type public.slide_type, c jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare n numeric; mn numeric; mx numeric;
begin
  if c ? 'design' and (jsonb_typeof(c -> 'design') <> 'object'
     or coalesce(c #>> '{design,background}', 'navy') not in ('navy', 'violet', 'light')) then
    return 'design.background must be navy, violet or light';
  end if;

  if p_type in ('poll', 'multi_poll', 'quiz') then
    if not public.valid_string_list(c -> 'options', 2, 10) then
      return 'between 2 and 10 options are required, each 1 to 120 characters';
    end if;
  end if;

  if p_type = 'multi_poll' and jsonb_typeof(c -> 'max_choices') = 'number' then
    n := public.jnum(c, 'max_choices');
    if n <> trunc(n) or n < 1 or n > jsonb_array_length(c -> 'options') then
      return 'max_choices must be between 1 and the number of options';
    end if;
  end if;

  if p_type = 'quiz' then
    n := public.jnum(c, 'time_limit');
    if n is null or n <> trunc(n) or n not between 5 and 300 then return 'time_limit must be 5 to 300 seconds'; end if;
    n := public.jnum(c, 'points');
    if n is null or n <> trunc(n) or n not between 0 and 10000 then return 'points must be 0 to 10000'; end if;
  end if;

  if p_type = 'ranking' and not public.valid_string_list(c -> 'items', 2, 10) then
    return 'between 2 and 10 items are required, each 1 to 120 characters';
  end if;

  if p_type = 'scale' then
    mn := public.jnum(c, 'min'); mx := public.jnum(c, 'max');
    if mn is null or mx is null or mn <> trunc(mn) or mx <> trunc(mx)
       or mn < 0 or mx > 10 or mx <= mn then
      return 'scale needs whole numbers with 0 <= min < max <= 10';
    end if;
  end if;

  if p_type = 'word_cloud' then
    n := public.jnum(c, 'max_entries');
    if n is null or n <> trunc(n) or n not between 1 and 10 then return 'max_entries must be 1 to 10'; end if;
    n := public.jnum(c, 'max_length');
    if n is null or n <> trunc(n) or n not between 5 and 100 then return 'max_length must be 5 to 100'; end if;
  end if;

  if p_type = 'open_ended' then
    n := public.jnum(c, 'max_length');
    if n is null or n <> trunc(n) or n not between 10 and 1000 then return 'max_length must be 10 to 1000'; end if;
    n := public.jnum(c, 'max_entries');
    if n is null or n <> trunc(n) or n not between 1 and 20 then return 'max_entries must be 1 to 20'; end if;
  end if;

  if p_type = 'qa' then
    n := public.jnum(c, 'max_length');
    if n is null or n <> trunc(n) or n not between 20 and 500 then return 'max_length must be 20 to 500'; end if;
  end if;

  if p_type = 'image' and btrim(coalesce(c ->> 'url', '')) <> ''
     and (btrim(c ->> 'url') !~ '^https://[^[:space:]]+$' or char_length(btrim(c ->> 'url')) > 1000) then
    return 'image url must start with https://';
  end if;
  if p_type in ('poll', 'multi_poll', 'quiz') and btrim(coalesce(c ->> 'image_url', '')) <> ''
     and (btrim(c ->> 'image_url') !~ '^https://[^[:space:]]+$' or char_length(btrim(c ->> 'image_url')) > 1000) then
    return 'image url must start with https://';
  end if;
  return null;
end $$;

create function public.slides_validate() returns trigger
language plpgsql security definer set search_path = '' as $$
declare msg text := public.validate_slide_config(new.type, new.config);
begin
  if msg is not null then raise exception 'invalid slide: %', msg using errcode = '23514'; end if;
  return new;
end $$;

create trigger slides_validate_trg
  before insert or update of type, config on public.slides
  for each row execute function public.slides_validate();

-- ---------- slide operations ----------
create function public.add_slide(
  p_presentation_id uuid, p_type public.slide_type, p_title text, p_config jsonb, p_position int default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cnt int; pos int; new_id uuid;
begin
  if not public.owns_presentation(p_presentation_id) then
    raise exception 'presentation not found' using errcode = '42501';
  end if;
  select count(*) into cnt from public.slides where presentation_id = p_presentation_id;
  if cnt >= 60 then raise exception 'a presentation can have at most 60 slides' using errcode = 'P0001'; end if;
  pos := least(greatest(coalesce(p_position, cnt), 0), cnt);
  update public.slides set position = position + 1 where presentation_id = p_presentation_id and position >= pos;
  insert into public.slides (presentation_id, position, type, title, config)
  values (p_presentation_id, pos, p_type, coalesce(p_title, ''), coalesce(p_config, '{}'::jsonb))
  returning id into new_id;
  return new_id;
end $$;

create function public.delete_slide(p_slide_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare pid uuid;
begin
  select presentation_id into pid from public.slides where id = p_slide_id;
  if pid is null or not public.owns_presentation(pid) then
    raise exception 'slide not found' using errcode = '42501';
  end if;
  delete from public.slides where id = p_slide_id;
  update public.slides s set position = r.rn - 1
    from (select id, row_number() over (order by position) as rn from public.slides where presentation_id = pid) r
   where s.id = r.id and s.position <> r.rn - 1;
end $$;

create function public.reorder_slides(p_presentation_id uuid, p_slide_ids uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.owns_presentation(p_presentation_id) then
    raise exception 'presentation not found' using errcode = '42501';
  end if;
  if (select count(distinct x) from unnest(p_slide_ids) x) <> coalesce(array_length(p_slide_ids, 1), 0)
     or (select array_agg(id order by id) from public.slides where presentation_id = p_presentation_id)
        is distinct from (select array_agg(x order by x) from unnest(p_slide_ids) x) then
    raise exception 'slide list does not match this presentation' using errcode = 'P0001';
  end if;
  update public.slides s set position = o.ord - 1
    from unnest(p_slide_ids) with ordinality as o(id, ord)
   where s.id = o.id and s.presentation_id = p_presentation_id;
end $$;

create function public.duplicate_slide(p_slide_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare src public.slides; new_id uuid; cnt int;
begin
  select * into src from public.slides where id = p_slide_id;
  if src.id is null or not public.owns_presentation(src.presentation_id) then
    raise exception 'slide not found' using errcode = '42501';
  end if;
  select count(*) into cnt from public.slides where presentation_id = src.presentation_id;
  if cnt >= 60 then raise exception 'a presentation can have at most 60 slides' using errcode = 'P0001'; end if;
  update public.slides set position = position + 1
   where presentation_id = src.presentation_id and position > src.position;
  insert into public.slides (presentation_id, position, type, title, config)
  values (src.presentation_id, src.position + 1, src.type, src.title, src.config)
  returning id into new_id;
  insert into public.slide_secrets (slide_id, answer)
    select new_id, answer from public.slide_secrets where slide_id = p_slide_id;
  return new_id;
end $$;

-- Saves slide content (and the quiz answer) in one transaction.
create function public.save_slide(
  p_slide_id uuid, p_type public.slide_type, p_title text, p_config jsonb, p_answer jsonb default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare pid uuid; correct numeric; opts int;
begin
  select presentation_id into pid from public.slides where id = p_slide_id;
  if pid is null or not public.owns_presentation(pid) then
    raise exception 'slide not found' using errcode = '42501';
  end if;
  update public.slides set type = p_type, title = coalesce(p_title, ''), config = p_config where id = p_slide_id;

  if p_type <> 'quiz' then
    delete from public.slide_secrets where slide_id = p_slide_id;
  elsif p_answer is not null then
    correct := public.jnum(p_answer, 'correct');
    opts := jsonb_array_length(p_config -> 'options');
    if correct is null or correct <> trunc(correct) or correct < 0 or correct >= opts then
      raise exception 'invalid slide: the correct answer must be one of the options' using errcode = '23514';
    end if;
    insert into public.slide_secrets (slide_id, answer) values (p_slide_id, jsonb_build_object('correct', correct::int))
    on conflict (slide_id) do update set answer = excluded.answer;
  end if;
end $$;

create function public.duplicate_presentation(p_presentation_id uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare src public.presentations; v_new uuid;
begin
  if auth.uid() is null then raise exception 'authentication required' using errcode = '28000'; end if;
  select * into src from public.presentations where id = p_presentation_id;
  if src.id is null or not public.owns_presentation(p_presentation_id) then
    raise exception 'presentation not found' using errcode = '42501';
  end if;
  insert into public.presentations (owner_id, title, description, theme)
  values (auth.uid(), left('Copy of ' || src.title, 120), src.description, src.theme)
  returning id into v_new;

  with map as (select id as old_id, gen_random_uuid() as nid from public.slides where presentation_id = p_presentation_id),
  ins as (
    insert into public.slides (id, presentation_id, position, type, title, config)
    select m.nid, v_new, s.position, s.type, s.title, s.config
      from public.slides s join map m on m.old_id = s.id
    returning id
  )
  insert into public.slide_secrets (slide_id, answer)
    select m.nid, sc.answer from public.slide_secrets sc join map m on m.old_id = sc.slide_id;
  return v_new;
end $$;

-- Launching now also checks that every quiz question has a valid correct answer.
create or replace function public.create_event(p_presentation_id uuid)
returns table (event_id uuid, pin text)
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  new_id uuid;
  new_pin text;
  bad_quiz text;
begin
  if uid is null then raise exception 'authentication required' using errcode = '28000'; end if;
  if not public.owns_presentation(p_presentation_id) then
    raise exception 'presentation not found' using errcode = '42501';
  end if;
  if not exists (select 1 from public.slides where presentation_id = p_presentation_id) then
    raise exception 'add at least one slide before launching' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.events where presentation_id = p_presentation_id and status <> 'ended') then
    raise exception 'this presentation already has an event in progress' using errcode = 'P0001';
  end if;

  select coalesce(nullif(s.title, ''), 'Untitled quiz') into bad_quiz
    from public.slides s
    left join public.slide_secrets sc on sc.slide_id = s.id
   where s.presentation_id = p_presentation_id and s.type = 'quiz'
     and (public.jnum(sc.answer, 'correct') is null
          or public.jnum(sc.answer, 'correct') >= jsonb_array_length(s.config -> 'options'))
   order by s.position limit 1;
  if bad_quiz is not null then
    raise exception 'quiz "%" needs a correct answer before launching', bad_quiz using errcode = 'P0001';
  end if;

  for i in 1..5 loop
    begin
      new_pin := public.generate_event_pin();
      insert into public.events (presentation_id, owner_id, pin)
      values (p_presentation_id, uid, new_pin) returning id into new_id;
      exit;
    exception when unique_violation then
      if i = 5 then raise; end if;
    end;
  end loop;

  insert into public.event_settings (event_id) values (new_id);
  return query select new_id, new_pin;
end $$;

grant execute on function
  public.add_slide(uuid, public.slide_type, text, jsonb, int),
  public.delete_slide(uuid),
  public.reorder_slides(uuid, uuid[]),
  public.duplicate_slide(uuid),
  public.save_slide(uuid, public.slide_type, text, jsonb, jsonb),
  public.duplicate_presentation(uuid),
  public.create_event(uuid)
to authenticated;
-- validate_slide_config, jnum, valid_string_list stay internal (called only by triggers/definer functions).
