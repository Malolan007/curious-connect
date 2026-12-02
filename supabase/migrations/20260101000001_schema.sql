-- RR-Connect schema. Source of truth for all live state.
-- Participants never access tables directly: they use SECURITY DEFINER functions (see later migrations).

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------- enums ----------
create type public.app_role      as enum ('presenter', 'admin');
create type public.slide_type    as enum (
  'heading', 'text', 'image',
  'word_cloud', 'poll', 'multi_poll', 'quiz', 'open_ended', 'qa', 'scale', 'ranking'
);
create type public.event_status  as enum ('lobby', 'live', 'paused', 'ended');
create type public.slide_phase   as enum ('hidden', 'open', 'closed', 'revealed');
create type public.response_status as enum ('visible', 'hidden', 'removed');

-- ---------- helpers ----------
create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------- profiles ----------
create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  display_name text check (char_length(display_name) <= 80),
  role         public.app_role not null default 'presenter',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, split_part(coalesce(new.email, ''), '@', 1));
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- presentations & slides ----------
create table public.presentations (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  theme       jsonb not null default '{}'::jsonb check (jsonb_typeof(theme) = 'object'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index presentations_owner_idx on public.presentations (owner_id, updated_at desc);

create table public.slides (
  id              uuid primary key default gen_random_uuid(),
  presentation_id uuid not null references public.presentations(id) on delete cascade,
  position        integer not null check (position >= 0),
  type            public.slide_type not null,
  title           text not null default '' check (char_length(title) <= 300),
  config          jsonb not null default '{}'::jsonb
                  check (jsonb_typeof(config) = 'object' and octet_length(config::text) <= 20000),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  -- deferred so slides can be reordered inside one transaction
  constraint slides_position_unique unique (presentation_id, position) deferrable initially deferred
);
create index slides_presentation_idx on public.slides (presentation_id, position);

-- Correct quiz answers live apart from the slide so participants can never read them early.
create table public.slide_secrets (
  slide_id   uuid primary key references public.slides(id) on delete cascade,
  answer     jsonb not null default '{}'::jsonb check (jsonb_typeof(answer) = 'object'),
  updated_at timestamptz not null default now()
);

-- ---------- events ----------
create table public.events (
  id               uuid primary key default gen_random_uuid(),
  presentation_id  uuid not null references public.presentations(id) on delete cascade,
  owner_id         uuid not null references public.profiles(id) on delete cascade,
  pin              char(6) not null check (pin ~ '^[1-9][0-9]{5}$'),
  status           public.event_status not null default 'lobby',
  active_slide_id  uuid references public.slides(id) on delete set null,
  phase            public.slide_phase not null default 'hidden',
  phase_opened_at  timestamptz,
  show_qr          boolean not null default false,
  ended_at         timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
-- A PIN is unique among events that are not finished; ended events release their PIN.
create unique index events_pin_active_uidx on public.events (pin) where status <> 'ended';
create unique index events_one_open_per_presentation_uidx
  on public.events (presentation_id) where status <> 'ended';
create index events_owner_idx on public.events (owner_id, created_at desc);
create index events_presentation_idx on public.events (presentation_id);

create table public.event_settings (
  event_id            uuid primary key references public.events(id) on delete cascade,
  allow_names         boolean not null default true,
  profanity_filter    boolean not null default true,
  max_text_length     integer not null default 100 check (max_text_length between 1 and 1000),
  max_per_participant integer not null default 3   check (max_per_participant between 1 and 50),
  updated_at          timestamptz not null default now()
);

-- ---------- participants ----------
create table public.participants (
  id           uuid primary key default gen_random_uuid(),
  event_id     uuid not null references public.events(id) on delete cascade,
  token_hash   text not null,                       -- sha256 of the secret token held by the phone
  display_name text check (char_length(display_name) <= 40),
  joined_at    timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index participants_event_idx on public.participants (event_id, last_seen_at desc);
create unique index participants_token_uidx on public.participants (token_hash);

-- ---------- responses ----------
create table public.responses (
  id              uuid primary key default gen_random_uuid(),
  event_id        uuid not null references public.events(id) on delete cascade,
  slide_id        uuid not null references public.slides(id) on delete cascade,
  participant_id  uuid not null references public.participants(id) on delete cascade,
  payload         jsonb not null check (octet_length(payload::text) <= 2000),
  normalized_text text check (char_length(normalized_text) <= 300),  -- word cloud grouping
  status          public.response_status not null default 'visible',
  upvotes         integer not null default 0 check (upvotes >= 0),
  is_single       boolean not null default false,                    -- set by trigger from slide type
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create index responses_slide_idx on public.responses (slide_id, status);
create index responses_event_slide_idx on public.responses (event_id, slide_id);
create index responses_participant_idx on public.responses (participant_id);
create index responses_wordcloud_idx on public.responses (slide_id, normalized_text) where status = 'visible';
-- One submission per participant per slide for poll/quiz/scale/ranking slides.
create unique index responses_single_uidx on public.responses (slide_id, participant_id) where is_single;

-- Derive is_single from the slide and make sure slide and event belong together.
create function public.responses_prepare() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  s_type public.slide_type;
  s_pres uuid;
  e_pres uuid;
begin
  select type, presentation_id into s_type, s_pres from public.slides where id = new.slide_id;
  select presentation_id into e_pres from public.events where id = new.event_id;
  if s_type is null or e_pres is null or s_pres <> e_pres then
    raise exception 'slide does not belong to this event' using errcode = '23514';
  end if;
  if not exists (select 1 from public.participants p where p.id = new.participant_id and p.event_id = new.event_id) then
    raise exception 'participant does not belong to this event' using errcode = '23514';
  end if;
  new.is_single := s_type in ('poll', 'multi_poll', 'quiz', 'scale', 'ranking');
  return new;
end $$;

create trigger responses_prepare_trg
  before insert on public.responses
  for each row execute function public.responses_prepare();

-- ---------- quiz scores & Q&A votes ----------
create table public.quiz_scores (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid not null references public.events(id) on delete cascade,
  slide_id       uuid not null references public.slides(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  response_id    uuid references public.responses(id) on delete set null,
  is_correct     boolean not null,
  time_ms        integer not null check (time_ms >= 0),
  points         integer not null check (points >= 0),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (slide_id, participant_id)
);
create index quiz_scores_event_idx on public.quiz_scores (event_id, participant_id);

create table public.qa_votes (
  response_id    uuid not null references public.responses(id) on delete cascade,
  participant_id uuid not null references public.participants(id) on delete cascade,
  created_at     timestamptz not null default now(),
  primary key (response_id, participant_id)
);
create index qa_votes_participant_idx on public.qa_votes (participant_id);

-- ---------- updated_at triggers ----------
do $$
declare t text;
begin
  foreach t in array array['profiles','presentations','slides','slide_secrets','events',
                           'event_settings','participants','responses','quiz_scores']
  loop
    execute format('create trigger %I before update on public.%I
                    for each row execute function public.set_updated_at()', t || '_updated_at', t);
  end loop;
end $$;

-- ---------- lock structure while an event is running ----------
create function public.slides_lock_during_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare pid uuid := coalesce(new.presentation_id, old.presentation_id);
begin
  if exists (select 1 from public.events e where e.presentation_id = pid and e.status <> 'ended') then
    raise exception 'presentation has an event in progress; end the event before editing slides'
      using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end $$;

create trigger slides_lock_trg
  before insert or update or delete on public.slides
  for each row execute function public.slides_lock_during_event();
