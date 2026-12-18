-- RLS and index clean-up (Supabase performance + security advisors).
--
-- Production collected two or three copies of every "own rows" policy from old setup
-- scripts (finance_entries had nine). Postgres OR-s every permissive policy, and each
-- one called auth.uid() once per row. This rebuilds one policy per action with the
-- uid read once per query (`(select auth.uid())`), drops identical indexes, adds the
-- missing foreign-key indexes and closes two function warnings.
--
-- Access stays the same: owners see and change their own rows, invited members of a
-- shared task project keep exactly the rights from 20261212120000_tasks_project_sharing.
-- Policies move from role `public` to `authenticated`; anon never matched them anyway
-- (auth.uid() is null without a session).
--
-- Idempotent: safe to run again. Tables that do not exist are skipped.

-- ── Helpers (pg_temp: gone when the session ends) ─────────────────────────────

create or replace function pg_temp.drop_policies(p_table text)
returns void language plpgsql as $$
declare
  pol record;
begin
  for pol in select policyname from pg_policies where schemaname = 'public' and tablename = p_table loop
    execute format('drop policy %I on public.%I', pol.policyname, p_table);
  end loop;
end $$;

-- One policy per action. `p_owner` is the SQL that is true for the caller's own rows.
create or replace function pg_temp.own_policies(p_table text, p_owner text)
returns void language plpgsql as $$
begin
  if to_regclass(format('public.%I', p_table)) is null then
    return;
  end if;
  perform pg_temp.drop_policies(p_table);
  execute format('alter table public.%I enable row level security', p_table);
  execute format('create policy %I on public.%I for select to authenticated using (%s)', p_table || '_select', p_table, p_owner);
  execute format('create policy %I on public.%I for insert to authenticated with check (%s)', p_table || '_insert', p_table, p_owner);
  execute format('create policy %I on public.%I for update to authenticated using (%s) with check (%s)', p_table || '_update', p_table, p_owner, p_owner);
  execute format('create policy %I on public.%I for delete to authenticated using (%s)', p_table || '_delete', p_table, p_owner);
end $$;

-- ── Tables owned through user_id ──────────────────────────────────────────────

select pg_temp.own_policies(t, '(select auth.uid()) = user_id')
from unnest(array[
  'canvas_projects',
  'finance_categories',
  'finance_entries',
  'notes',
  'notes_folders',
  'recurring_tasks',
  'worklinks',
  'worklinks_groups',
  'habits',
  'invoices',
  'invoice_folders',
  'invoice_client_templates',
  'invoice_from_templates',
  -- legacy tables from early versions, kept for their data
  'finance_data',
  'finance_values',
  'folders',
  'goals',
  'goal_items',
  'goal_habit_logs',
  'projects',
  'subscriptions',
  'tasks',
  'transactions'
]) as t;

select pg_temp.own_policies('profiles', '(select auth.uid()) = id');

-- ── Tables owned through a parent row ─────────────────────────────────────────

select pg_temp.own_policies(
  'habit_entries',
  'exists (select 1 from public.habits h where h.id = habit_entries.habit_id and h.user_id = (select auth.uid()))'
);

select pg_temp.own_policies(
  'invoice_items',
  'exists (select 1 from public.invoices i where i.id = invoice_items.invoice_id and i.user_id = (select auth.uid()))'
);

-- ── Shared task projects ──────────────────────────────────────────────────────
-- Same rules as 20261212120000, with owner and member branches in one policy per action.

select pg_temp.drop_policies(t)
from unnest(array['tasks_projects', 'tasks_items', 'tasks_project_members', 'tasks_project_invites']) as t;

alter table public.tasks_projects enable row level security;
alter table public.tasks_items enable row level security;
alter table public.tasks_project_members enable row level security;
alter table public.tasks_project_invites enable row level security;

create policy "tasks_projects_select" on public.tasks_projects for select to authenticated
  using ((select auth.uid()) = user_id or public.tasks_project_role(id) in ('viewer', 'editor'));
create policy "tasks_projects_insert" on public.tasks_projects for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "tasks_projects_update" on public.tasks_projects for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "tasks_projects_delete" on public.tasks_projects for delete to authenticated
  using ((select auth.uid()) = user_id);

create policy "tasks_items_select" on public.tasks_items for select to authenticated
  using (
    (select auth.uid()) = user_id
    or user_id = public.tasks_project_shared_owner(project_id)
  );
create policy "tasks_items_insert" on public.tasks_items for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    or (
      public.tasks_project_role(project_id) = 'editor'
      and user_id = public.tasks_project_shared_owner(project_id)
      and created_by = (select auth.uid())
      and recurring_task_id is null
    )
  );
create policy "tasks_items_update" on public.tasks_items for update to authenticated
  using (
    (select auth.uid()) = user_id
    or (
      public.tasks_project_role(project_id) = 'editor'
      and user_id = public.tasks_project_shared_owner(project_id)
    )
  )
  with check (
    (select auth.uid()) = user_id
    or (
      public.tasks_project_role(project_id) = 'editor'
      and user_id = public.tasks_project_shared_owner(project_id)
    )
  );
create policy "tasks_items_delete" on public.tasks_items for delete to authenticated
  using (
    (select auth.uid()) = user_id
    or (
      public.tasks_project_role(project_id) = 'editor'
      and user_id = public.tasks_project_shared_owner(project_id)
      and created_by = (select auth.uid())
    )
  );

create policy "tasks_project_members_select" on public.tasks_project_members for select to authenticated
  using (user_id = (select auth.uid()) or public.tasks_project_role(project_id) = 'owner');
create policy "tasks_project_invites_select_owner" on public.tasks_project_invites for select to authenticated
  using (public.tasks_project_role(project_id) = 'owner');

-- ── Indexes ───────────────────────────────────────────────────────────────────

-- Identical copies left by old setup scripts; the kept twin is named in the comment.
drop index if exists public.canvas_projects_updated_at_idx;        -- idx_canvas_projects_updated_at
drop index if exists public.canvas_projects_user_id_idx;           -- idx_canvas_projects_user_id
drop index if exists public.finance_categories_parent_idx;         -- idx_finance_categories_parent
drop index if exists public.finance_categories_user;               -- idx_finance_categories_user_id
drop index if exists public.idx_finance_entries_category_id;       -- idx_finance_entries_category
drop index if exists public.idx_finance_entries_category_year_month; -- idx_finance_entries_lookup
drop index if exists public.finance_entries_user_year;             -- idx_finance_entries_user_year_month
drop index if exists public.notes_folder_id_idx;                   -- idx_notes_folder_id
drop index if exists public.notes_folders_user_id_idx;             -- idx_notes_folders_user_id
drop index if exists public.idx_tasks_parent_task_id;              -- idx_tasks_items_parent_task_id
drop index if exists public.idx_notes_user_pinned_updated;         -- prefix of idx_notes_user_list

-- Foreign keys without an index (deleting a user scans these tables otherwise).
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'tasks_items' and column_name = 'created_by') then
    create index if not exists idx_tasks_items_created_by on public.tasks_items(created_by);
  end if;
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'tasks_project_invites' and column_name = 'accepted_by') then
    create index if not exists idx_tasks_project_invites_accepted_by on public.tasks_project_invites(accepted_by);
  end if;
end $$;

-- ── Functions ─────────────────────────────────────────────────────────────────

do $$
declare
  fn text;
begin
  -- Trigger functions with a mutable search_path. Their bodies only use now() and auth.uid().
  foreach fn in array array[
    'public.tg_set_updated_at()',
    'public.update_notes_folders_updated_at()',
    'public.set_updated_at()',
    'public.update_updated_at_column()',
    'public.set_user_id_from_auth()',
    'public.update_recurring_tasks_updated_at()'
  ] loop
    if to_regprocedure(fn) is not null then
      execute format('alter function %s set search_path = %L', fn, '');
    end if;
  end loop;

  -- SECURITY DEFINER trigger functions were callable as /rest/v1/rpc/…. Triggers do not
  -- need EXECUTE to fire, so nobody needs it.
  foreach fn in array array[
    'public.set_note_user_id()',
    'public.set_tasks_items_user()',
    'public.set_user_id_on_tasks_items()'
  ] loop
    if to_regprocedure(fn) is not null then
      execute format('revoke execute on function %s from public, anon, authenticated', fn);
    end if;
  end loop;
end $$;
