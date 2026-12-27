-- WarnetKu v0.2.0 — Supabase schema
-- Jalankan seluruh file ini di Supabase Dashboard → SQL Editor.
-- Aman dijalankan ulang (idempotent) untuk tabel, indeks, trigger, dan policy utama.
-- Jangan pernah memasukkan service-role key ke aplikasi WarnetKu.

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  username text unique,
  display_name text not null default 'Pemilik',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_username_format check (
    username is null or username ~ '^[a-z0-9][a-z0-9._-]{1,22}[a-z0-9]$'
  )
);

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'WarnetKu',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.workspace_members (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'operator' check (role in ('pemilik', 'admin', 'operator')),
  created_at timestamptz not null default now(),
  primary key (workspace_id, user_id)
);

create table if not exists public.workspace_state (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  state jsonb not null,
  revision bigint not null default 1 check (revision > 0),
  updated_by uuid references auth.users(id) on delete set null,
  device_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.sync_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  device_id text,
  kind text not null check (kind in ('push', 'pull', 'migrasi', 'konflik', 'error', 'realtime')),
  message text not null,
  revision bigint,
  created_at timestamptz not null default now()
);

create index if not exists profiles_username_lower_idx
  on public.profiles (lower(username));
create index if not exists workspaces_owner_idx
  on public.workspaces (owner_id);
create index if not exists workspace_members_user_idx
  on public.workspace_members (user_id, created_at);
create index if not exists sync_events_workspace_created_idx
  on public.sync_events (workspace_id, created_at desc);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

drop trigger if exists workspaces_set_updated_at on public.workspaces;
create trigger workspaces_set_updated_at
before update on public.workspaces
for each row execute function public.set_updated_at();

drop trigger if exists workspace_state_set_updated_at on public.workspace_state;
create trigger workspace_state_set_updated_at
before update on public.workspace_state
for each row execute function public.set_updated_at();

-- Fungsi keanggotaan dipakai policy. SECURITY DEFINER mencegah rekursi RLS,
-- tetapi fungsi hanya menjawab untuk auth.uid() pemanggil.
create or replace function public.is_workspace_member(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members
    where workspace_id = p_workspace_id
      and user_id = auth.uid()
  );
$$;

create or replace function public.is_workspace_owner(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspaces
    where id = p_workspace_id
      and owner_id = auth.uid()
  );
$$;

revoke all on function public.is_workspace_member(uuid) from public;
revoke all on function public.is_workspace_owner(uuid) from public;
grant execute on function public.is_workspace_member(uuid) to authenticated;
grant execute on function public.is_workspace_owner(uuid) to authenticated;

-- Login dengan username: hanya mengembalikan email untuk username yang tepat.
-- Fungsi ini sengaja dapat dipanggil anon karena dibutuhkan sebelum login.
-- Ia tidak membuka tabel profiles dan tidak mengembalikan data lain.
create or replace function public.resolve_username_email(p_username text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select email
  from public.profiles
  where lower(username) = lower(trim(p_username))
  limit 1;
$$;

revoke all on function public.resolve_username_email(text) from public;
grant execute on function public.resolve_username_email(text) to anon, authenticated;

alter table public.profiles enable row level security;
alter table public.workspaces enable row level security;
alter table public.workspace_members enable row level security;
alter table public.workspace_state enable row level security;
alter table public.sync_events enable row level security;

-- profiles: hanya pemilik profil.
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select to authenticated using (id = auth.uid());
drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert to authenticated with check (id = auth.uid());
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

-- workspaces: pemilik atau anggota dapat membaca; hanya pemilik mengubah.
drop policy if exists "workspaces_select_member" on public.workspaces;
create policy "workspaces_select_member" on public.workspaces
  for select to authenticated
  using (owner_id = auth.uid() or public.is_workspace_member(id));
drop policy if exists "workspaces_insert_owner" on public.workspaces;
create policy "workspaces_insert_owner" on public.workspaces
  for insert to authenticated with check (owner_id = auth.uid());
drop policy if exists "workspaces_update_owner" on public.workspaces;
create policy "workspaces_update_owner" on public.workspaces
  for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "workspaces_delete_owner" on public.workspaces;
create policy "workspaces_delete_owner" on public.workspaces
  for delete to authenticated using (owner_id = auth.uid());

-- workspace_members: anggota melihat daftar; pemilik mengelola.
-- Pengecualian insert pertama: pemilik workspace boleh menambahkan dirinya.
drop policy if exists "members_select_member" on public.workspace_members;
create policy "members_select_member" on public.workspace_members
  for select to authenticated using (public.is_workspace_member(workspace_id));
drop policy if exists "members_insert_owner" on public.workspace_members;
create policy "members_insert_owner" on public.workspace_members
  for insert to authenticated
  with check (
    public.is_workspace_owner(workspace_id)
    and (user_id = auth.uid() or role <> 'pemilik')
  );
drop policy if exists "members_update_owner" on public.workspace_members;
create policy "members_update_owner" on public.workspace_members
  for update to authenticated
  using (public.is_workspace_owner(workspace_id))
  with check (public.is_workspace_owner(workspace_id));
drop policy if exists "members_delete_owner" on public.workspace_members;
create policy "members_delete_owner" on public.workspace_members
  for delete to authenticated using (public.is_workspace_owner(workspace_id));

-- workspace_state: hanya anggota. Anon tidak memiliki policy apa pun.
drop policy if exists "state_select_member" on public.workspace_state;
create policy "state_select_member" on public.workspace_state
  for select to authenticated using (public.is_workspace_member(workspace_id));
drop policy if exists "state_insert_member" on public.workspace_state;
create policy "state_insert_member" on public.workspace_state
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and updated_by = auth.uid());
drop policy if exists "state_update_member" on public.workspace_state;
create policy "state_update_member" on public.workspace_state
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id) and updated_by = auth.uid());

-- sync_events: anggota membaca dan mencatat event atas namanya sendiri.
drop policy if exists "sync_events_select_member" on public.sync_events;
create policy "sync_events_select_member" on public.sync_events
  for select to authenticated using (public.is_workspace_member(workspace_id));
drop policy if exists "sync_events_insert_member" on public.sync_events;
create policy "sync_events_insert_member" on public.sync_events
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id) and actor_id = auth.uid());

-- Realtime untuk perubahan state antar perangkat.
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'workspace_state'
  ) then
    alter publication supabase_realtime add table public.workspace_state;
  end if;
exception
  when undefined_object then
    -- Project tanpa publication realtime tetap dapat memakai sinkronisasi manual/polling.
    null;
end;
$$;
