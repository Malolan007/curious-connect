-- Phase 3: participant join, session and submissions; minimal presenter controls.
-- Participants have no auth user. They hold a random token; only its SHA-256 hash is stored.
-- Every participant-facing function is SECURITY DEFINER and re-validates everything server-side.

alter table public.event_settings drop column max_text_length, drop column max_per_participant;
alter table public.event_settings add column max_participants integer not null default 200
  check (max_participants between 1 and 1000);

-- ---------- abuse controls ----------
create table public.blocked_terms (term text primary key check (term ~ '^[a-z0-9]{2,30}$'));
alter table public.blocked_terms enable row level security;      -- no policies, no grants: internal only
-- Starter list of common profanity. It is deliberately basic (whole words only, no obfuscation
-- detection). Extend it from the SQL editor: insert into public.blocked_terms values ('word');
insert into public.blocked_terms (term) values
  ('fuck'), ('fucking'), ('fucker'), ('shit'), ('shitty'), ('bitch'), ('asshole'), ('bastard'),
  ('cunt'), ('dick'), ('dickhead'), ('piss'), ('slut'), ('whore'), ('bollocks'), ('wanker')
on conflict do nothing;

create table public.join_failures (
  id         bigint generated always as identity primary key,
  client     text not null,
  created_at timestamptz not null default now()
);
create index join_failures_client_idx on public.join_failures (client, created_at desc);
create index join_failures_created_idx on public.join_failures (created_at);
alter table public.join_failures enable row level security;

create index responses_participant_recent_idx on public.responses (participant_id, created_at desc);

-- ---------- internal helpers ----------
create function public.client_key() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    nullif(btrim(split_part(coalesce(nullif(current_setting('request.headers', true), '')::jsonb ->> 'x-forwarded-for', ''), ',', 1)), ''),
    'unknown');
$$;

create function public.clean_text(txt text) returns text
language sql immutable set search_path = '' as $$
  select btrim(regexp_replace(regexp_replace(coalesce(txt, ''), '[[:cntrl:]]+', ' ', 'g'), '\s+', ' ', 'g'));
$$;

create function public.contains_profanity(txt text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.blocked_terms t
     where regexp_replace(lower(coalesce(txt, '')), '[^a-z0-9]+', ' ', 'g') ~ ('\m' || t.term || '\M'));
$$;

-- whole number inside a sane range, else null
create function public.jint(j jsonb) returns integer
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(j) = 'number' and (j #>> '{}')::numeric = trunc((j #>> '{}')::numeric)
               and abs((j #>> '{}')::numeric) < 1000000 then (j #>> '{}')::integer end;
$$;

create function public.participant_from_token(p_token text) returns public.participants
language plpgsql stable security definer set search_path = '' as $$
declare p public.participants;
begin
  if p_token is null or char_length(p_token) not between 20 and 100 then
    raise exception 'session_not_found' using errcode = 'P0002';
  end if;
  select * into p from public.participants
   where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex');
  if p.id is null then raise exception 'session_not_found' using errcode = 'P0002'; end if;
  return p;
end $$;

create function public.too_many_failures() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) >= 30 from public.join_failures
   where client = public.client_key() and created_at > now() - interval '10 minutes';
$$;

create function public.note_join_failure() returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.join_failures (client) values (public.client_key());
  delete from public.join_failures where created_at < now() - interval '1 hour';
end $$;

-- ---------- joining ----------
-- Expected failures are returned (not raised) so the failure record is kept.
create function public.check_pin(p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e public.events; allow boolean;
begin
  if public.too_many_failures() then return jsonb_build_object('ok', false, 'reason', 'too_many_attempts'); end if;
  if p_pin is null or p_pin !~ '^[1-9][0-9]{5}$' then return jsonb_build_object('ok', false, 'reason', 'invalid_pin'); end if;
  select * into e from public.events where pin = p_pin and status <> 'ended';
  if e.id is null then
    perform public.note_join_failure();
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  select allow_names into allow from public.event_settings where event_id = e.id;
  return jsonb_build_object('ok', true, 'allow_names', coalesce(allow, true));
end $$;

create function public.join_event(p_pin text, p_name text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare e public.events; es public.event_settings; nm text; tok text; pid uuid;
begin
  if public.too_many_failures() then return jsonb_build_object('ok', false, 'reason', 'too_many_attempts'); end if;
  if p_pin is null or p_pin !~ '^[1-9][0-9]{5}$' then return jsonb_build_object('ok', false, 'reason', 'invalid_pin'); end if;
  select * into e from public.events where pin = p_pin and status <> 'ended';
  if e.id is null then
    perform public.note_join_failure();
    return jsonb_build_object('ok', false, 'reason', 'not_found');
  end if;
  select * into es from public.event_settings where event_id = e.id;

  nm := public.clean_text(p_name);
  if not es.allow_names then nm := ''; end if;
  if char_length(nm) > 40 then return jsonb_build_object('ok', false, 'reason', 'name_too_long'); end if;
  if nm <> '' and es.profanity_filter and public.contains_profanity(nm) then
    return jsonb_build_object('ok', false, 'reason', 'name_not_allowed');
  end if;

  if (select count(*) from public.participants where event_id = e.id) >= es.max_participants then
    return jsonb_build_object('ok', false, 'reason', 'full');
  end if;

  tok := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.participants (event_id, token_hash, display_name)
  values (e.id, encode(extensions.digest(tok, 'sha256'), 'hex'), nullif(nm, ''))
  returning id into pid;

  return jsonb_build_object('ok', true, 'event_id', e.id, 'participant_id', pid, 'token', tok,
                            'name', nullif(nm, ''),
                            'title', (select title from public.presentations where id = e.presentation_id));
end $$;

-- ---------- participant state (polled; doubles as heartbeat) ----------
create function public.get_participant_state(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.participants; e public.events; s public.slides; res jsonb;
begin
  p := public.participant_from_token(p_token);
  select * into e from public.events where id = p.event_id;
  if p.last_seen_at < now() - interval '20 seconds' then
    update public.participants set last_seen_at = now() where id = p.id;
  end if;

  res := jsonb_build_object(
    'server_now', now(),
    'event', jsonb_build_object('id', e.id, 'status', e.status, 'phase', e.phase, 'phase_opened_at', e.phase_opened_at,
                                'title', (select title from public.presentations where id = e.presentation_id)),
    'me', jsonb_build_object('id', p.id, 'name', p.display_name),
    'slide', null, 'mine', null);

  if e.active_slide_id is not null then
    select * into s from public.slides where id = e.active_slide_id;
    -- Only public fields. Quiz answers live in slide_secrets and are never read here.
    res := res || jsonb_build_object(
      'slide', jsonb_build_object('id', s.id, 'type', s.type, 'title', s.title, 'config', s.config),
      'mine', (select jsonb_build_object('count', count(*),
                        'payloads', coalesce(jsonb_agg(r.payload order by r.created_at), '[]'::jsonb))
                 from public.responses r
                where r.slide_id = s.id and r.participant_id = p.id and r.status <> 'removed'));
    if s.type = 'qa' then
      res := res || jsonb_build_object('questions', (
        select coalesce(jsonb_agg(jsonb_build_object(
                 'id', q.id, 'text', q.payload ->> 'text',
                 'author', case when coalesce((q.payload ->> 'anonymous') = 'true', false) then null else pp.display_name end,
                 'upvotes', q.upvotes, 'mine', q.participant_id = p.id,
                 'voted', exists (select 1 from public.qa_votes v where v.response_id = q.id and v.participant_id = p.id))
               order by q.upvotes desc, q.created_at), '[]'::jsonb)
          from (select * from public.responses
                 where slide_id = s.id and status = 'visible'
                 order by upvotes desc, created_at limit 50) q
          join public.participants pp on pp.id = q.participant_id));
    end if;
  end if;
  return res;
end $$;

-- ---------- submissions ----------
create function public.submit_response(p_token text, p_slide_id uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.participants; e public.events; s public.slides; es public.event_settings;
  cfg jsonb; txt text; norm text; stored jsonb; n int; v int; opts int; lim int;
  tot int; dist int; valid int; mn int; mx int; anon boolean; new_id uuid; arr jsonb;
begin
  p := public.participant_from_token(p_token);
  select * into e from public.events where id = p.event_id;
  if e.status <> 'live' then raise exception 'event_not_live' using errcode = 'P0001'; end if;
  if e.active_slide_id is distinct from p_slide_id or e.phase <> 'open' then
    raise exception 'slide_closed' using errcode = 'P0001';
  end if;
  select * into s from public.slides where id = p_slide_id;
  select * into es from public.event_settings where event_id = e.id;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'invalid_response' using errcode = 'P0001';
  end if;

  select count(*) into n from public.responses
   where participant_id = p.id and created_at > now() - interval '10 seconds';
  if n >= 8 then raise exception 'rate_limited' using errcode = 'P0001'; end if;

  cfg := s.config;
  select count(*) into n from public.responses
   where slide_id = s.id and participant_id = p.id and status <> 'removed';

  if s.type = 'word_cloud' or s.type = 'open_ended' then
    txt := public.clean_text(p_payload ->> 'text');
    if txt = '' then raise exception 'empty_response' using errcode = 'P0001'; end if;
    if char_length(txt) > (cfg ->> 'max_length')::int then raise exception 'too_long' using errcode = 'P0001'; end if;
    if es.profanity_filter and public.contains_profanity(txt) then raise exception 'not_allowed' using errcode = 'P0001'; end if;
    if n >= (cfg ->> 'max_entries')::int then raise exception 'limit_reached' using errcode = 'P0001'; end if;
    norm := lower(txt);
    if s.type = 'word_cloud' and exists (
         select 1 from public.responses where slide_id = s.id and participant_id = p.id
            and normalized_text = norm and status <> 'removed') then
      raise exception 'duplicate_response' using errcode = 'P0001';
    end if;
    stored := jsonb_build_object('text', txt);

  elsif s.type = 'qa' then
    txt := public.clean_text(p_payload ->> 'text');
    if txt = '' then raise exception 'empty_response' using errcode = 'P0001'; end if;
    if char_length(txt) > (cfg ->> 'max_length')::int then raise exception 'too_long' using errcode = 'P0001'; end if;
    if es.profanity_filter and public.contains_profanity(txt) then raise exception 'not_allowed' using errcode = 'P0001'; end if;
    if n >= 5 then raise exception 'limit_reached' using errcode = 'P0001'; end if;
    anon := (p_payload ->> 'anonymous') = 'true';
    if p.display_name is null then anon := true; end if;
    if not coalesce((cfg ->> 'allow_anonymous')::boolean, true) then
      if p.display_name is null then raise exception 'name_required' using errcode = 'P0001'; end if;
      anon := false;
    end if;
    stored := jsonb_build_object('text', txt, 'anonymous', anon);

  elsif s.type = 'poll' or s.type = 'quiz' then
    v := public.jint(p_payload -> 'option');
    opts := jsonb_array_length(cfg -> 'options');
    if v is null or v < 0 or v >= opts then raise exception 'invalid_response' using errcode = 'P0001'; end if;
    stored := jsonb_build_object('option', v);
    if s.type = 'quiz' then
      if now() > e.phase_opened_at + make_interval(secs => (cfg ->> 'time_limit')::int + 2) then
        raise exception 'time_up' using errcode = 'P0001';
      end if;
      stored := stored || jsonb_build_object('time_ms', floor(extract(epoch from (now() - e.phase_opened_at)) * 1000)::int);
    end if;

  elsif s.type = 'multi_poll' then
    arr := p_payload -> 'options';
    opts := jsonb_array_length(cfg -> 'options');
    lim := coalesce(public.jint(cfg -> 'max_choices'), opts);
    if jsonb_typeof(arr) <> 'array' or jsonb_array_length(arr) not between 1 and least(lim, 20) then
      raise exception 'invalid_response' using errcode = 'P0001';
    end if;
    select count(*), count(distinct public.jint(x.v)), count(public.jint(x.v)), min(public.jint(x.v)), max(public.jint(x.v))
      into tot, dist, valid, mn, mx from jsonb_array_elements(arr) x(v);
    if tot <> dist or tot <> valid or mn < 0 or mx >= opts then raise exception 'invalid_response' using errcode = 'P0001'; end if;
    stored := jsonb_build_object('options', (select jsonb_agg(public.jint(x.v) order by public.jint(x.v)) from jsonb_array_elements(arr) x(v)));

  elsif s.type = 'scale' then
    v := public.jint(p_payload -> 'value');
    if v is null or v < (cfg ->> 'min')::int or v > (cfg ->> 'max')::int then
      raise exception 'invalid_response' using errcode = 'P0001';
    end if;
    stored := jsonb_build_object('value', v);

  elsif s.type = 'ranking' then
    arr := p_payload -> 'order';
    opts := jsonb_array_length(cfg -> 'items');
    if jsonb_typeof(arr) <> 'array' or jsonb_array_length(arr) <> opts then raise exception 'invalid_response' using errcode = 'P0001'; end if;
    select count(*), count(distinct public.jint(x.v)), count(public.jint(x.v)), min(public.jint(x.v)), max(public.jint(x.v))
      into tot, dist, valid, mn, mx from jsonb_array_elements(arr) x(v);
    if tot <> opts or dist <> opts or valid <> opts or mn <> 0 or mx <> opts - 1 then
      raise exception 'invalid_response' using errcode = 'P0001';
    end if;
    stored := jsonb_build_object('order', arr);

  else
    raise exception 'not_interactive' using errcode = 'P0001';
  end if;

  begin
    insert into public.responses (event_id, slide_id, participant_id, payload, normalized_text)
    values (e.id, s.id, p.id, stored, norm) returning id into new_id;
  exception when unique_violation then
    raise exception 'already_submitted' using errcode = 'P0001';
  end;
  return jsonb_build_object('ok', true, 'response_id', new_id);
end $$;

create function public.vote_question(p_token text, p_response_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.participants; e public.events; r public.responses; n int;
begin
  p := public.participant_from_token(p_token);
  select * into e from public.events where id = p.event_id;
  select r2.* into r from public.responses r2 join public.slides s on s.id = r2.slide_id
   where r2.id = p_response_id and r2.event_id = p.event_id and r2.status = 'visible' and s.type = 'qa';
  if r.id is null then raise exception 'not_found' using errcode = 'P0002'; end if;
  if e.status <> 'live' then raise exception 'event_not_live' using errcode = 'P0001'; end if;
  if e.active_slide_id is distinct from r.slide_id or e.phase <> 'open' then raise exception 'slide_closed' using errcode = 'P0001'; end if;
  if r.participant_id = p.id then raise exception 'own_question' using errcode = 'P0001'; end if;
  begin
    insert into public.qa_votes (response_id, participant_id) values (r.id, p.id);
  exception when unique_violation then
    raise exception 'already_voted' using errcode = 'P0001';
  end;
  update public.responses set upvotes = upvotes + 1 where id = r.id returning upvotes into n;
  return jsonb_build_object('upvotes', n);
end $$;

-- ---------- presenter controls (basic; polished in Phase 4) ----------
create function public.slide_start_phase(t public.slide_type) returns public.slide_phase
language sql immutable set search_path = '' as $$
  select case when t in ('heading', 'text', 'image') then 'revealed'::public.slide_phase else 'open'::public.slide_phase end;
$$;

create or replace function public.set_event_status(p_event_id uuid, p_status public.event_status)
returns void
language plpgsql security definer set search_path = '' as $$
declare e public.events; first_slide public.slides;
begin
  if not public.owns_event(p_event_id) then raise exception 'event not found' using errcode = '42501'; end if;
  select * into e from public.events where id = p_event_id for update;
  if e.status = 'ended' then raise exception 'event has ended' using errcode = 'P0001'; end if;
  if p_status = 'lobby' then raise exception 'an event cannot go back to the lobby' using errcode = 'P0001'; end if;

  if p_status = 'live' and e.active_slide_id is null then
    select * into first_slide from public.slides where presentation_id = e.presentation_id order by position limit 1;
    update public.events
       set status = 'live', active_slide_id = first_slide.id,
           phase = public.slide_start_phase(first_slide.type),
           phase_opened_at = case when public.slide_start_phase(first_slide.type) = 'open' then now() end
     where id = p_event_id;
  else
    update public.events
       set status = p_status,
           ended_at = case when p_status = 'ended' then now() else ended_at end,
           phase = case when p_status = 'ended' then 'closed' else phase end
     where id = p_event_id;
  end if;
end $$;

create function public.set_active_slide(p_event_id uuid, p_slide_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.events; s public.slides;
begin
  if not public.owns_event(p_event_id) then raise exception 'event not found' using errcode = '42501'; end if;
  select * into e from public.events where id = p_event_id for update;
  if e.status <> 'live' then raise exception 'Start the event (and resume it if paused) before changing slides' using errcode = 'P0001'; end if;
  select * into s from public.slides where id = p_slide_id and presentation_id = e.presentation_id;
  if s.id is null then raise exception 'slide not found in this presentation' using errcode = 'P0001'; end if;
  update public.events
     set active_slide_id = s.id, phase = public.slide_start_phase(s.type),
         phase_opened_at = case when public.slide_start_phase(s.type) = 'open' then now() end
   where id = p_event_id;
end $$;

create function public.set_phase(p_event_id uuid, p_phase public.slide_phase) returns void
language plpgsql security definer set search_path = '' as $$
declare e public.events; s public.slides;
begin
  if not public.owns_event(p_event_id) then raise exception 'event not found' using errcode = '42501'; end if;
  if p_phase = 'hidden' then raise exception 'invalid phase' using errcode = 'P0001'; end if;
  select * into e from public.events where id = p_event_id for update;
  if e.status <> 'live' then raise exception 'The event is not live' using errcode = 'P0001'; end if;
  select * into s from public.slides where id = e.active_slide_id;
  if s.id is null or s.type in ('heading', 'text', 'image') then
    raise exception 'This slide has nothing to open or close' using errcode = 'P0001';
  end if;
  update public.events
     set phase = p_phase,
         phase_opened_at = case when p_phase = 'open' and e.phase <> 'open' then now() else phase_opened_at end
   where id = p_event_id;
end $$;

-- ---------- grants ----------
grant execute on function
  public.check_pin(text), public.join_event(text, text), public.get_participant_state(text),
  public.submit_response(text, uuid, jsonb), public.vote_question(text, uuid)
to anon, authenticated;

grant execute on function
  public.set_active_slide(uuid, uuid), public.set_phase(uuid, public.slide_phase)
to authenticated;
-- set_event_status keeps its existing grant. Everything else above stays internal.
