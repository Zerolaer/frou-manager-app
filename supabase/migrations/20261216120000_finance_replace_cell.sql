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
