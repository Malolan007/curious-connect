-- Phase 4: Realtime hints, aggregated results, moderation.
--
-- Realtime design (checked against the Supabase docs, November 2026):
--   * Broadcast from the database with realtime.send(payload, event, topic, private).
--   * `event:{id}:state`     PUBLIC channel. Phones and the display listen. Payload holds nothing secret.
--   * `event:{id}:responses` PRIVATE channel. Only the event owner may listen (policy below). The payload is a
--                            tiny hint (slide id), never response content. Clients then call get_results().
--   * Broadcasts are hints, not data. Clients always re-read the database, and keep a fallback poll.
--   * A broadcast failure must never fail a vote or a slide change, so every send is wrapped.
--   * The public/private flag here must match `config.private` on the client channel.
--   * Leave the dashboard setting "private-only channels" OFF: phones use the public state channel.

create function public.broadcast_event_state() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform realtime.send(
      jsonb_build_object('status', new.status, 'slide_id', new.active_slide_id, 'phase', new.phase,
                         'phase_opened_at', new.phase_opened_at, 'server_now', now()),
      'state', 'event:' || new.id::text || ':state', false);
  exception when others then null;
  end;
  return null;
end $$;

create trigger events_broadcast_state
  after insert or update of status, active_slide_id, phase, phase_opened_at on public.events
  for each row execute function public.broadcast_event_state();

create function public.broadcast_response_hint() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform realtime.send(
      jsonb_build_object('slide_id', new.slide_id, 'kind', lower(tg_op)),
      'response', 'event:' || new.event_id::text || ':responses', true);
  exception when others then null;
  end;
  return null;
end $$;

create trigger responses_hint_insert after insert on public.responses
  for each row execute function public.broadcast_response_hint();
create trigger responses_hint_update after update of status, upvotes on public.responses
  for each row execute function public.broadcast_response_hint();

-- Only the event's owner (or an admin) may receive the private responses channel.
create policy "event owners receive response hints" on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and case
      when (select realtime.topic()) ~ '^event:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}:responses$'
        then public.owns_event(split_part((select realtime.topic()), ':', 2)::uuid)
      else false
    end);

-- ---------- aggregated results (owner only) ----------
create function public.get_results(p_event_id uuid, p_slide_id uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  e public.events; s public.slides; base jsonb; n_resp int; n_people int; data jsonb := null;
  opts int; items int; mn int; mx int;
begin
  if not public.owns_event(p_event_id) then raise exception 'event not found' using errcode = '42501'; end if;
  select * into e from public.events where id = p_event_id;
  base := jsonb_build_object(
    'server_now', now(), 'status', e.status, 'phase', e.phase, 'phase_opened_at', e.phase_opened_at,
    'joined', (select count(*) from public.participants where event_id = e.id),
    'connected', (select count(*) from public.participants where event_id = e.id and last_seen_at > now() - interval '60 seconds'));

  select * into s from public.slides where id = coalesce(p_slide_id, e.active_slide_id) and presentation_id = e.presentation_id;
  if s.id is null then
    return base || jsonb_build_object('slide_id', null, 'type', null, 'responses', 0, 'respondents', 0, 'data', null);
  end if;

  select count(*), count(distinct participant_id) into n_resp, n_people
    from public.responses where slide_id = s.id and status = 'visible';

  if s.type in ('poll', 'quiz') then
    opts := jsonb_array_length(s.config -> 'options');
    data := jsonb_build_object('counts', (
      select coalesce(jsonb_agg(coalesce(c.n, 0) order by g.i), '[]'::jsonb)
        from generate_series(0, opts - 1) g(i)
        left join (select (payload ->> 'option')::int as o, count(*) as n
                     from public.responses where slide_id = s.id and status = 'visible' group by 1) c on c.o = g.i));
    if s.type = 'quiz' then
      -- The correct answer leaves the database only after the presenter reveals it.
      data := data || jsonb_build_object('correct', case when e.phase = 'revealed'
        then (select (answer ->> 'correct')::int from public.slide_secrets where slide_id = s.id) end);
    end if;

  elsif s.type = 'multi_poll' then
    opts := jsonb_array_length(s.config -> 'options');
    data := jsonb_build_object('counts', (
      select coalesce(jsonb_agg(coalesce(c.n, 0) order by g.i), '[]'::jsonb)
        from generate_series(0, opts - 1) g(i)
        left join (select v::int as o, count(*) as n
                     from public.responses r, jsonb_array_elements_text(r.payload -> 'options') v
                    where r.slide_id = s.id and r.status = 'visible' group by 1) c on c.o = g.i));

  elsif s.type = 'word_cloud' then
    data := jsonb_build_object('words', (
      select coalesce(jsonb_agg(jsonb_build_object('text', w.label, 'count', w.c) order by w.c desc, w.normalized_text), '[]'::jsonb)
        from (select normalized_text, count(*) as c, (array_agg(payload ->> 'text' order by created_at))[1] as label
                from public.responses where slide_id = s.id and status = 'visible'
               group by normalized_text order by count(*) desc, normalized_text limit 80) w));

  elsif s.type = 'open_ended' then
    data := jsonb_build_object('items', (
      select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'text', x.payload ->> 'text', 'name', x.nm, 'at', x.created_at)
                                order by x.created_at desc), '[]'::jsonb)
        from (select r.id, r.payload, r.created_at,
                     case when coalesce((s.config ->> 'show_names')::boolean, false) then p.display_name end as nm
                from public.responses r join public.participants p on p.id = r.participant_id
               where r.slide_id = s.id and r.status = 'visible' order by r.created_at desc limit 50) x));

  elsif s.type = 'qa' then
    data := jsonb_build_object('items', (
      select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'text', x.payload ->> 'text', 'author', x.author,
                                                   'upvotes', x.upvotes, 'at', x.created_at)
                                order by x.upvotes desc, x.created_at), '[]'::jsonb)
        from (select r.id, r.payload, r.upvotes, r.created_at,
                     case when coalesce((r.payload ->> 'anonymous') = 'true', false) then null else p.display_name end as author
                from public.responses r join public.participants p on p.id = r.participant_id
               where r.slide_id = s.id and r.status = 'visible' order by r.upvotes desc, r.created_at limit 50) x));

  elsif s.type = 'scale' then
    mn := (s.config ->> 'min')::int; mx := (s.config ->> 'max')::int;
    data := jsonb_build_object(
      'min', mn, 'max', mx,
      'counts', (select coalesce(jsonb_agg(coalesce(c.n, 0) order by g.i), '[]'::jsonb)
                   from generate_series(mn, mx) g(i)
                   left join (select (payload ->> 'value')::int as v, count(*) as n
                                from public.responses where slide_id = s.id and status = 'visible' group by 1) c on c.v = g.i),
      'average', (select round(avg((payload ->> 'value')::numeric), 2)
                    from public.responses where slide_id = s.id and status = 'visible'));

  elsif s.type = 'ranking' then
    -- Borda count: an item in position p (1 = best) of n items earns n - p points.
    items := jsonb_array_length(s.config -> 'items');
    data := jsonb_build_object(
      'points', (select coalesce(jsonb_agg(coalesce(t.pts, 0) order by g.i), '[]'::jsonb)
                   from generate_series(0, items - 1) g(i)
                   left join (select v::int as idx, sum(items - o.pos) as pts
                                from public.responses r, jsonb_array_elements_text(r.payload -> 'order') with ordinality o(v, pos)
                               where r.slide_id = s.id and r.status = 'visible' group by 1) t on t.idx = g.i),
      'avg_position', (select coalesce(jsonb_agg(t.ap order by g.i), '[]'::jsonb)
                         from generate_series(0, items - 1) g(i)
                         left join (select v::int as idx, round(avg(o.pos), 2) as ap
                                      from public.responses r, jsonb_array_elements_text(r.payload -> 'order') with ordinality o(v, pos)
                                     where r.slide_id = s.id and r.status = 'visible' group by 1) t on t.idx = g.i));
  end if;

  return base || jsonb_build_object('slide_id', s.id, 'type', s.type, 'responses', n_resp, 'respondents', n_people, 'data', data);
end $$;

-- ---------- moderation (owner only) ----------
create function public.moderate_response(p_response_id uuid, p_status public.response_status) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.responses; t public.slide_type;
begin
  select * into r from public.responses where id = p_response_id;
  if r.id is null or not public.owns_event(r.event_id) then raise exception 'response not found' using errcode = '42501'; end if;
  select type into t from public.slides where id = r.slide_id;
  if t not in ('word_cloud', 'open_ended', 'qa') then
    raise exception 'Only words, answers and questions can be moderated' using errcode = 'P0001';
  end if;
  update public.responses set status = p_status where id = r.id;
end $$;

grant execute on function public.get_results(uuid, uuid), public.moderate_response(uuid, public.response_status)
  to authenticated;
