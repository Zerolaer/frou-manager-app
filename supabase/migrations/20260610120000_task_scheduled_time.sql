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
