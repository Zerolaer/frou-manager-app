-- Sharing of ONE task project (viewer / editor). Nothing outside Tasks changes.
--
-- Model
--   * A task inside a project always belongs to the project owner (tasks_items.user_id),
--     whoever typed it; tasks_items.created_by remembers the author. Revoking a member
--     therefore removes all of their access, including to tasks they created.
--   * The owner policies stay `auth.uid() = user_id`. Members get additive policies.
--   * Memberships and invites are written only by the SECURITY DEFINER functions below.
--
-- Requires 20261004180000_canonical_schema.sql and 20261202120000_task_board_status.sql.
-- Tests: supabase/tests/tasks_project_sharing_rls.sql (throwaway database only).
--
-- Before applying, this should return 0 (tasks pointing into someone else's project or task):
--   select count(*) from public.tasks_items t
--   left join public.tasks_projects p on p.id = t.project_id
--   left join public.tasks_items parent on parent.id = t.parent_task_id
--   where (p.user_id is not null and p.user_id <> t.user_id)
--      or (parent.user_id is not null and parent.user_id <> t.user_id);

begin;

alter table public.tasks_items
  add column if not exists created_by uuid references auth.users(id) on delete set null;

-- ── Tables ────────────────────────────────────────────────────────────────────

create table if not exists public.tasks_project_members (
  project_id uuid not null references public.tasks_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('viewer', 'editor')),
  email text not null,
  created_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index if not exists idx_tasks_project_members_user on public.tasks_project_members(user_id);

create table if not exists public.tasks_project_invites (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.tasks_projects(id) on delete cascade,
  email text not null,
  role text not null check (role in ('viewer', 'editor')),
  -- Only the SHA-256 of the link token is stored.
  token_hash text not null unique,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  accepted_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz
);
create index if not exists idx_tasks_project_invites_project on public.tasks_project_invites(project_id);

-- ── Role helpers (SECURITY DEFINER avoids policy recursion) ───────────────────

-- The caller's role in a project: 'owner' | 'editor' | 'viewer' | null.
create or replace function public.tasks_project_role(p_project_id uuid)
returns text
language sql stable security definer set search_path = '' as $$
  select case when p.user_id = auth.uid() then 'owner' else m.role end
  from public.tasks_projects p
  left join public.tasks_project_members m on m.project_id = p.id and m.user_id = auth.uid()
  where p.id = p_project_id
$$;

-- Owner id of a project, but only for its invited members (null for everyone else).
create or replace function public.tasks_project_shared_owner(p_project_id uuid)
returns uuid
language sql stable security definer set search_path = '' as $$
  select p.user_id
  from public.tasks_projects p
  join public.tasks_project_members m on m.project_id = p.id and m.user_id = auth.uid()
  where p.id = p_project_id
$$;

-- ── Integrity rules RLS cannot express (old vs new values, cascades) ──────────

create or replace function public.tasks_items_share_guard()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  project_owner uuid;
  old_todos jsonb := '[]'::jsonb;
begin
  -- Also fires for cascaded subtask deletes, which bypass RLS.
  if tg_op = 'DELETE' then
    if uid is not null and old.user_id <> uid and old.created_by is distinct from uid then
      raise exception 'tasks_share: only the project owner can delete tasks created by others'
        using errcode = '42501';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if uid is not null then
      new.created_by := uid;
      if new.project_id is not null then
        select p.user_id into project_owner from public.tasks_projects p where p.id = new.project_id;
        -- Outsiders are rejected by RLS right after this (the row is no longer theirs).
        if project_owner is not null then
          new.user_id := project_owner;
        end if;
      end if;
      if new.parent_task_id is not null and not exists (
        select 1 from public.tasks_items t
        where t.id = new.parent_task_id
          and t.user_id = new.user_id
          and (new.user_id = uid or t.project_id = new.project_id)
      ) then
        raise exception 'tasks_share: parent task is not available' using errcode = '42501';
      end if;
    end if;
  else
    old_todos := coalesce(old.todos, '[]'::jsonb);

    if new.created_by is distinct from old.created_by then
      -- Only ON DELETE SET NULL (author's account removed) may change the author.
      if not (new.created_by is null and old.created_by is not null
              and not exists (select 1 from auth.users u where u.id = old.created_by)) then
        new.created_by := old.created_by;
      end if;
    end if;

    if uid is null then
      return new;
    end if;

    if new.user_id is distinct from old.user_id then
      raise exception 'tasks_share: task ownership cannot be changed' using errcode = '42501';
    end if;

    if new.project_id is distinct from old.project_id
       -- ON DELETE SET NULL of a removed project stays allowed.
       and not (new.project_id is null
                and not exists (select 1 from public.tasks_projects p where p.id = old.project_id)) then
      if uid <> old.user_id then
        raise exception 'tasks_share: only the owner can move a task' using errcode = '42501';
      end if;
      if new.project_id is not null and not exists (
        select 1 from public.tasks_projects p where p.id = new.project_id and p.user_id = old.user_id
      ) then
        raise exception 'tasks_share: tasks can only move between your own projects' using errcode = '42501';
      end if;
    end if;

    if uid <> old.user_id then
      if new.id is distinct from old.id
         or new.recurring_task_id is distinct from old.recurring_task_id
         or new.parent_task_id is distinct from old.parent_task_id
         or new.created_at is distinct from old.created_at then
        raise exception 'tasks_share: this field is reserved for the owner' using errcode = '42501';
      end if;
    elsif new.parent_task_id is distinct from old.parent_task_id
          and new.parent_task_id is not null
          and not exists (
            select 1 from public.tasks_items t where t.id = new.parent_task_id and t.user_id = new.user_id
          ) then
      raise exception 'tasks_share: parent task is not available' using errcode = '42501';
    end if;
  end if;

  -- A member must not link a checklist item to a task outside the shared project:
  -- the owner's app would copy that task's data into the shared one.
  if uid is not null and uid <> new.user_id and new.todos is distinct from old_todos then
    if jsonb_typeof(new.todos) is distinct from 'array' then
      raise exception 'tasks_share: checklist must be a list' using errcode = '42501';
    end if;
    if exists (
      select 1 from jsonb_array_elements(new.todos) as item
      where item->>'taskId' is not null
        and not (old_todos @> jsonb_build_array(jsonb_build_object('taskId', item->>'taskId')))
        and not exists (
          select 1 from public.tasks_items t
          where t.id::text = item->>'taskId'
            and t.user_id = new.user_id
            and t.project_id = new.project_id
        )
    ) then
      raise exception 'tasks_share: linked subtask is not in this project' using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

-- Name sorts after trg_tasks_items_set_user, so it has the last word on user_id.
drop trigger if exists trg_tasks_items_share_guard on public.tasks_items;
create trigger trg_tasks_items_share_guard
  before insert or update or delete on public.tasks_items
  for each row execute function public.tasks_items_share_guard();

-- A recurring series (owner-private) must not target someone else's project.
create or replace function public.recurring_tasks_share_guard()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and new.project_id is not null and not exists (
    select 1 from public.tasks_projects p where p.id = new.project_id and p.user_id = new.user_id
  ) then
    raise exception 'tasks_share: recurring tasks are limited to your own projects' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_recurring_tasks_share_guard on public.recurring_tasks;
create trigger trg_recurring_tasks_share_guard
  before insert or update of project_id, user_id on public.recurring_tasks
  for each row execute function public.recurring_tasks_share_guard();

-- ── Policies ──────────────────────────────────────────────────────────────────

-- Permissive policies are OR-ed together, so a forgotten legacy one would widen
-- member access. Rebuild the two shared tables from a clean slate.
do $$
declare
  pol record;
begin
  for pol in
    select policyname, tablename from pg_policies
    where schemaname = 'public'
      and tablename in ('tasks_projects', 'tasks_items', 'tasks_project_members', 'tasks_project_invites')
  loop
    execute format('drop policy %I on public.%I', pol.policyname, pol.tablename);
  end loop;
end $$;

alter table public.tasks_projects enable row level security;
alter table public.tasks_items enable row level security;
alter table public.tasks_project_members enable row level security;
alter table public.tasks_project_invites enable row level security;

-- Projects: owner unchanged; members read the one row.
create policy "tasks_projects_select_own" on public.tasks_projects for select using (auth.uid() = user_id);
create policy "tasks_projects_insert_own" on public.tasks_projects for insert with check (auth.uid() = user_id);
create policy "tasks_projects_update_own" on public.tasks_projects for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "tasks_projects_delete_own" on public.tasks_projects for delete using (auth.uid() = user_id);
create policy "tasks_projects_select_shared" on public.tasks_projects for select to authenticated
  using (public.tasks_project_role(id) in ('viewer', 'editor'));

-- Tasks: owner unchanged.
create policy "tasks_items_select_own" on public.tasks_items for select using (auth.uid() = user_id);
create policy "tasks_items_insert_own" on public.tasks_items for insert with check (auth.uid() = user_id);
create policy "tasks_items_update_own" on public.tasks_items for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "tasks_items_delete_own" on public.tasks_items for delete using (auth.uid() = user_id);

-- Tasks: members.
create policy "tasks_items_select_shared" on public.tasks_items for select to authenticated
  using (user_id = public.tasks_project_shared_owner(project_id));
create policy "tasks_items_insert_editor" on public.tasks_items for insert to authenticated
  with check (
    public.tasks_project_role(project_id) = 'editor'
    and user_id = public.tasks_project_shared_owner(project_id)
    and created_by = auth.uid()
    and recurring_task_id is null
  );
create policy "tasks_items_update_editor" on public.tasks_items for update to authenticated
  using (
    public.tasks_project_role(project_id) = 'editor'
    and user_id = public.tasks_project_shared_owner(project_id)
  )
  with check (
    public.tasks_project_role(project_id) = 'editor'
    and user_id = public.tasks_project_shared_owner(project_id)
  );
create policy "tasks_items_delete_editor" on public.tasks_items for delete to authenticated
  using (
    public.tasks_project_role(project_id) = 'editor'
    and user_id = public.tasks_project_shared_owner(project_id)
    and created_by = auth.uid()
  );

-- Memberships and invites: read-only for clients.
create policy "tasks_project_members_select" on public.tasks_project_members for select to authenticated
  using (user_id = auth.uid() or public.tasks_project_role(project_id) = 'owner');
create policy "tasks_project_invites_select_owner" on public.tasks_project_invites for select to authenticated
  using (public.tasks_project_role(project_id) = 'owner');

revoke all on public.tasks_project_members from anon, authenticated;
revoke all on public.tasks_project_invites from anon, authenticated;
grant select on public.tasks_project_members to authenticated;
-- token_hash is deliberately not readable.
grant select (id, project_id, email, role, expires_at, created_at, accepted_at, revoked_at)
  on public.tasks_project_invites to authenticated;

-- ── Sharing API ───────────────────────────────────────────────────────────────

create or replace function public.tasks_share_create_invite(p_project_id uuid, p_email text, p_role text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(p_email));
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  v_expires timestamptz := now() + interval '7 days';
begin
  if public.tasks_project_role(p_project_id) is distinct from 'owner' then
    raise exception 'tasks_share:forbidden' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('viewer', 'editor') then
    raise exception 'tasks_share:invalid_role' using errcode = '22023';
  end if;
  if v_email is null or v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'tasks_share:invalid_email' using errcode = '22023';
  end if;
  if exists (select 1 from auth.users u where u.id = auth.uid() and lower(u.email) = v_email) then
    raise exception 'tasks_share:own_email' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.tasks_project_members m where m.project_id = p_project_id and m.email = v_email
  ) then
    raise exception 'tasks_share:already_member' using errcode = '22023';
  end if;

  -- One live link per project + email.
  update public.tasks_project_invites
     set revoked_at = now()
   where project_id = p_project_id and email = v_email and accepted_at is null and revoked_at is null;

  insert into public.tasks_project_invites (project_id, email, role, token_hash, expires_at)
  values (p_project_id, v_email, p_role, encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), v_expires);

  return jsonb_build_object('token', v_token, 'expires_at', v_expires);
end;
$$;

-- Preview (p_accept = false) or accept (true). Project details are returned only to the invited email.
create or replace function public.tasks_share_invite(p_token text, p_accept boolean default false)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  v_email text;
  v_confirmed timestamptz;
  inv public.tasks_project_invites%rowtype;
  v_name text;
  v_owner uuid;
begin
  if uid is null then
    return jsonb_build_object('status', 'signin');
  end if;

  select * into inv from public.tasks_project_invites i
   where i.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
     for update;
  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;

  select lower(u.email), u.email_confirmed_at into v_email, v_confirmed from auth.users u where u.id = uid;
  if v_email is distinct from inv.email then
    return jsonb_build_object('status', 'wrong_account');
  end if;
  if v_confirmed is null then
    return jsonb_build_object('status', 'email_unconfirmed');
  end if;
  if inv.revoked_at is not null then
    return jsonb_build_object('status', 'revoked');
  end if;
  if inv.accepted_at is not null then
    if inv.accepted_by = uid and public.tasks_project_role(inv.project_id) is not null then
      return jsonb_build_object('status', 'already_member', 'project_id', inv.project_id);
    end if;
    return jsonb_build_object('status', 'used');
  end if;
  if inv.expires_at <= now() then
    return jsonb_build_object('status', 'expired');
  end if;

  select p.name, p.user_id into v_name, v_owner from public.tasks_projects p where p.id = inv.project_id;
  if v_owner = uid then
    return jsonb_build_object('status', 'owner', 'project_id', inv.project_id);
  end if;

  if p_accept then
    insert into public.tasks_project_members (project_id, user_id, role, email)
    values (inv.project_id, uid, inv.role, v_email)
    on conflict (project_id, user_id) do update set role = excluded.role, email = excluded.email;
    update public.tasks_project_invites set accepted_at = now(), accepted_by = uid where id = inv.id;
    return jsonb_build_object('status', 'accepted', 'project_id', inv.project_id);
  end if;

  return jsonb_build_object('status', 'ok', 'project_name', v_name, 'role', inv.role);
end;
$$;

create or replace function public.tasks_share_set_role(p_project_id uuid, p_user_id uuid, p_role text)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if public.tasks_project_role(p_project_id) is distinct from 'owner' then
    raise exception 'tasks_share:forbidden' using errcode = '42501';
  end if;
  if p_role is null or p_role not in ('viewer', 'editor') then
    raise exception 'tasks_share:invalid_role' using errcode = '22023';
  end if;
  update public.tasks_project_members set role = p_role
   where project_id = p_project_id and user_id = p_user_id;
end;
$$;

create or replace function public.tasks_share_revoke_member(p_project_id uuid, p_user_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_email text;
begin
  if public.tasks_project_role(p_project_id) is distinct from 'owner' then
    raise exception 'tasks_share:forbidden' using errcode = '42501';
  end if;
  delete from public.tasks_project_members
   where project_id = p_project_id and user_id = p_user_id
   returning email into v_email;
  update public.tasks_project_invites set revoked_at = now()
   where project_id = p_project_id and email = v_email and accepted_at is null and revoked_at is null;
end;
$$;

create or replace function public.tasks_share_revoke_invite(p_invite_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.tasks_project_invites i set revoked_at = now()
   where i.id = p_invite_id
     and i.accepted_at is null
     and i.revoked_at is null
     and public.tasks_project_role(i.project_id) = 'owner';
  if not found then
    raise exception 'tasks_share:forbidden' using errcode = '42501';
  end if;
end;
$$;

-- ── Function privileges (Supabase grants EXECUTE broadly by default) ──────────

revoke all on function public.tasks_items_share_guard() from public, anon, authenticated;
revoke all on function public.recurring_tasks_share_guard() from public, anon, authenticated;

revoke all on function public.tasks_project_role(uuid) from public, anon;
revoke all on function public.tasks_project_shared_owner(uuid) from public, anon;
revoke all on function public.tasks_share_create_invite(uuid, text, text) from public, anon;
revoke all on function public.tasks_share_invite(text, boolean) from public, anon;
revoke all on function public.tasks_share_set_role(uuid, uuid, text) from public, anon;
revoke all on function public.tasks_share_revoke_member(uuid, uuid) from public, anon;
revoke all on function public.tasks_share_revoke_invite(uuid) from public, anon;

grant execute on function public.tasks_project_role(uuid) to authenticated;
grant execute on function public.tasks_project_shared_owner(uuid) to authenticated;
grant execute on function public.tasks_share_create_invite(uuid, text, text) to authenticated;
grant execute on function public.tasks_share_invite(text, boolean) to authenticated;
grant execute on function public.tasks_share_set_role(uuid, uuid, text) to authenticated;
grant execute on function public.tasks_share_revoke_member(uuid, uuid) to authenticated;
grant execute on function public.tasks_share_revoke_invite(uuid) to authenticated;

commit;
