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
