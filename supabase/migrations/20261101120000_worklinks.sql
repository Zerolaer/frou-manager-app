-- ============================================================================
-- WORKLINKS — группы ссылок и ярлыки (закладки) с запуском группы одним кликом
-- ============================================================================

create table if not exists public.worklinks_groups (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  color text,
  position integer,
  created_at timestamptz not null default now()
);

create index if not exists idx_worklinks_groups_user_id on public.worklinks_groups(user_id);
create index if not exists idx_worklinks_groups_position on public.worklinks_groups(user_id, position);

alter table public.worklinks_groups enable row level security;
drop policy if exists "worklinks_groups_select_own" on public.worklinks_groups;
drop policy if exists "worklinks_groups_insert_own" on public.worklinks_groups;
drop policy if exists "worklinks_groups_update_own" on public.worklinks_groups;
drop policy if exists "worklinks_groups_delete_own" on public.worklinks_groups;
create policy "worklinks_groups_select_own" on public.worklinks_groups for select using (auth.uid() = user_id);
create policy "worklinks_groups_insert_own" on public.worklinks_groups for insert with check (auth.uid() = user_id);
create policy "worklinks_groups_update_own" on public.worklinks_groups for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "worklinks_groups_delete_own" on public.worklinks_groups for delete using (auth.uid() = user_id);

create table if not exists public.worklinks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  group_id uuid references public.worklinks_groups(id) on delete set null,
  title text not null default '',
  url text not null,
  pinned boolean not null default false,
  position integer,
  open_count integer not null default 0,
  last_opened_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_worklinks_user_id on public.worklinks(user_id);
create index if not exists idx_worklinks_group_id on public.worklinks(group_id);
create index if not exists idx_worklinks_position on public.worklinks(user_id, group_id, position);

drop trigger if exists trg_worklinks_updated_at on public.worklinks;
create trigger trg_worklinks_updated_at
  before update on public.worklinks
  for each row execute function public.set_updated_at();

alter table public.worklinks enable row level security;
drop policy if exists "worklinks_select_own" on public.worklinks;
drop policy if exists "worklinks_insert_own" on public.worklinks;
drop policy if exists "worklinks_update_own" on public.worklinks;
drop policy if exists "worklinks_delete_own" on public.worklinks;
create policy "worklinks_select_own" on public.worklinks for select using (auth.uid() = user_id);
create policy "worklinks_insert_own" on public.worklinks for insert with check (auth.uid() = user_id);
create policy "worklinks_update_own" on public.worklinks for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "worklinks_delete_own" on public.worklinks for delete using (auth.uid() = user_id);
