-- Uploadable slide backgrounds.
--
--   * A public storage bucket `slide-backgrounds`: JPEG, PNG or WebP only, 5 MB at most. Public because the picture is
--     shown on the big screen and is not a secret; the file name is a random identifier that cannot be guessed.
--   * Signed-in presenters can add, list and delete files only inside their own folder (the first path segment must be
--     their user id). Anonymous users, and participants, cannot write anything.
--   * validate_slide_config now also accepts design.background = 'image' with design.image_path and design.dim.
--     The path must have exactly the shape `<user id>/<random id>.<jpg|png|webp>`: never an outside address.
--
-- Migrations 1 to 8 are untouched. validate_slide_config is replaced as a whole; every rule except the design block is
-- copied unchanged from migration 4. Keep it in step with src/lib/slideConfig.ts (parity test and
-- supabase/tests/background-cases.json).

-- ---------- storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('slide-backgrounds', 'slide-backgrounds', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create policy slide_backgrounds_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'slide-backgrounds' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy slide_backgrounds_select on storage.objects for select to authenticated
  using (bucket_id = 'slide-backgrounds' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy slide_backgrounds_delete on storage.objects for delete to authenticated
  using (bucket_id = 'slide-backgrounds' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------- slide config validation ----------
create or replace function public.validate_slide_config(p_type public.slide_type, c jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare n numeric; mn numeric; mx numeric; d jsonb;
begin
  if c ? 'design' then
    d := c -> 'design';
    if jsonb_typeof(d) <> 'object' then return 'design must be an object'; end if;
    if coalesce(d ->> 'background', 'navy') not in ('navy', 'violet', 'light', 'image') then
      return 'design.background must be navy, violet, light or image';
    end if;
    if d ? 'image_path' and (jsonb_typeof(d -> 'image_path') <> 'string'
       or (d ->> 'image_path') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$') then
      return 'design.image_path must be an image uploaded through the app';
    end if;
    if coalesce(d ->> 'background', 'navy') = 'image' and not (d ? 'image_path') then
      return 'design.background image needs an uploaded image';
    end if;
    if d ? 'dim' then
      n := public.jnum(d, 'dim');
      if n is null or n <> trunc(n) or n not between 0 and 80 then return 'design.dim must be a whole number from 0 to 80'; end if;
    end if;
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
