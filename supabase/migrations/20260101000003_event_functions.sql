-- Presenter functions. Every function re-checks ownership; none trust client-supplied roles.

create function public.generate_event_pin() returns text
language plpgsql volatile set search_path = '' as $$
declare candidate text;
begin
  for i in 1..30 loop
    candidate := (100000 + floor(random() * 900000))::int::text;
    if not exists (select 1 from public.events where pin = candidate and status <> 'ended') then
      return candidate;
    end if;
  end loop;
  raise exception 'could not allocate a free PIN, try again';
end $$;

create function public.create_event(p_presentation_id uuid)
returns table (event_id uuid, pin text)
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  new_id uuid;
  new_pin text;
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

  for i in 1..5 loop
    begin
      new_pin := public.generate_event_pin();
      insert into public.events (presentation_id, owner_id, pin)
      values (p_presentation_id, uid, new_pin) returning id into new_id;
      exit;
    exception when unique_violation then
      if i = 5 then raise; end if;   -- PIN race: retry with a fresh PIN
    end;
  end loop;

  insert into public.event_settings (event_id) values (new_id);
  return query select new_id, new_pin;
end $$;

create function public.set_event_status(p_event_id uuid, p_status public.event_status)
returns void
language plpgsql security definer set search_path = '' as $$
declare cur public.event_status;
begin
  if not public.owns_event(p_event_id) then
    raise exception 'event not found' using errcode = '42501';
  end if;
  select status into cur from public.events where id = p_event_id for update;
  if cur = 'ended' then raise exception 'event has ended' using errcode = 'P0001'; end if;

  update public.events
     set status = p_status,
         ended_at = case when p_status = 'ended' then now() else ended_at end,
         phase = case when p_status = 'ended' then 'closed' else phase end
   where id = p_event_id;
end $$;

grant execute on function public.create_event(uuid), public.set_event_status(uuid, public.event_status)
  to authenticated;
-- generate_event_pin stays internal (no grant).
