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
