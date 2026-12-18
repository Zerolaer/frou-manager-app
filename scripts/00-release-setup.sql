-- ─────────────────────────────────────────────────────────────────────────────
-- FROVO Manager — release setup (GENERATED — do not edit by hand)
-- ─────────────────────────────────────────────────────────────────────────────
-- Built by scripts/build-release-setup.mjs from supabase/migrations (the source of truth).
-- Idempotent: safe to run again on a database that already has some or all of it.
--
-- Preferred: `supabase db push` (tracks applied migrations).
-- Alternative: Supabase Dashboard → SQL Editor → paste this whole file → Run.
--
-- Included migrations, in order:
--   • 20260610120000_task_scheduled_time.sql
--   • 20261004180000_canonical_schema.sql
--   • 20261101120000_worklinks.sql
--   • 20261202120000_task_board_status.sql
--   • 20261212120000_tasks_project_sharing.sql
--   • 20261215120000_ai_usage_quota.sql
--   • 20261215130000_recurring_task_instances.sql
--   • 20261216120000_finance_replace_cell.sql
--   • 20261216130000_notes_content_preview.sql
--   • 20261218120000_mcp_rate_limit.sql
--   • 20261218130000_rls_performance.sql
-- ─────────────────────────────────────────────────────────────────────────────

-- ═════════════════════════════════════════════════════════════════════════════
-- 20260610120000_task_scheduled_time.sql
-- ═════════════════════════════════════════════════════════════════════════════

-- Approximate scheduled time for tasks (displayed in tag block UI)
--
-- Guarded: on a fresh database this migration runs before 20261004180000_canonical_schema.sql
-- creates tasks_items / recurring_tasks (that migration also adds scheduled_time), so it must be
-- a no-op there instead of failing `supabase db reset` / new environments.
do $$
begin
  if to_regclass('public.tasks_items') is not null then
    alter table public.tasks_items add column if not exists scheduled_time text;
    comment on column public.tasks_items.scheduled_time is 'Optional HH:mm scheduled time for the task';
  end if;
  if to_regclass('public.recurring_tasks') is not null then
    alter table public.recurring_tasks add column if not exists scheduled_time text;
    comment on column public.recurring_tasks.scheduled_time is 'Optional HH:mm scheduled time copied to generated tasks';
  end if;
end $$;

-- ═════════════════════════════════════════════════════════════════════════════
-- 20261004180000_canonical_schema.sql
-- ═════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- FROVO Manager — единый release-setup
-- ─────────────────────────────────────────────────────────────────────────────
-- Назначение: создаёт ВСЮ схему БД, нужную приложению, плюс RLS-политики,
-- индексы и триггеры. Полностью идемпотентен — можно гонять много раз,
-- ничего не сломает (используется CREATE ... IF NOT EXISTS, ADD COLUMN IF NOT
-- EXISTS, DROP POLICY IF EXISTS перед CREATE POLICY).
--
-- Как применять:
--   Supabase Dashboard → SQL Editor → New query → вставить весь файл → Run.
--
-- Что охватывает:
--   • tasks_projects, tasks_items, recurring_tasks
--   • finance_categories, finance_entries
--   • notes, notes_folders
--   • habits, habit_entries
--   • invoice_folders, invoice_client_templates, invoice_from_templates,
--     invoices, invoice_items
--   • canvas_projects
-- ─────────────────────────────────────────────────────────────────────────────

-- pgcrypto нужен для gen_random_uuid()
create extension if not exists pgcrypto;

-- ============================================================================
-- УТИЛИТЫ
-- ============================================================================

-- Универсальный триггер обновления updated_at
create or replace function public.set_updated_at()
returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- Триггер для notes/notes_folders/etc — автоматически проставляет user_id из auth.uid(),
-- если клиент не передал. Это нужно, потому что часть кода создаёт записи без user_id.
create or replace function public.set_user_id_from_auth()
returns trigger
language plpgsql as $$
begin
  if new.user_id is null then
    new.user_id = auth.uid();
  end if;
  return new;
end;
$$;

-- ============================================================================
-- TASKS — projects, items, recurring
-- ============================================================================

create table if not exists public.tasks_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  color text,
  position integer,
  created_at timestamptz not null default now()
);

create index if not exists idx_tasks_projects_user_id on public.tasks_projects(user_id);
create index if not exists idx_tasks_projects_position on public.tasks_projects(user_id, position);

alter table public.tasks_projects enable row level security;
drop policy if exists "tasks_projects_select_own" on public.tasks_projects;
drop policy if exists "tasks_projects_insert_own" on public.tasks_projects;
drop policy if exists "tasks_projects_update_own" on public.tasks_projects;
drop policy if exists "tasks_projects_delete_own" on public.tasks_projects;
create policy "tasks_projects_select_own" on public.tasks_projects for select using (auth.uid() = user_id);
create policy "tasks_projects_insert_own" on public.tasks_projects for insert with check (auth.uid() = user_id);
create policy "tasks_projects_update_own" on public.tasks_projects for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "tasks_projects_delete_own" on public.tasks_projects for delete using (auth.uid() = user_id);


create table if not exists public.recurring_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  description text default '',
  priority text default 'normal',
  tag text default '',
  scheduled_time text,
  todos jsonb not null default '[]'::jsonb,
  project_id uuid references public.tasks_projects(id) on delete set null,
  recurrence_type text,
  recurrence_interval integer default 1,
  recurrence_day_of_week integer,
  recurrence_day_of_month integer,
  recurrence_month_of_year integer,
  start_date date,
  end_date date,
  next_occurrence date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_recurring_tasks_user_id on public.recurring_tasks(user_id);
create index if not exists idx_recurring_tasks_active on public.recurring_tasks(user_id, is_active);

alter table public.recurring_tasks enable row level security;
drop policy if exists "recurring_tasks_select_own" on public.recurring_tasks;
drop policy if exists "recurring_tasks_insert_own" on public.recurring_tasks;
drop policy if exists "recurring_tasks_update_own" on public.recurring_tasks;
drop policy if exists "recurring_tasks_delete_own" on public.recurring_tasks;
create policy "recurring_tasks_select_own" on public.recurring_tasks for select using (auth.uid() = user_id);
create policy "recurring_tasks_insert_own" on public.recurring_tasks for insert with check (auth.uid() = user_id);
create policy "recurring_tasks_update_own" on public.recurring_tasks for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "recurring_tasks_delete_own" on public.recurring_tasks for delete using (auth.uid() = user_id);

drop trigger if exists trg_recurring_tasks_updated_at on public.recurring_tasks;
create trigger trg_recurring_tasks_updated_at
  before update on public.recurring_tasks
  for each row execute function public.set_updated_at();


create table if not exists public.tasks_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.tasks_projects(id) on delete set null,
  parent_task_id uuid references public.tasks_items(id) on delete cascade,
  recurring_task_id uuid references public.recurring_tasks(id) on delete set null,
  title text not null,
  description text,
  date date,
  start_date date,
  due_date date,
  position integer not null default 0,
  priority text default 'normal',
  tag text,
  scheduled_time text,
  todos jsonb not null default '[]'::jsonb,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- На случай, если таблица уже существовала со старой структурой — подмажем недостающее.
alter table public.tasks_items add column if not exists parent_task_id uuid references public.tasks_items(id) on delete cascade;
alter table public.tasks_items add column if not exists recurring_task_id uuid references public.recurring_tasks(id) on delete set null;
alter table public.tasks_items add column if not exists start_date date;
alter table public.tasks_items add column if not exists due_date date;
alter table public.tasks_items add column if not exists todos jsonb not null default '[]'::jsonb;
alter table public.tasks_items add column if not exists status text not null default 'open';
alter table public.tasks_items add column if not exists tag text;
alter table public.tasks_items add column if not exists scheduled_time text;
alter table public.recurring_tasks add column if not exists scheduled_time text;
-- Старые БД без timestamps: триггер set_updated_at() падает с "record new has no field updated_at"
alter table public.tasks_items add column if not exists created_at timestamptz not null default now();
alter table public.tasks_items add column if not exists updated_at timestamptz not null default now();

create index if not exists idx_tasks_items_user_id on public.tasks_items(user_id);
create index if not exists idx_tasks_items_project_id on public.tasks_items(project_id);
create index if not exists idx_tasks_items_parent_task_id on public.tasks_items(parent_task_id);
create index if not exists idx_tasks_items_recurring_task_id on public.tasks_items(recurring_task_id);
create index if not exists idx_tasks_items_date on public.tasks_items(user_id, date);
create index if not exists idx_tasks_items_status on public.tasks_items(user_id, status);

alter table public.tasks_items enable row level security;
drop policy if exists "tasks_items_select_own" on public.tasks_items;
drop policy if exists "tasks_items_insert_own" on public.tasks_items;
drop policy if exists "tasks_items_update_own" on public.tasks_items;
drop policy if exists "tasks_items_delete_own" on public.tasks_items;
create policy "tasks_items_select_own" on public.tasks_items for select using (auth.uid() = user_id);
create policy "tasks_items_insert_own" on public.tasks_items for insert with check (auth.uid() = user_id);
-- WITH CHECK avoids silent 0-row updates on some Postgres/RLS combos when the row must stay "own"
create policy "tasks_items_update_own" on public.tasks_items
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
create policy "tasks_items_delete_own" on public.tasks_items for delete using (auth.uid() = user_id);

drop trigger if exists trg_tasks_items_updated_at on public.tasks_items;
create trigger trg_tasks_items_updated_at
  before update on public.tasks_items
  for each row execute function public.set_updated_at();

-- Автоматически проставляем user_id из auth.uid(), если клиент его не передал.
drop trigger if exists trg_tasks_items_set_user on public.tasks_items;
create trigger trg_tasks_items_set_user
  before insert on public.tasks_items
  for each row execute function public.set_user_id_from_auth();

-- ============================================================================
-- FINANCE — categories + entries
-- ============================================================================

create table if not exists public.finance_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  parent_id uuid references public.finance_categories(id) on delete set null,
  name text not null,
  type text not null check (type in ('income','expense')),
  created_at timestamptz not null default now()
);

create index if not exists idx_finance_categories_user_id on public.finance_categories(user_id);
create index if not exists idx_finance_categories_type on public.finance_categories(user_id, type);
create index if not exists idx_finance_categories_parent on public.finance_categories(parent_id);

alter table public.finance_categories enable row level security;
drop policy if exists "finance_categories_select_own" on public.finance_categories;
drop policy if exists "finance_categories_insert_own" on public.finance_categories;
drop policy if exists "finance_categories_update_own" on public.finance_categories;
drop policy if exists "finance_categories_delete_own" on public.finance_categories;
create policy "finance_categories_select_own" on public.finance_categories for select using (auth.uid() = user_id);
create policy "finance_categories_insert_own" on public.finance_categories for insert with check (auth.uid() = user_id);
create policy "finance_categories_update_own" on public.finance_categories for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "finance_categories_delete_own" on public.finance_categories for delete using (auth.uid() = user_id);


create table if not exists public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid not null references public.finance_categories(id) on delete cascade,
  year integer not null,
  month integer not null check (month between 1 and 12),
  amount numeric not null default 0,
  currency text default 'EUR',
  included boolean not null default true,
  position integer not null default 0,
  -- Десктоп клиент пишет в `note`, мобильный в `description` — поддерживаем оба
  -- столбца, чтобы существующие данные не потерялись.
  note text,
  description text,
  created_at timestamptz not null default now()
);

create index if not exists idx_finance_entries_user_id on public.finance_entries(user_id);
create index if not exists idx_finance_entries_year_month on public.finance_entries(user_id, year, month);
create index if not exists idx_finance_entries_category on public.finance_entries(category_id);
create index if not exists idx_finance_entries_lookup on public.finance_entries(category_id, year, month);

alter table public.finance_entries enable row level security;
drop policy if exists "finance_entries_select_own" on public.finance_entries;
drop policy if exists "finance_entries_insert_own" on public.finance_entries;
drop policy if exists "finance_entries_update_own" on public.finance_entries;
drop policy if exists "finance_entries_delete_own" on public.finance_entries;
create policy "finance_entries_select_own" on public.finance_entries for select using (auth.uid() = user_id);
create policy "finance_entries_insert_own" on public.finance_entries for insert with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.finance_categories c
    where c.id = finance_entries.category_id and c.user_id = auth.uid()
  )
);
create policy "finance_entries_update_own" on public.finance_entries for update using (auth.uid() = user_id) with check (
  auth.uid() = user_id
  and exists (
    select 1 from public.finance_categories c
    where c.id = finance_entries.category_id and c.user_id = auth.uid()
  )
);
create policy "finance_entries_delete_own" on public.finance_entries for delete using (auth.uid() = user_id);

-- ============================================================================
-- NOTES — folders + notes
-- ============================================================================

create table if not exists public.notes_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  color text,
  position integer,
  created_at timestamptz not null default now()
);

create index if not exists idx_notes_folders_user_id on public.notes_folders(user_id);
create index if not exists idx_notes_folders_position on public.notes_folders(user_id, position);

alter table public.notes_folders enable row level security;
drop policy if exists "notes_folders_select_own" on public.notes_folders;
drop policy if exists "notes_folders_insert_own" on public.notes_folders;
drop policy if exists "notes_folders_update_own" on public.notes_folders;
drop policy if exists "notes_folders_delete_own" on public.notes_folders;
create policy "notes_folders_select_own" on public.notes_folders for select using (auth.uid() = user_id);
create policy "notes_folders_insert_own" on public.notes_folders for insert with check (auth.uid() = user_id);
create policy "notes_folders_update_own" on public.notes_folders for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "notes_folders_delete_own" on public.notes_folders for delete using (auth.uid() = user_id);


create table if not exists public.notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  folder_id uuid references public.notes_folders(id) on delete set null,
  title text not null default '',
  content text not null default '',
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_notes_user_id on public.notes(user_id);
create index if not exists idx_notes_folder_id on public.notes(folder_id);
create index if not exists idx_notes_pinned on public.notes(user_id, pinned);
create index if not exists idx_notes_updated on public.notes(user_id, updated_at desc);

alter table public.notes enable row level security;
drop policy if exists "notes_select_own" on public.notes;
drop policy if exists "notes_insert_own" on public.notes;
drop policy if exists "notes_update_own" on public.notes;
drop policy if exists "notes_delete_own" on public.notes;
create policy "notes_select_own" on public.notes for select using (auth.uid() = user_id);
create policy "notes_insert_own" on public.notes for insert with check (auth.uid() = user_id);
create policy "notes_update_own" on public.notes for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "notes_delete_own" on public.notes for delete using (auth.uid() = user_id);

drop trigger if exists trg_notes_updated_at on public.notes;
create trigger trg_notes_updated_at
  before update on public.notes
  for each row execute function public.set_updated_at();

-- Клиент в `features/notes/api.ts` создаёт заметки без user_id — заполняем из auth.uid()
drop trigger if exists trg_notes_set_user on public.notes;
create trigger trg_notes_set_user
  before insert on public.notes
  for each row execute function public.set_user_id_from_auth();

-- ============================================================================
-- HABITS
-- ============================================================================

create table if not exists public.habits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  type text not null check (type in ('automatic','manual','progress')),
  start_date date not null,
  end_date date,
  initial_value numeric default 0,
  target_value numeric,
  current_value numeric default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_habits_user_id on public.habits(user_id);
create index if not exists idx_habits_type on public.habits(type);

alter table public.habits enable row level security;
drop policy if exists "habits_select_own" on public.habits;
drop policy if exists "habits_insert_own" on public.habits;
drop policy if exists "habits_update_own" on public.habits;
drop policy if exists "habits_delete_own" on public.habits;
create policy "habits_select_own" on public.habits for select using (auth.uid() = user_id);
create policy "habits_insert_own" on public.habits for insert with check (auth.uid() = user_id);
create policy "habits_update_own" on public.habits for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "habits_delete_own" on public.habits for delete using (auth.uid() = user_id);

drop trigger if exists trg_habits_updated_at on public.habits;
create trigger trg_habits_updated_at
  before update on public.habits
  for each row execute function public.set_updated_at();


create table if not exists public.habit_entries (
  id uuid primary key default gen_random_uuid(),
  habit_id uuid not null references public.habits(id) on delete cascade,
  date date not null,
  value numeric,
  created_at timestamptz not null default now(),
  unique (habit_id, date)
);

create index if not exists idx_habit_entries_habit_id on public.habit_entries(habit_id);
create index if not exists idx_habit_entries_date on public.habit_entries(date);
create index if not exists idx_habit_entries_habit_date on public.habit_entries(habit_id, date);

alter table public.habit_entries enable row level security;
drop policy if exists "habit_entries_select_own" on public.habit_entries;
drop policy if exists "habit_entries_insert_own" on public.habit_entries;
drop policy if exists "habit_entries_update_own" on public.habit_entries;
drop policy if exists "habit_entries_delete_own" on public.habit_entries;
create policy "habit_entries_select_own" on public.habit_entries for select using (
  exists (select 1 from public.habits h where h.id = habit_entries.habit_id and h.user_id = auth.uid())
);
create policy "habit_entries_insert_own" on public.habit_entries for insert with check (
  exists (select 1 from public.habits h where h.id = habit_entries.habit_id and h.user_id = auth.uid())
);
create policy "habit_entries_update_own" on public.habit_entries for update using (
  exists (select 1 from public.habits h where h.id = habit_entries.habit_id and h.user_id = auth.uid())
);
create policy "habit_entries_delete_own" on public.habit_entries for delete using (
  exists (select 1 from public.habits h where h.id = habit_entries.habit_id and h.user_id = auth.uid())
);

-- ============================================================================
-- INVOICES — folders, client/from templates, invoices, items
-- ============================================================================

create table if not exists public.invoice_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  color text default '#3b82f6',
  position integer default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_invoice_folders_user_id on public.invoice_folders(user_id);

alter table public.invoice_folders enable row level security;
drop policy if exists "invoice_folders_select_own" on public.invoice_folders;
drop policy if exists "invoice_folders_insert_own" on public.invoice_folders;
drop policy if exists "invoice_folders_update_own" on public.invoice_folders;
drop policy if exists "invoice_folders_delete_own" on public.invoice_folders;
create policy "invoice_folders_select_own" on public.invoice_folders for select using (auth.uid() = user_id);
create policy "invoice_folders_insert_own" on public.invoice_folders for insert with check (auth.uid() = user_id);
create policy "invoice_folders_update_own" on public.invoice_folders for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "invoice_folders_delete_own" on public.invoice_folders for delete using (auth.uid() = user_id);

drop trigger if exists trg_invoice_folders_updated_at on public.invoice_folders;
create trigger trg_invoice_folders_updated_at before update on public.invoice_folders
  for each row execute function public.set_updated_at();


create table if not exists public.invoice_client_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  address text,
  email text,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_invoice_client_templates_user_id on public.invoice_client_templates(user_id);

alter table public.invoice_client_templates enable row level security;
drop policy if exists "invoice_client_templates_select_own" on public.invoice_client_templates;
drop policy if exists "invoice_client_templates_insert_own" on public.invoice_client_templates;
drop policy if exists "invoice_client_templates_update_own" on public.invoice_client_templates;
drop policy if exists "invoice_client_templates_delete_own" on public.invoice_client_templates;
create policy "invoice_client_templates_select_own" on public.invoice_client_templates for select using (auth.uid() = user_id);
create policy "invoice_client_templates_insert_own" on public.invoice_client_templates for insert with check (auth.uid() = user_id);
create policy "invoice_client_templates_update_own" on public.invoice_client_templates for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "invoice_client_templates_delete_own" on public.invoice_client_templates for delete using (auth.uid() = user_id);

drop trigger if exists trg_invoice_client_templates_updated_at on public.invoice_client_templates;
create trigger trg_invoice_client_templates_updated_at before update on public.invoice_client_templates
  for each row execute function public.set_updated_at();


create table if not exists public.invoice_from_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  country text,
  city text,
  province text,
  address_line1 text,
  address_line2 text,
  postal_code text,
  account_number text,
  routing_number text,
  swift_bic text,
  bank_name text,
  bank_address text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_invoice_from_templates_user_id on public.invoice_from_templates(user_id);

alter table public.invoice_from_templates enable row level security;
drop policy if exists "invoice_from_templates_select_own" on public.invoice_from_templates;
drop policy if exists "invoice_from_templates_insert_own" on public.invoice_from_templates;
drop policy if exists "invoice_from_templates_update_own" on public.invoice_from_templates;
drop policy if exists "invoice_from_templates_delete_own" on public.invoice_from_templates;
create policy "invoice_from_templates_select_own" on public.invoice_from_templates for select using (auth.uid() = user_id);
create policy "invoice_from_templates_insert_own" on public.invoice_from_templates for insert with check (auth.uid() = user_id);
create policy "invoice_from_templates_update_own" on public.invoice_from_templates for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "invoice_from_templates_delete_own" on public.invoice_from_templates for delete using (auth.uid() = user_id);

drop trigger if exists trg_invoice_from_templates_updated_at on public.invoice_from_templates;
create trigger trg_invoice_from_templates_updated_at before update on public.invoice_from_templates
  for each row execute function public.set_updated_at();


create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  folder_id uuid references public.invoice_folders(id) on delete set null,
  invoice_number text not null,
  date date not null,
  due_date date not null,
  notes text,
  -- Отправитель (FROM)
  from_name text,
  from_country text,
  from_city text,
  from_province text,
  from_address_line1 text,
  from_address_line2 text,
  from_postal_code text,
  from_account_number text,
  from_routing_number text,
  from_swift_bic text,
  from_bank_name text,
  from_bank_address text,
  -- Клиент (TO)
  client_name text not null,
  client_email text,
  client_address text,
  client_phone text,
  subtotal numeric(10,2) not null default 0,
  tax_rate numeric(5,2) not null default 0,
  tax_amount numeric(10,2) not null default 0,
  total numeric(10,2) not null default 0,
  currency text default 'EUR',
  status text default 'Waiting' check (status in ('Waiting','Paid','Canceled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Защита для случая, когда таблица уже существовала со старой схемой
alter table public.invoices add column if not exists folder_id uuid references public.invoice_folders(id) on delete set null;
alter table public.invoices add column if not exists currency text default 'EUR';
alter table public.invoices add column if not exists status text default 'Waiting';
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'invoices_status_check'
      and conrelid = 'public.invoices'::regclass
  ) then
    alter table public.invoices add constraint invoices_status_check
      check (status in ('Waiting','Paid','Canceled'));
  end if;
end$$;
update public.invoices set status = 'Waiting' where status is null;

create index if not exists idx_invoices_user_id on public.invoices(user_id);
create index if not exists idx_invoices_folder_id on public.invoices(folder_id);
create index if not exists idx_invoices_created_at on public.invoices(created_at desc);

alter table public.invoices enable row level security;
drop policy if exists "invoices_select_own" on public.invoices;
drop policy if exists "invoices_insert_own" on public.invoices;
drop policy if exists "invoices_update_own" on public.invoices;
drop policy if exists "invoices_delete_own" on public.invoices;
create policy "invoices_select_own" on public.invoices for select using (auth.uid() = user_id);
create policy "invoices_insert_own" on public.invoices for insert with check (auth.uid() = user_id);
create policy "invoices_update_own" on public.invoices for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "invoices_delete_own" on public.invoices for delete using (auth.uid() = user_id);

drop trigger if exists trg_invoices_updated_at on public.invoices;
create trigger trg_invoices_updated_at before update on public.invoices
  for each row execute function public.set_updated_at();


create table if not exists public.invoice_items (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references public.invoices(id) on delete cascade,
  description text not null,
  period text,
  quantity numeric(10,2) not null default 1,
  price numeric(10,2) not null default 0,
  price_per_hour numeric(10,2),
  hours numeric(10,2),
  item_type text default 'product',
  position integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.invoice_items add column if not exists period text;
alter table public.invoice_items add column if not exists price_per_hour numeric(10,2);
alter table public.invoice_items add column if not exists hours numeric(10,2);
alter table public.invoice_items add column if not exists item_type text default 'product';

create index if not exists idx_invoice_items_invoice_id on public.invoice_items(invoice_id);
create index if not exists idx_invoice_items_position on public.invoice_items(invoice_id, position);

alter table public.invoice_items enable row level security;
drop policy if exists "invoice_items_select_own" on public.invoice_items;
drop policy if exists "invoice_items_insert_own" on public.invoice_items;
drop policy if exists "invoice_items_update_own" on public.invoice_items;
drop policy if exists "invoice_items_delete_own" on public.invoice_items;
create policy "invoice_items_select_own" on public.invoice_items for select using (
  exists (select 1 from public.invoices i where i.id = invoice_items.invoice_id and i.user_id = auth.uid())
);
create policy "invoice_items_insert_own" on public.invoice_items for insert with check (
  exists (select 1 from public.invoices i where i.id = invoice_items.invoice_id and i.user_id = auth.uid())
);
create policy "invoice_items_update_own" on public.invoice_items for update using (
  exists (select 1 from public.invoices i where i.id = invoice_items.invoice_id and i.user_id = auth.uid())
);
create policy "invoice_items_delete_own" on public.invoice_items for delete using (
  exists (select 1 from public.invoices i where i.id = invoice_items.invoice_id and i.user_id = auth.uid())
);

-- ============================================================================
-- CANVAS
-- ============================================================================

create table if not exists public.canvas_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'Без названия',
  board_state jsonb not null default '{"nodes":[],"edges":[],"viewport":{"tx":80,"ty":72,"scale":1}}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_canvas_projects_user_id on public.canvas_projects(user_id);
create index if not exists idx_canvas_projects_updated_at on public.canvas_projects(updated_at desc);

alter table public.canvas_projects enable row level security;
drop policy if exists "canvas_projects_select_own" on public.canvas_projects;
drop policy if exists "canvas_projects_insert_own" on public.canvas_projects;
drop policy if exists "canvas_projects_update_own" on public.canvas_projects;
drop policy if exists "canvas_projects_delete_own" on public.canvas_projects;
create policy "canvas_projects_select_own" on public.canvas_projects for select using (auth.uid() = user_id);
create policy "canvas_projects_insert_own" on public.canvas_projects for insert with check (auth.uid() = user_id);
create policy "canvas_projects_update_own" on public.canvas_projects for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "canvas_projects_delete_own" on public.canvas_projects for delete using (auth.uid() = user_id);

drop trigger if exists trg_canvas_projects_updated_at on public.canvas_projects;
create trigger trg_canvas_projects_updated_at before update on public.canvas_projects
  for each row execute function public.set_updated_at();

-- ============================================================================
-- ИТОГ
-- ============================================================================

select 'OK' as setup_status, now() as completed_at;

-- ═════════════════════════════════════════════════════════════════════════════
-- 20261101120000_worklinks.sql
-- ═════════════════════════════════════════════════════════════════════════════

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

-- ═════════════════════════════════════════════════════════════════════════════
-- 20261202120000_task_board_status.sql
-- ═════════════════════════════════════════════════════════════════════════════

-- Kanban board for task projects: workflow column + manual order inside a column.
-- `status` (open/closed) stays the source of truth for completion; `board_status = 'done'`
-- is kept in sync with `status = 'closed'` by the app.
alter table public.tasks_items
  add column if not exists board_status text;

alter table public.tasks_items
  add column if not exists board_position double precision;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'tasks_items_board_status_check'
  ) then
    alter table public.tasks_items
      add constraint tasks_items_board_status_check
      check (board_status is null or board_status in ('backlog', 'todo', 'in_progress', 'done'));
  end if;
end $$;

create index if not exists idx_tasks_items_board
  on public.tasks_items(user_id, project_id, board_status);

comment on column public.tasks_items.board_status is 'Kanban column: backlog | todo | in_progress | done (null = todo, or done when status = closed)';
comment on column public.tasks_items.board_position is 'Manual order inside a kanban column (ascending, nulls last)';

-- ═════════════════════════════════════════════════════════════════════════════
-- 20261212120000_tasks_project_sharing.sql
-- ═════════════════════════════════════════════════════════════════════════════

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

-- ═════════════════════════════════════════════════════════════════════════════
-- 20261215120000_ai_usage_quota.sql
-- ═════════════════════════════════════════════════════════════════════════════

-- Durable AI quotas for the OpenAI-backed Edge Functions (finance-ai-chat, canvas-ai-layout).
--
-- The previous limiter lived in Edge isolate memory, which resets whenever an isolate is recycled
-- and is not shared between concurrent isolates. These counters live in Postgres instead:
--   * per user, per UTC day, per feature
--   * global, per UTC day, per feature (a hard ceiling on total spend)
-- The Edge Functions call public.ai_consume_quota() using their server-only role and the verified caller ID before contacting OpenAI.
-- Tables have RLS on and no policies, so they are only reachable through the function.

create table if not exists public.ai_usage_daily (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  feature text not null check (feature in ('finance_chat', 'canvas_layout')),
  requests integer not null default 0,
  primary key (user_id, day, feature)
);

create table if not exists public.ai_usage_global_daily (
  day date not null,
  feature text not null check (feature in ('finance_chat', 'canvas_layout')),
  requests integer not null default 0,
  primary key (day, feature)
);

alter table public.ai_usage_daily enable row level security;
alter table public.ai_usage_global_daily enable row level security;
revoke all on public.ai_usage_daily from anon, authenticated;
revoke all on public.ai_usage_global_daily from anon, authenticated;

-- Returns 'ok', 'user_limit', 'global_limit' or 'unauthenticated'.
-- Only trusted Edge Functions may supply the verified user ID and server-configured limits.
drop function if exists public.ai_consume_quota(text, integer, integer);

create or replace function public.ai_consume_quota(
  p_user_id uuid,
  p_feature text,
  p_user_daily_limit integer,
  p_global_daily_limit integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := p_user_id;
  v_day date := (now() at time zone 'utc')::date;
  v_user_count integer;
  v_global_count integer;
begin
  if v_uid is null then
    return 'unauthenticated';
  end if;

  insert into public.ai_usage_daily as u (user_id, day, feature, requests)
  values (v_uid, v_day, p_feature, 1)
  on conflict (user_id, day, feature) do update set requests = u.requests + 1
  returning u.requests into v_user_count;

  if v_user_count > greatest(p_user_daily_limit, 0) then
    return 'user_limit';
  end if;

  insert into public.ai_usage_global_daily as g (day, feature, requests)
  values (v_day, p_feature, 1)
  on conflict (day, feature) do update set requests = g.requests + 1
  returning g.requests into v_global_count;

  if v_global_count > greatest(p_global_daily_limit, 0) then
    return 'global_limit';
  end if;

  return 'ok';
end;
$$;

revoke execute on function public.ai_consume_quota(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.ai_consume_quota(uuid, text, integer, integer) to service_role;

-- Housekeeping: old rows are useless after a few days.
create index if not exists idx_ai_usage_daily_day on public.ai_usage_daily(day);

-- ═════════════════════════════════════════════════════════════════════════════
-- 20261215130000_recurring_task_instances.sql
-- ═════════════════════════════════════════════════════════════════════════════

-- Recurring task instances: stable identity + forward-only generation.
--
-- Problems this fixes:
--   * Every visit to Tasks regenerated a series from start_date, so a deleted occurrence came back
--     and an occurrence dragged to another day reappeared on its original day.
--   * Nothing stopped two tabs / web + iOS from inserting the same occurrence twice.
--   * The client-side duplicate cleanup grouped by `date`, so it deleted an occurrence that the user
--     had dragged onto a day that already had one.
--
-- Model:
--   * tasks_items.recurrence_date = the slot of the series this row fills (its original date).
--     It never changes when the task is moved; `date` does. Unique per (recurring_task_id, recurrence_date).
--     Set automatically from `date` when a row joins a series, so older clients keep working.
--   * recurring_tasks.generated_until = the last slot ever generated. The app only generates after it,
--     so slots the user deleted are never recreated. Bumped automatically on insert.
--
-- Apply BEFORE deploying the frontend that upserts with on_conflict=recurring_task_id,recurrence_date.

alter table public.tasks_items add column if not exists recurrence_date date;
alter table public.recurring_tasks add column if not exists generated_until date;

comment on column public.tasks_items.recurrence_date is
  'Slot of the recurring series this task fills (its original date; unchanged when the task is moved)';
comment on column public.recurring_tasks.generated_until is
  'Last slot generated for this series; generation only continues after it, so deleted slots stay deleted';

-- Backfill existing series members.
update public.tasks_items
   set recurrence_date = date
 where recurring_task_id is not null
   and recurrence_date is null
   and date is not null;

-- Existing duplicates (same series + same day) would block the unique index. Do not delete anything:
-- keep one row per slot (a completed one if any, else the oldest) and clear the slot of the others,
-- so they stay as ordinary members of the series.
with ranked as (
  select id,
         row_number() over (
           partition by recurring_task_id, recurrence_date
           order by (status = 'closed') desc, created_at asc nulls last, id
         ) as rn
    from public.tasks_items
   where recurring_task_id is not null
     and recurrence_date is not null
)
update public.tasks_items t
   set recurrence_date = null
  from ranked r
 where t.id = r.id
   and r.rn > 1;

-- NULLs are distinct, so tasks outside a series never conflict. Not partial on purpose:
-- PostgREST upsert (on_conflict=recurring_task_id,recurrence_date) needs a plain unique index.
create unique index if not exists uq_tasks_items_recurrence_slot
  on public.tasks_items(recurring_task_id, recurrence_date);

-- The legacy task foreign-reference column is text on some installations and uuid on others.
-- Compare canonical IDs as text without rewriting existing columns.
-- Backfill the generation horizon from what already exists.
update public.recurring_tasks r
   set generated_until = s.max_slot
  from (
    select recurring_task_id, user_id, max(recurrence_date) as max_slot
      from public.tasks_items
     where recurring_task_id is not null
       and recurrence_date is not null
     group by recurring_task_id, user_id
  ) s
 where r.id::text = s.recurring_task_id::text
   and r.user_id = s.user_id
   and (r.generated_until is null or r.generated_until < s.max_slot);

-- Keep recurrence_date in step with series membership.
create or replace function public.tasks_items_set_recurrence_date()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    -- The slot is maintained by this trigger, not editable through the task API.
    -- A normal date-only move never invokes this trigger.
    if auth.uid() is not null
       and new.recurrence_date is distinct from old.recurrence_date then
      raise exception 'The recurrence slot cannot be edited directly' using errcode = '42501';
    end if;
  end if;
  if new.recurring_task_id is null then
    new.recurrence_date := null;
  elsif tg_op = 'INSERT' then
    if new.recurrence_date is null then
      new.recurrence_date := new.date;
    end if;
  elsif new.recurring_task_id is distinct from old.recurring_task_id then
    -- Joined (or moved to) a series: its slot is its current day.
    new.recurrence_date := new.date;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_tasks_items_set_recurrence_date on public.tasks_items;
create trigger trg_tasks_items_set_recurrence_date
  before insert or update of recurring_task_id, recurrence_date on public.tasks_items
  for each row execute function public.tasks_items_set_recurrence_date();

-- Advance generated_until to the latest slot inserted, in one statement-level pass.
-- Only bumps a series owned by the same user as the inserted rows.
create or replace function public.recurring_tasks_bump_generated_until()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.recurring_tasks r
     set generated_until = s.max_slot
    from (
      select recurring_task_id, user_id, max(recurrence_date) as max_slot
        from new_rows
       where recurring_task_id is not null
         and recurrence_date is not null
       group by recurring_task_id, user_id
    ) s
   where r.id::text = s.recurring_task_id::text
     and r.user_id = s.user_id
     and (r.generated_until is null or r.generated_until < s.max_slot);
  return null;
end;
$$;

revoke execute on function public.tasks_items_set_recurrence_date() from public, anon, authenticated;
revoke execute on function public.recurring_tasks_bump_generated_until() from public, anon, authenticated;

drop trigger if exists trg_recurring_tasks_bump_generated_until on public.tasks_items;
create trigger trg_recurring_tasks_bump_generated_until
  after insert on public.tasks_items
  referencing new table as new_rows
  for each statement execute function public.recurring_tasks_bump_generated_until();

-- ═════════════════════════════════════════════════════════════════════════════
-- 20261216120000_finance_replace_cell.sql
-- ═════════════════════════════════════════════════════════════════════════════

-- Atomic "paste into cell": replace every record of one finance cell (category × year × month)
-- in a single transaction. The client used to delete and then insert in two requests without
-- checking the delete, so a failure in between could empty a cell or double it.
--
-- SECURITY INVOKER: the caller's RLS policies on finance_entries still apply.
-- Idempotent: safe to run again.

create or replace function public.finance_replace_cell_entries(
  p_category_id uuid,
  p_year integer,
  p_month integer,
  p_entries jsonb
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_entries jsonb := coalesce(p_entries, '[]'::jsonb);
  v_count integer;
begin
  if v_user is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  if p_month is null or p_month < 1 or p_month > 12 then
    raise exception 'month must be between 1 and 12' using errcode = '22023';
  end if;
  if p_year is null then
    raise exception 'year is required' using errcode = '22023';
  end if;
  if jsonb_typeof(v_entries) <> 'array' then
    raise exception 'entries must be a JSON array' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.finance_categories c
    where c.id = p_category_id and c.user_id = v_user
  ) then
    raise exception 'category not found' using errcode = 'P0002';
  end if;

  -- Two pastes into the same cell at once must not interleave
  perform pg_advisory_xact_lock(hashtextextended(p_category_id::text || ':' || p_year || ':' || p_month, 0));

  delete from public.finance_entries
  where user_id = v_user
    and category_id = p_category_id
    and year = p_year
    and month = p_month;

  insert into public.finance_entries (user_id, category_id, year, month, amount, currency, note, included, position)
  select
    v_user,
    p_category_id,
    p_year,
    p_month,
    coalesce((e ->> 'amount')::numeric, 0),
    coalesce(nullif(e ->> 'currency', ''), 'EUR'),
    e ->> 'note',
    coalesce((e ->> 'included')::boolean, true),
    (ord - 1)::integer
  from jsonb_array_elements(v_entries) with ordinality as t(e, ord);

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.finance_replace_cell_entries(uuid, integer, integer, jsonb) from public, anon;
grant execute on function public.finance_replace_cell_entries(uuid, integer, integer, jsonb) to authenticated;

-- ═════════════════════════════════════════════════════════════════════════════
-- 20261216130000_notes_content_preview.sql
-- ═════════════════════════════════════════════════════════════════════════════

-- Notes list without the full text: the list used to `select('*')` every note's whole content
-- (and stopped at 500 notes). A short generated preview is enough for the cards; the editor
-- loads the full content when a note is opened.
--
-- Idempotent: safe to run again.

alter table public.notes
  add column if not exists content_preview text
  generated always as (left(content, 600)) stored;

-- Keyset-friendly order for the paged list: pinned first, then most recently updated
create index if not exists idx_notes_user_list
  on public.notes (user_id, pinned desc, updated_at desc, id);

-- ═════════════════════════════════════════════════════════════════════════════
-- 20261218120000_mcp_rate_limit.sql
-- ═════════════════════════════════════════════════════════════════════════════

-- Durable rate limit for the remote MCP endpoint (Edge Function `mcp`, used by ChatGPT / claude.ai).
--
-- Every MCP request runs real database queries as the user, and a misbehaving or looping AI client
-- can fire them nonstop. Counters live in Postgres so they hold across Edge isolates:
--   * per user, per minute (bursts)
--   * per user, per UTC day (sustained abuse)
-- The Edge Function calls public.mcp_consume_rate() with its server-only role and the caller ID it has
-- already verified. The table has RLS on and no policies, so it is only reachable through the function.

create table if not exists public.mcp_rate_counters (
  user_id uuid not null references auth.users(id) on delete cascade,
  window_kind text not null check (window_kind in ('minute', 'day')),
  window_start timestamptz not null,
  requests integer not null default 0,
  primary key (user_id, window_kind, window_start)
);

alter table public.mcp_rate_counters enable row level security;
revoke all on public.mcp_rate_counters from anon, authenticated;

-- Returns 'ok', 'minute_limit', 'day_limit' or 'unauthenticated'.
create or replace function public.mcp_consume_rate(
  p_user_id uuid,
  p_per_minute integer,
  p_per_day integer
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_minute timestamptz := date_trunc('minute', now());
  v_day timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  v_minute_count integer;
  v_day_count integer;
begin
  if p_user_id is null then
    return 'unauthenticated';
  end if;

  insert into public.mcp_rate_counters as c (user_id, window_kind, window_start, requests)
  values (p_user_id, 'minute', v_minute, 1)
  on conflict (user_id, window_kind, window_start) do update set requests = c.requests + 1
  returning c.requests into v_minute_count;

  if v_minute_count > greatest(p_per_minute, 0) then
    return 'minute_limit';
  end if;

  insert into public.mcp_rate_counters as c (user_id, window_kind, window_start, requests)
  values (p_user_id, 'day', v_day, 1)
  on conflict (user_id, window_kind, window_start) do update set requests = c.requests + 1
  returning c.requests into v_day_count;

  -- Housekeeping, once per user per minute: drop this user's finished windows.
  if v_minute_count = 1 then
    delete from public.mcp_rate_counters
    where user_id = p_user_id
      and ((window_kind = 'minute' and window_start < v_minute)
        or (window_kind = 'day' and window_start < v_day));
  end if;

  if v_day_count > greatest(p_per_day, 0) then
    return 'day_limit';
  end if;

  return 'ok';
end;
$$;

revoke execute on function public.mcp_consume_rate(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.mcp_consume_rate(uuid, integer, integer) to service_role;

-- ═════════════════════════════════════════════════════════════════════════════
-- 20261218130000_rls_performance.sql
-- ═════════════════════════════════════════════════════════════════════════════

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
