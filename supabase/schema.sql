-- Virtual Office — Supabase schema (v2: separate offices).
-- Run in the Supabase dashboard: SQL Editor → New query → paste this file → Run. Safe to re-run.
--
-- Anyone can sign in with GitHub. After that they create an office (and become its admin) or join
-- one with an invite code. Everything in an office is visible only to its active members.

-- ---------- Helpers ----------
-- The signed-in user's GitHub login, read from auth.identities (not user_metadata, which users can edit).
create or replace function public.my_github_login() returns text
language sql stable security definer set search_path = '' as $$
  select lower(coalesce(i.identity_data->>'user_name', i.identity_data->>'preferred_username'))
  from auth.identities i
  where i.user_id = auth.uid() and i.provider = 'github'
  limit 1
$$;

-- ---------- Offices ----------
create table if not exists public.offices (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 60),
  color text not null default '#2563EB',
  repo text not null default '',
  topic jsonb not null default '{"text": "Set the topic of the day", "meta": ""}',
  invite_code text not null unique,
  require_approval boolean not null default false,
  created_by uuid default auth.uid() references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

-- 8-character invite code without look-alike characters (no 0/O, 1/I/L).
create or replace function public.gen_invite_code() returns text
language plpgsql volatile set search_path = '' as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  bytes bytea;
  code text;
begin
  loop
    bytes := extensions.gen_random_bytes(8);
    code := '';
    for i in 0..7 loop
      code := code || substr(alphabet, 1 + get_byte(bytes, i) % length(alphabet), 1);
    end loop;
    exit when not exists (select 1 from public.offices where invite_code = code);
  end loop;
  return code;
end $$;

-- ---------- Members (membership + the person's profile in that office) ----------
create table if not exists public.office_members (
  office_id uuid not null references public.offices (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  login text not null default '',
  is_admin boolean not null default false,
  access text not null default 'active' check (access in ('active', 'pending')),
  name text not null default '',
  dept text not null default '',
  role text not null default '',
  doing text not null default '',
  status text not null default 'focus',
  joined_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (office_id, user_id)
);
create index if not exists office_members_user_idx on public.office_members (user_id);

-- ---------- Tasks, issues, PRs, agent approvals ----------
-- One table; the app's record lives in `data` so the web app can evolve without migrations.
create table if not exists public.items (
  id text primary key,
  kind text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid default auth.uid() references auth.users (id) on delete set null
);
alter table public.items add column if not exists office_id uuid references public.offices (id) on delete cascade;
create index if not exists items_office_idx on public.items (office_id);
alter table public.items drop constraint if exists items_kind_check;
alter table public.items add constraint items_kind_check check (kind in ('task', 'issue', 'pr', 'approval'));

-- ---------- Access checks ----------
create or replace function public.office_access(oid uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.access from public.office_members m where m.office_id = oid and m.user_id = auth.uid()
$$;

create or replace function public.is_office_member(oid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.office_access(oid) = 'active', false)
$$;

create or replace function public.is_office_admin(oid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.office_members m
                 where m.office_id = oid and m.user_id = auth.uid() and m.access = 'active' and m.is_admin)
$$;

-- ---------- Actions ----------
create or replace function public.create_office(p_name text, p_color text, p_repo text, p_dept text, p_role text, p_display text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  oid uuid;
  me text := coalesce(public.my_github_login(), '');
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  insert into public.offices (name, color, repo, invite_code, created_by)
    values (trim(p_name), coalesce(nullif(p_color, ''), '#2563EB'), coalesce(trim(p_repo), ''), public.gen_invite_code(), auth.uid())
    returning id into oid;
  insert into public.office_members (office_id, user_id, login, is_admin, access, name, dept, role)
    values (oid, auth.uid(), me, true, 'active', coalesce(nullif(trim(p_display), ''), nullif(me, ''), 'Me'),
            coalesce(p_dept, ''), coalesce(trim(p_role), ''));
  return oid;
end $$;

create or replace function public.join_office(p_code text) returns json
language plpgsql security definer set search_path = '' as $$
declare
  o public.offices;
  have text;
  me text := coalesce(public.my_github_login(), '');
begin
  if auth.uid() is null then raise exception 'Sign in first.'; end if;
  select * into o from public.offices where invite_code = upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
  if not found then raise exception 'That invite code doesn''t work. Ask for a new one.'; end if;
  select m.access into have from public.office_members m where m.office_id = o.id and m.user_id = auth.uid();
  if have is null then
    have := case when o.require_approval then 'pending' else 'active' end;
    insert into public.office_members (office_id, user_id, login, access, name)
      values (o.id, auth.uid(), me, have, coalesce(nullif(me, ''), 'New teammate'));
  end if;
  return json_build_object('office_id', o.id, 'name', o.name, 'access', have);
end $$;

create or replace function public.new_invite_code(oid uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare code text;
begin
  if not public.is_office_admin(oid) then raise exception 'Only an admin can do that.'; end if;
  code := public.gen_invite_code();
  update public.offices set invite_code = code where id = oid;
  return code;
end $$;

-- Members may edit their own profile; only admins change admin rights or let people in.
create or replace function public.guard_member_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.office_id <> old.office_id or new.user_id <> old.user_id then raise exception 'Not allowed.'; end if;
  if (new.is_admin <> old.is_admin or new.access <> old.access) and not public.is_office_admin(old.office_id) then
    raise exception 'Only an admin can change that.';
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists guard_member_update on public.office_members;
create trigger guard_member_update before update on public.office_members
  for each row execute function public.guard_member_update();

-- Any member may set the topic and repo; name, colour, invite code and approval are admin-only.
create or replace function public.guard_office_update() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (new.name <> old.name or new.color <> old.color or new.invite_code <> old.invite_code
      or new.require_approval <> old.require_approval or new.created_by is distinct from old.created_by)
     and not public.is_office_admin(old.id) then
    raise exception 'Only an admin can change that.';
  end if;
  return new;
end $$;
drop trigger if exists guard_office_update on public.offices;
create trigger guard_office_update before update on public.offices
  for each row execute function public.guard_office_update();

revoke all on function public.my_github_login(), public.gen_invite_code(), public.office_access(uuid),
  public.is_office_member(uuid), public.is_office_admin(uuid),
  public.create_office(text, text, text, text, text, text), public.join_office(text), public.new_invite_code(uuid)
  from public, anon;
grant execute on function public.my_github_login(), public.office_access(uuid), public.is_office_member(uuid),
  public.is_office_admin(uuid), public.create_office(text, text, text, text, text, text), public.join_office(text),
  public.new_invite_code(uuid)
  to authenticated;

-- ---------- Table access for signed-in users (rows are still filtered by the policies below) ----------
grant usage on schema public to authenticated;
grant select, update on public.offices to authenticated;
grant select, update, delete on public.office_members to authenticated;
grant select, insert, update, delete on public.items to authenticated;
revoke all on public.offices, public.office_members, public.items from anon;

alter table public.offices enable row level security;
alter table public.office_members enable row level security;
alter table public.items enable row level security;

drop policy if exists "members see their offices" on public.offices;
create policy "members see their offices" on public.offices for select to authenticated
  using (public.office_access(id) is not null);
drop policy if exists "members update their office" on public.offices;
create policy "members update their office" on public.offices for update to authenticated
  using (public.is_office_member(id)) with check (public.is_office_member(id));

drop policy if exists "see office members" on public.office_members;
create policy "see office members" on public.office_members for select to authenticated
  using (public.is_office_member(office_id) or user_id = auth.uid());
drop policy if exists "edit own profile or admin" on public.office_members;
create policy "edit own profile or admin" on public.office_members for update to authenticated
  using (user_id = auth.uid() or public.is_office_admin(office_id))
  with check (user_id = auth.uid() or public.is_office_admin(office_id));
drop policy if exists "leave or admin removes" on public.office_members;
create policy "leave or admin removes" on public.office_members for delete to authenticated
  using (user_id = auth.uid() or public.is_office_admin(office_id));

drop policy if exists "members use items" on public.items;
create policy "members use items" on public.items for all to authenticated
  using (public.is_office_member(office_id)) with check (public.is_office_member(office_id));

-- ---------- Realtime ----------
do $$
declare t text;
begin
  foreach t in array array['offices', 'office_members', 'items'] loop
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ---------- Upgrade from v1 (one shared office) ----------
-- Each v1 profile becomes the admin of a new office holding the old topic, repo and items. Then v1 tables go.
do $$
declare
  p record;
  oid uuid;
  old_topic jsonb := '{"text": "Set the topic of the day", "meta": ""}';
  old_repo text := '';
begin
  if to_regclass('public.profiles') is null then return; end if;
  if to_regclass('public.office') is not null then
    execute 'select topic, coalesce(settings->>''repo'', '''') from public.office where id = 1' into old_topic, old_repo;
  end if;
  for p in execute 'select * from public.profiles order by updated_at' loop
    if not exists (select 1 from public.office_members m where m.user_id = p.id) then
      insert into public.offices (name, color, repo, topic, invite_code, created_by)
        values ('My office', '#7C3AED', coalesce(old_repo, ''), coalesce(old_topic, '{}'::jsonb), public.gen_invite_code(), p.id)
        returning id into oid;
      insert into public.office_members (office_id, user_id, login, is_admin, access, name, dept, role, doing, status)
        values (oid, p.id, p.login, true, 'active', p.name, p.dept, p.role, p.doing, p.status);
      update public.items set office_id = oid where office_id is null;
    end if;
  end loop;
  drop table if exists public.profiles;
  drop table if exists public.office;
  drop table if exists public.allowed_logins;
  drop function if exists public.is_member();
end $$;

delete from public.items where office_id is null;
alter table public.items alter column office_id set not null;
