-- =============================================================================
-- AI StudyMate - Migration 0004: Security Hardening & DB-Backed Rate Limits
-- =============================================================================

-- 1. Enforce strict service_role-only execution on security-definer retrieval RPCs
--    (Prevents any authenticated user from passing a foreign p_user_id)
revoke execute on function public.match_document_chunks(uuid, vector, uuid[], integer, float) from public, anon, authenticated;
revoke execute on function public.search_document_chunks_fts(uuid, text, uuid[], integer) from public, anon, authenticated;
grant execute on function public.match_document_chunks(uuid, vector, uuid[], integer, float) to service_role;
grant execute on function public.search_document_chunks_fts(uuid, text, uuid[], integer) to service_role;

-- 2. Serverless-safe Postgres sliding/fixed-window rate limit table
create table if not exists public.rate_limits (
  key text primary key,
  window_start timestamptz not null default timezone('utc', now()),
  request_count integer not null default 1
);

alter table public.rate_limits enable row level security;

-- No client policies: accessed strictly by service_role via security-definer RPC
create or replace function public.check_and_increment_rate_limit(
  p_key text,
  p_max_requests integer,
  p_window_seconds integer
)
returns table (
  allowed boolean,
  remaining integer,
  retry_after_seconds integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := timezone('utc', now());
  v_window_start timestamptz;
  v_count integer;
begin
  insert into public.rate_limits (key, window_start, request_count)
  values (p_key, v_now, 1)
  on conflict (key) do update
  set
    window_start = case
      when public.rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now
      then v_now
      else public.rate_limits.window_start
    end,
    request_count = case
      when public.rate_limits.window_start + make_interval(secs => p_window_seconds) <= v_now
      then 1
      else public.rate_limits.request_count + 1
    end
  returning public.rate_limits.window_start, public.rate_limits.request_count
  into v_window_start, v_count;

  if v_count > p_max_requests then
    return query select
      false,
      0,
      greatest(1, ceil(extract(epoch from (v_window_start + make_interval(secs => p_window_seconds) - v_now)))::integer);
  else
    return query select
      true,
      greatest(0, p_max_requests - v_count),
      0;
  end if;
end;
$$;

revoke execute on function public.check_and_increment_rate_limit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.check_and_increment_rate_limit(text, integer, integer) to service_role;
