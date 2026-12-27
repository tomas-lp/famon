-- famon initial database schema
-- Supports virtual houses (rooms), memberships, user profiles & layered avatars, and persistent chat log.

create schema if not exists private;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 24),
  handle text unique,
  avatar jsonb not null default '{
    "skin": "#f1c27d",
    "hairColor": "#cbd5e1",
    "hairStyle": "spiky",
    "shirt": "#ef4444",
    "pants": "#1e293b",
    "shoes": "#334155",
    "accessory": "headphones"
  }'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.houses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 40),
  invite_code text not null unique check (char_length(invite_code) between 4 and 16),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  theme text not null default 'empty-slate',
  furniture jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.house_members (
  house_id uuid not null references public.houses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'member')),
  joined_at timestamptz not null default now(),
  primary key (house_id, user_id)
);

create table if not exists public.house_messages (
  id uuid primary key default gen_random_uuid(),
  house_id uuid not null references public.houses (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 1 and 200),
  kind text not null default 'chat' check (kind in ('chat', 'poke')),
  created_at timestamptz not null default now()
);

create index if not exists idx_house_members_user_id on public.house_members (user_id);
create index if not exists idx_house_messages_house_created on public.house_messages (house_id, created_at desc);
create index if not exists idx_houses_owner_id on public.houses (owner_id);
create index if not exists idx_house_messages_user_id on public.house_messages (user_id);

-- Helper in private schema to avoid infinite RLS recursion when checking membership
create or replace function private.is_house_member(target_house_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.house_members hm
    where hm.house_id = target_house_id
      and hm.user_id = (select auth.uid())
  );
$$;

create or replace function private.shares_house_with(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.house_members hm_self
    join public.house_members hm_other on hm_self.house_id = hm_other.house_id
    where hm_self.user_id = (select auth.uid())
      and hm_other.user_id = target_user_id
  );
$$;

-- Safe RPC to join an existing house by invite code or create it if it doesn't exist
create or replace function public.join_or_create_house(p_invite_code text)
returns public.houses
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_code text := upper(regexp_replace(coalesce(trim(p_invite_code), 'FAMON-HQ'), '[^A-Za-z0-9\-_]', '', 'g'));
  v_house public.houses;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;

  if char_length(v_code) < 4 then
    v_code := 'FAMON-HQ';
  end if;
  v_code := left(v_code, 16);

  select * into v_house from public.houses where invite_code = v_code limit 1;

  if v_house.id is null then
    insert into public.houses (name, invite_code, owner_id, theme, furniture)
    values ('Sala ' || v_code, v_code, v_uid, 'empty-slate', '[]'::jsonb)
    returning * into v_house;

    insert into public.house_members (house_id, user_id, role)
    values (v_house.id, v_uid, 'owner')
    on conflict (house_id, user_id) do nothing;
  else
    insert into public.house_members (house_id, user_id, role)
    values (v_house.id, v_uid, 'member')
    on conflict (house_id, user_id) do nothing;
  end if;

  return v_house;
end;
$$;

revoke all on function public.join_or_create_house(text) from public;
grant execute on function public.join_or_create_house(text) to authenticated;

-- Enable Row Level Security on all public tables
alter table public.profiles enable row level security;
alter table public.houses enable row level security;
alter table public.house_members enable row level security;
alter table public.house_messages enable row level security;

-- Profiles
create policy "profiles_select_self_or_housemate"
  on public.profiles for select
  to authenticated
  using (
    (select auth.uid()) = id
    or private.shares_house_with(id)
  );

create policy "profiles_insert_own"
  on public.profiles for insert
  to authenticated
  with check ((select auth.uid()) = id);

create policy "profiles_update_own"
  on public.profiles for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Houses
create policy "houses_select_member"
  on public.houses for select
  to authenticated
  using (
    owner_id = (select auth.uid())
    or private.is_house_member(id)
  );

create policy "houses_insert_owner"
  on public.houses for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

create policy "houses_update_owner"
  on public.houses for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

-- House members
create policy "house_members_select_same_house"
  on public.house_members for select
  to authenticated
  using (private.is_house_member(house_id));

create policy "house_members_insert_self"
  on public.house_members for insert
  to authenticated
  with check (user_id = (select auth.uid()));

create policy "house_members_delete_self"
  on public.house_members for delete
  to authenticated
  using (user_id = (select auth.uid()));

-- Messages
create policy "house_messages_select_member"
  on public.house_messages for select
  to authenticated
  using (private.is_house_member(house_id));

create policy "house_messages_insert_member"
  on public.house_messages for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and private.is_house_member(house_id)
  );
