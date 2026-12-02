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
