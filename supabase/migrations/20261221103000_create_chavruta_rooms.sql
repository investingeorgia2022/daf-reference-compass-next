-- Persistent storage for Chavruta Live group rooms and participants across stateless worker isolates.
-- Access is restricted to the server-side service role key (RLS enabled, no public anon/authenticated policies).

create table if not exists public.chavruta_rooms (
  id text primary key,
  invite_code text not null unique,
  title text not null,
  visibility text not null check (visibility in ('public', 'private')),
  lang text not null default 'ka',
  study_level text not null default 'intermediate',
  host_id text not null,
  settings jsonb not null default '{}'::jsonb,
  synced_daf jsonb not null default '{}'::jsonb,
  chat jsonb not null default '[]'::jsonb,
  rabbi_state jsonb not null default '{}'::jsonb,
  created_at bigint not null,
  updated_at bigint not null,
  expires_at bigint not null,
  closed_at bigint
);

create index if not exists chavruta_rooms_visibility_expires_idx
  on public.chavruta_rooms (visibility, expires_at desc);

create index if not exists chavruta_rooms_expires_at_idx
  on public.chavruta_rooms (expires_at);

create table if not exists public.chavruta_room_participants (
  id text primary key,
  room_id text not null references public.chavruta_rooms(id) on delete cascade,
  name text not null,
  role text not null check (role in ('host', 'cohost', 'participant')),
  muted boolean not null default true,
  video_on boolean not null default false,
  screen_sharing boolean not null default false,
  hand_raised_at bigint,
  is_spotlight boolean not null default false,
  has_rabbi_floor boolean not null default false,
  token_hash text not null,
  connected boolean not null default false,
  joined_at bigint not null,
  last_seen_at bigint not null
);

create index if not exists chavruta_room_participants_room_id_idx
  on public.chavruta_room_participants (room_id, joined_at asc);

alter table public.chavruta_rooms enable row level security;
alter table public.chavruta_room_participants enable row level security;
