-- Virtual Office — Supabase schema.
-- Run once in the Supabase dashboard: SQL Editor → New query → paste this file → Run.
-- Safe to re-run.
--
-- Who can get in: only GitHub accounts listed in public.allowed_logins.
-- Add teammates with:  insert into public.allowed_logins (login) values ('their-github-login');

-- ---------- Access list ----------
create table if not exists public.allowed_logins (
  login text primary key check (login = lower(login)),
  added_at timestamptz not null default now()
);

-- The signed-in user's GitHub login, read from auth.identities (not user_metadata, which users can edit).
create or replace function public.my_github_login() returns text
language sql stable security definer set search_path = '' as $$
  select lower(coalesce(i.identity_data->>'user_name', i.identity_data->>'preferred_username'))
  from auth.identities i
  where i.user_id = auth.uid() and i.provider = 'github'
  limit 1
$$;

create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.allowed_logins a where a.login = public.my_github_login())
$$;

revoke all on function public.my_github_login() from public, anon;
revoke all on function public.is_member() from public, anon;
grant execute on function public.my_github_login() to authenticated;
grant execute on function public.is_member() to authenticated;

-- ---------- Profiles (one per person) ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  login text not null,
  name text not null,
  dept text not null,
  role text not null,
  doing text not null default '',
  status text not null default 'focus',
  updated_at timestamptz not null default now()
);

-- ---------- Tasks, issues and PRs ----------
-- One table; the app's record lives in `data` so the web app can evolve without migrations.
create table if not exists public.items (
  id text primary key,
  kind text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users (id) on delete set null
);
create index if not exists items_kind_idx on public.items (kind);
alter table public.items drop constraint if exists items_kind_check;
alter table public.items add constraint items_kind_check check (kind in ('task', 'issue', 'pr', 'approval'));

-- ---------- Office-wide settings (topic of the day, linked repo) ----------
create table if not exists public.office (
  id int primary key default 1 check (id = 1),
  topic jsonb not null default '{"text": "Set the topic of the day", "meta": ""}',
  settings jsonb not null default '{"repo": ""}',
  updated_at timestamptz not null default now()
);
insert into public.office (id) values (1) on conflict do nothing;

-- ---------- Table access for signed-in users (rows are still filtered by the policies below) ----------
grant usage on schema public to authenticated;
grant select on public.allowed_logins to authenticated;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.items to authenticated;
grant select, update on public.office to authenticated;
revoke all on public.allowed_logins, public.profiles, public.items, public.office from anon;

-- ---------- Row-level security ----------
alter table public.allowed_logins enable row level security;
alter table public.profiles enable row level security;
alter table public.items enable row level security;
alter table public.office enable row level security;

drop policy if exists "members read access list" on public.allowed_logins;
create policy "members read access list" on public.allowed_logins for select to authenticated using (public.is_member());

drop policy if exists "members read profiles" on public.profiles;
create policy "members read profiles" on public.profiles for select to authenticated using (public.is_member());
drop policy if exists "own profile insert" on public.profiles;
create policy "own profile insert" on public.profiles for insert to authenticated with check (public.is_member() and id = auth.uid());
drop policy if exists "own profile update" on public.profiles;
create policy "own profile update" on public.profiles for update to authenticated using (public.is_member() and id = auth.uid()) with check (id = auth.uid());

drop policy if exists "members use items" on public.items;
create policy "members use items" on public.items for all to authenticated using (public.is_member()) with check (public.is_member());

drop policy if exists "members read office" on public.office;
create policy "members read office" on public.office for select to authenticated using (public.is_member());
drop policy if exists "members update office" on public.office;
create policy "members update office" on public.office for update to authenticated using (public.is_member()) with check (public.is_member());

-- ---------- Realtime: push row changes to open offices ----------
do $$
declare t text;
begin
  foreach t in array array['profiles', 'items', 'office'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ---------- First member: replace with your GitHub login ----------
insert into public.allowed_logins (login) values ('neverfinished005') on conflict do nothing;
