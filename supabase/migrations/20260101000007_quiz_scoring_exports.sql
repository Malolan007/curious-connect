-- Phase 5: quiz scoring, reveal to phones, leaderboard, CSV export data.
-- Scoring happens only here, on the server, inside the same transaction as the response.
-- Migrations 1 to 6 are frozen; this file redefines two functions with `create or replace`
-- (signatures and grants are unchanged) and adds new ones.

-- ---------- internal helpers (no grants) ----------

-- Stable, readable label for a participant: their name, or "Anonymous #A3F1".
create function public.participant_label(p_name text, p_id uuid) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(p_name, ''), 'Anonymous #' || upper(substr(md5(p_id::text), 1, 4)));
$$;

-- Quiz scores that may be shown. The score for the slide that is currently on screen stays hidden
-- until the presenter reveals it; otherwise a rank would leak whether an answer was right.
create function public.visible_scores(p_event uuid) returns setof public.quiz_scores
language sql stable security definer set search_path = '' as $$
  select q.*
    from public.quiz_scores q
    join public.events e on e.id = q.event_id
   where q.event_id = p_event
     and not (q.slide_id is not distinct from e.active_slide_id and e.phase <> 'revealed');
$$;

-- Total points and rank for one participant. Ties share a rank (1, 2, 2, 4).
create function public.participant_standing(p_event uuid, p_participant uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with totals as (
    select participant_id, sum(points)::int as pts
      from public.visible_scores(p_event) group by participant_id
  ), me as (
    select pts from totals where participant_id = p_participant
  )
  select jsonb_build_object(
    'total_points', coalesce((select pts from me), 0),
    'rank', case when exists (select 1 from me)
                 then 1 + (select count(*) from totals where pts > (select pts from me)) end,
    'players', (select count(*) from totals));
$$;

-- Readable answer text for exports.
create function public.answer_text(p_type public.slide_type, p_config jsonb, p_payload jsonb) returns text
language sql immutable set search_path = '' as $$
  select case p_type
    when 'word_cloud' then p_payload ->> 'text'
    when 'open_ended' then p_payload ->> 'text'
    when 'qa'         then p_payload ->> 'text'
    when 'poll'       then p_config -> 'options' ->> (p_payload ->> 'option')::int
    when 'quiz'       then p_config -> 'options' ->> (p_payload ->> 'option')::int
    when 'scale'      then p_payload ->> 'value'
    when 'multi_poll' then (select string_agg(p_config -> 'options' ->> x::int, '; ' order by o)
                              from jsonb_array_elements_text(p_payload -> 'options') with ordinality t(x, o))
    when 'ranking'    then (select string_agg(p_config -> 'items' ->> x::int, ' > ' order by o)
                              from jsonb_array_elements_text(p_payload -> 'order') with ordinality t(x, o))
  end;
$$;

-- ---------- submit_response: now scores quiz answers ----------
create or replace function public.submit_response(p_token text, p_slide_id uuid, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.participants; e public.events; s public.slides; es public.event_settings;
  cfg jsonb; txt text; norm text; stored jsonb; n int; v int; opts int; lim int;
  tot int; dist int; valid int; mn int; mx int; anon boolean; new_id uuid; arr jsonb;
  correct_idx int; elapsed_ms int; limit_s int; base_pts int; remaining numeric; earned int; right_answer boolean;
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

  -- Server-side quiz scoring, same transaction as the response.
  -- Correct: option equals the stored answer. Points: base, or base scaled from 100% down to 50% as time runs out.
  if s.type = 'quiz' then
    correct_idx := (select public.jint(answer -> 'correct') from public.slide_secrets where slide_id = s.id);
    right_answer := correct_idx is not null and correct_idx = (stored ->> 'option')::int;
    elapsed_ms := (stored ->> 'time_ms')::int;
    limit_s := (cfg ->> 'time_limit')::int;
    base_pts := (cfg ->> 'points')::int;
    remaining := greatest(0, limit_s - elapsed_ms / 1000.0);
    if not right_answer then
      earned := 0;
    elsif coalesce((cfg ->> 'speed_bonus')::boolean, false) then
      earned := floor(base_pts * (0.5 + 0.5 * remaining / limit_s))::int;
    else
      earned := base_pts;
    end if;
    insert into public.quiz_scores (event_id, slide_id, participant_id, response_id, is_correct, time_ms, points)
    values (e.id, s.id, p.id, new_id, right_answer, elapsed_ms, earned)
    on conflict (slide_id, participant_id) do nothing;
  end if;

  return jsonb_build_object('ok', true, 'response_id', new_id);
end $$;

-- ---------- get_participant_state: adds `result` for a revealed quiz ----------
create or replace function public.get_participant_state(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.participants; e public.events; s public.slides; res jsonb; sc public.quiz_scores; correct_idx int;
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
    -- Only public fields. Quiz answers live in slide_secrets and are read below only after reveal.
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
    -- Correctness and points reach the phone only once the presenter has revealed the answer.
    if s.type = 'quiz' and e.phase = 'revealed' then
      select * into sc from public.quiz_scores where slide_id = s.id and participant_id = p.id;
      correct_idx := (select public.jint(answer -> 'correct') from public.slide_secrets where slide_id = s.id);
      res := res || jsonb_build_object('result',
        jsonb_build_object('answered', sc.id is not null,
                           'correct', coalesce(sc.is_correct, false),
                           'points', coalesce(sc.points, 0),
                           'correct_option', correct_idx)
        || public.participant_standing(e.id, p.id));
    end if;
  end if;
  return res;
end $$;

-- ---------- participant: own standing ----------
create function public.get_my_standing(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare p public.participants;
begin
  p := public.participant_from_token(p_token);
  return public.participant_standing(p.event_id, p.id);
end $$;

-- ---------- presenter: leaderboard ----------
create function public.get_leaderboard(p_event_id uuid, p_limit int default 10) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare lim int := least(greatest(coalesce(p_limit, 10), 1), 100);
begin
  if not public.owns_event(p_event_id) then raise exception 'event not found' using errcode = '42501'; end if;
  return jsonb_build_object(
    'server_now', now(),
    'players', (select count(distinct participant_id) from public.visible_scores(p_event_id)),
    'entries', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'rank', t.rnk, 'name', t.label, 'points', t.pts, 'correct', t.n_correct) order by t.rnk, t.label), '[]'::jsonb)
        from (
          select rank() over (order by sum(v.points) desc) as rnk,
                 row_number() over (order by sum(v.points) desc, public.participant_label(pp.display_name, pp.id)) as pos,
                 public.participant_label(pp.display_name, pp.id) as label,
                 sum(v.points)::int as pts,
                 count(*) filter (where v.is_correct)::int as n_correct
            from public.visible_scores(p_event_id) v
            join public.participants pp on pp.id = v.participant_id
           group by pp.id, pp.display_name
        ) t
       where t.pos <= lim));
end $$;

-- ---------- presenter: export data (CSV is built in the browser) ----------
create function public.export_responses(p_event_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.owns_event(p_event_id) then raise exception 'event not found' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'slide_number', s.position + 1, 'slide_title', s.title, 'slide_type', s.type,
             'participant', public.participant_label(pp.display_name, pp.id),
             'answer', public.answer_text(s.type, s.config, r.payload),
             'status', r.status, 'upvotes', r.upvotes, 'submitted_at', r.created_at)
           order by s.position, r.created_at), '[]'::jsonb)
      from public.responses r
      join public.slides s on s.id = r.slide_id
      join public.participants pp on pp.id = r.participant_id
     where r.event_id = p_event_id);
end $$;

create function public.export_quiz_scores(p_event_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.owns_event(p_event_id) then raise exception 'event not found' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'slide_number', s.position + 1, 'question', s.title,
             'participant', public.participant_label(pp.display_name, pp.id),
             'correct', q.is_correct, 'time_seconds', round(q.time_ms / 1000.0, 2), 'points', q.points)
           order by s.position, q.points desc, q.time_ms), '[]'::jsonb)
      from public.quiz_scores q
      join public.slides s on s.id = q.slide_id
      join public.participants pp on pp.id = q.participant_id
     where q.event_id = p_event_id);
end $$;

create function public.export_questions(p_event_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.owns_event(p_event_id) then raise exception 'event not found' using errcode = '42501'; end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'slide_number', s.position + 1, 'slide_title', s.title,
             'question', r.payload ->> 'text',
             'author', case when coalesce((r.payload ->> 'anonymous') = 'true', false) then 'Anonymous'
                            else public.participant_label(pp.display_name, pp.id) end,
             'upvotes', r.upvotes, 'status', r.status, 'submitted_at', r.created_at)
           order by s.position, r.upvotes desc, r.created_at), '[]'::jsonb)
      from public.responses r
      join public.slides s on s.id = r.slide_id and s.type = 'qa'
      join public.participants pp on pp.id = r.participant_id
     where r.event_id = p_event_id);
end $$;

-- ---------- grants ----------
grant execute on function public.get_my_standing(text) to anon, authenticated;
grant execute on function
  public.get_leaderboard(uuid, int), public.export_responses(uuid),
  public.export_quiz_scores(uuid), public.export_questions(uuid)
to authenticated;
-- participant_label, visible_scores, participant_standing and answer_text stay internal (no grants).
