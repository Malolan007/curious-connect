-- Row Level Security. Default stance: nobody can touch anything; open only what is needed.
-- Participants (anonymous) get NO table access; they use SECURITY DEFINER functions.

-- Remove Supabase's default broad grants, then grant narrowly.
revoke all on all tables    in schema public from anon, authenticated;
revoke all on all functions in schema public from anon, authenticated, public;
alter default privileges in schema public revoke all on tables    from anon, authenticated;
alter default privileges in schema public revoke all on functions from anon, authenticated, public;
-- Postgres grants EXECUTE to PUBLIC on every new function by default. A schema-scoped revoke cannot
-- remove that built-in default; only this global one can. Functions must be granted explicitly.
alter default privileges revoke execute on functions from public;

alter table public.profiles       enable row level security;
alter table public.presentations  enable row level security;
alter table public.slides         enable row level security;
alter table public.slide_secrets  enable row level security;
alter table public.events         enable row level security;
alter table public.event_settings enable row level security;
alter table public.participants   enable row level security;
alter table public.responses      enable row level security;
alter table public.quiz_scores    enable row level security;
alter table public.qa_votes       enable row level security;

-- ---------- helper predicates (SECURITY DEFINER avoids recursive RLS) ----------
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create function public.owns_presentation(pid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.presentations p
                 where p.id = pid and (p.owner_id = auth.uid() or public.is_admin()));
$$;

create function public.owns_event(eid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.events e
                 where e.id = eid and (e.owner_id = auth.uid() or public.is_admin()));
$$;

grant execute on function public.is_admin(), public.owns_presentation(uuid), public.owns_event(uuid)
  to authenticated;

-- ---------- profiles ----------
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;   -- role cannot be self-edited
create policy profiles_select on public.profiles for select to authenticated
  using (id = auth.uid() or public.is_admin());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- ---------- presentations ----------
grant select, insert, delete on public.presentations to authenticated;
grant update (title, description, theme) on public.presentations to authenticated;   -- owner_id is immutable
create policy presentations_select on public.presentations for select to authenticated
  using (owner_id = auth.uid() or public.is_admin());
create policy presentations_insert on public.presentations for insert to authenticated
  with check (owner_id = auth.uid());
create policy presentations_update on public.presentations for update to authenticated
  using (owner_id = auth.uid() or public.is_admin())
  with check (owner_id = auth.uid() or public.is_admin());
create policy presentations_delete on public.presentations for delete to authenticated
  using (owner_id = auth.uid() or public.is_admin());

-- ---------- slides & secrets ----------
grant select, insert, update, delete on public.slides, public.slide_secrets to authenticated;
create policy slides_all on public.slides for all to authenticated
  using (public.owns_presentation(presentation_id))
  with check (public.owns_presentation(presentation_id));
create policy slide_secrets_all on public.slide_secrets for all to authenticated
  using (exists (select 1 from public.slides s where s.id = slide_id and public.owns_presentation(s.presentation_id)))
  with check (exists (select 1 from public.slides s where s.id = slide_id and public.owns_presentation(s.presentation_id)));

-- ---------- events: owners read; all changes go through functions ----------
grant select, delete on public.events to authenticated;
create policy events_select on public.events for select to authenticated
  using (public.owns_event(id));
create policy events_delete on public.events for delete to authenticated
  using (public.owns_event(id));

grant select, update on public.event_settings to authenticated;
create policy event_settings_select on public.event_settings for select to authenticated
  using (public.owns_event(event_id));
create policy event_settings_update on public.event_settings for update to authenticated
  using (public.owns_event(event_id)) with check (public.owns_event(event_id));

-- ---------- read-only for owners (display, monitoring, export) ----------
grant select on public.participants, public.responses, public.quiz_scores, public.qa_votes to authenticated;
create policy participants_select on public.participants for select to authenticated
  using (public.owns_event(event_id));
create policy responses_select on public.responses for select to authenticated
  using (public.owns_event(event_id));
create policy quiz_scores_select on public.quiz_scores for select to authenticated
  using (public.owns_event(event_id));
create policy qa_votes_select on public.qa_votes for select to authenticated
  using (exists (select 1 from public.responses r where r.id = response_id and public.owns_event(r.event_id)));
