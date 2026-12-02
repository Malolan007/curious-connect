-- Phase 6: flooding control for Q&A votes.
-- Submissions already have a burst limit (8 per 10 s per participant) and joins are bounded by the event's
-- capacity setting. Joins are deliberately NOT limited per client address: a venue puts every phone behind
-- one address (HANDOVER risk R1), so such a limit would lock out an honest room.
-- Votes had no burst limit; this adds one (20 per 10 s per participant). Signature and grants are unchanged.

create index qa_votes_participant_recent_idx on public.qa_votes (participant_id, created_at desc);

create or replace function public.vote_question(p_token text, p_response_id uuid) returns jsonb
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
  select count(*) into n from public.qa_votes
   where participant_id = p.id and created_at > now() - interval '10 seconds';
  if n >= 20 then raise exception 'rate_limited' using errcode = 'P0001'; end if;
  begin
    insert into public.qa_votes (response_id, participant_id) values (r.id, p.id);
  exception when unique_violation then
    raise exception 'already_voted' using errcode = 'P0001';
  end;
  update public.responses set upvotes = upvotes + 1 where id = r.id returning upvotes into n;
  return jsonb_build_object('upvotes', n);
end $$;
