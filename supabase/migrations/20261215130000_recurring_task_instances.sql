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
