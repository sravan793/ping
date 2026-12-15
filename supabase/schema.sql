-- Ping: schema, security and realtime.
-- Run this once in the Supabase SQL editor on a fresh project.

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- profiles: one row per auth user, created by trigger on signup
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key references auth.users on delete cascade,
  display_name text not null default 'New user',
  avatar_url   text,
  created_at   timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- rooms and membership
-- ---------------------------------------------------------------------------
create table if not exists public.rooms (
  id              uuid primary key default gen_random_uuid(),
  name            text,
  is_direct       boolean not null default false,
  created_by      uuid references auth.users on delete set null,
  created_at      timestamptz not null default now(),
  last_message_at timestamptz
);

create table if not exists public.room_members (
  room_id      uuid not null references public.rooms on delete cascade,
  user_id      uuid not null references public.profiles on delete cascade,
  joined_at    timestamptz not null default now(),
  last_read_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

-- ---------------------------------------------------------------------------
-- messages
-- ---------------------------------------------------------------------------
create table if not exists public.messages (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references public.rooms on delete cascade,
  sender_id  uuid not null references public.profiles on delete cascade,
  body       text not null check (char_length(btrim(body)) between 1 and 4000),
  created_at timestamptz not null default now(),
  edited_at  timestamptz
);

create index if not exists messages_room_created_idx on public.messages (room_id, created_at desc);
create index if not exists room_members_user_idx on public.room_members (user_id);
create index if not exists rooms_last_message_idx on public.rooms (last_message_at desc nulls last);

-- ---------------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------------

-- Security definer so the policy on room_members can call it without recursing.
create or replace function public.is_room_member(target_room uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.room_members
    where room_id = target_room and user_id = auth.uid()
  );
$$;

create or replace function public.touch_room()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.rooms set last_message_at = new.created_at where id = new.room_id;
  return new;
end;
$$;

drop trigger if exists on_message_created on public.messages;
create trigger on_message_created
  after insert on public.messages
  for each row execute function public.touch_room();

-- Creates a direct room between the caller and one other person, or returns
-- the one they already share.
create or replace function public.create_direct_room(other_user uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  me       uuid := auth.uid();
  existing uuid;
  new_room uuid;
begin
  if me is null then
    raise exception 'not signed in';
  end if;
  if other_user = me then
    raise exception 'pick someone else';
  end if;

  select r.id into existing
  from public.rooms r
  join public.room_members a on a.room_id = r.id and a.user_id = me
  join public.room_members b on b.room_id = r.id and b.user_id = other_user
  where r.is_direct
  limit 1;

  if existing is not null then
    return existing;
  end if;

  insert into public.rooms (is_direct, created_by) values (true, me) returning id into new_room;
  insert into public.room_members (room_id, user_id) values (new_room, me), (new_room, other_user);
  return new_room;
end;
$$;

-- ---------------------------------------------------------------------------
-- row level security
-- ---------------------------------------------------------------------------
alter table public.profiles     enable row level security;
alter table public.rooms        enable row level security;
alter table public.room_members enable row level security;
alter table public.messages     enable row level security;

drop policy if exists "profiles are readable by signed in users" on public.profiles;
create policy "profiles are readable by signed in users"
  on public.profiles for select
  to authenticated
  using (true);

drop policy if exists "you can update your own profile" on public.profiles;
create policy "you can update your own profile"
  on public.profiles for update
  to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "you can insert your own profile" on public.profiles;
create policy "you can insert your own profile"
  on public.profiles for insert
  to authenticated
  with check (auth.uid() = id);

drop policy if exists "members can read their rooms" on public.rooms;
create policy "members can read their rooms"
  on public.rooms for select
  to authenticated
  using (public.is_room_member(id));

drop policy if exists "you can create rooms" on public.rooms;
create policy "you can create rooms"
  on public.rooms for insert
  to authenticated
  with check (created_by = auth.uid());

drop policy if exists "members can read membership" on public.room_members;
create policy "members can read membership"
  on public.room_members for select
  to authenticated
  using (public.is_room_member(room_id));

drop policy if exists "you can join a room you belong to" on public.room_members;
create policy "you can join a room you belong to"
  on public.room_members for insert
  to authenticated
  with check (public.is_room_member(room_id) or user_id = auth.uid());

drop policy if exists "you can update your own membership" on public.room_members;
create policy "you can update your own membership"
  on public.room_members for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

drop policy if exists "members can read messages" on public.messages;
create policy "members can read messages"
  on public.messages for select
  to authenticated
  using (public.is_room_member(room_id));

drop policy if exists "members can send messages as themselves" on public.messages;
create policy "members can send messages as themselves"
  on public.messages for insert
  to authenticated
  with check (public.is_room_member(room_id) and sender_id = auth.uid());

drop policy if exists "authors can edit their own messages" on public.messages;
create policy "authors can edit their own messages"
  on public.messages for update
  to authenticated
  using (sender_id = auth.uid())
  with check (sender_id = auth.uid());

-- ---------------------------------------------------------------------------
-- realtime
-- ---------------------------------------------------------------------------
do $$
begin
  begin
    alter publication supabase_realtime add table public.messages;
  exception when duplicate_object then null;
  end;
  begin
    alter publication supabase_realtime add table public.rooms;
  exception when duplicate_object then null;
  end;
end $$;
