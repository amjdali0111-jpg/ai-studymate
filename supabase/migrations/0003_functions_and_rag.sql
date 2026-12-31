-- =============================================================================
-- AI StudyMate - Migration 0003: Auth Provisioning, RAG Search, Job Queue RPCs
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Automatic profile & default preferences provisioning on signup
-- -----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, avatar_url)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', split_part(coalesce(new.email, ''), '@', 1)),
    new.raw_user_meta_data ->> 'avatar_url'
  )
  on conflict (id) do nothing;

  insert into public.user_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  insert into public.notification_preferences (user_id)
  values (new.id)
  on conflict (user_id) do nothing;

  -- Explicitly record default opted-out AI training consent
  insert into public.training_consents (user_id, opted_in, scope, policy_version, reason)
  values (new.id, false, 'none', '1.0', 'Default privacy setting on account creation');

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- -----------------------------------------------------------------------------
-- 2. Vector Semantic Retrieval (strictly scoped to caller's user_id)
-- -----------------------------------------------------------------------------
create or replace function public.match_document_chunks(
  p_user_id uuid,
  p_query_embedding vector(768),
  p_document_ids uuid[] default null,
  p_match_count integer default 8,
  p_similarity_threshold float default 0.35
)
returns table (
  chunk_id uuid,
  document_id uuid,
  document_title text,
  content text,
  page_number integer,
  slide_number integer,
  timestamp_start_sec numeric,
  timestamp_end_sec numeric,
  section_heading text,
  source_location text,
  similarity float
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.id as chunk_id,
    c.document_id,
    d.title as document_title,
    c.content,
    c.page_number,
    c.slide_number,
    c.timestamp_start_sec,
    c.timestamp_end_sec,
    c.section_heading,
    c.source_location,
    1 - (e.embedding <=> p_query_embedding) as similarity
  from public.document_embeddings e
  join public.document_chunks c on c.id = e.chunk_id
  join public.documents d on d.id = c.document_id
  where e.user_id = p_user_id
    and c.user_id = p_user_id
    and d.user_id = p_user_id
    and d.status = 'ready'
    and (p_document_ids is null or array_length(p_document_ids, 1) is null or c.document_id = any(p_document_ids))
    and (1 - (e.embedding <=> p_query_embedding)) >= p_similarity_threshold
  order by e.embedding <=> p_query_embedding asc
  limit least(greatest(p_match_count, 1), 25);
$$;

-- -----------------------------------------------------------------------------
-- 3. Full-Text Keyword Retrieval (strictly scoped to caller's user_id)
-- -----------------------------------------------------------------------------
create or replace function public.search_document_chunks_fts(
  p_user_id uuid,
  p_query_text text,
  p_document_ids uuid[] default null,
  p_match_count integer default 10
)
returns table (
  chunk_id uuid,
  document_id uuid,
  document_title text,
  content text,
  page_number integer,
  slide_number integer,
  timestamp_start_sec numeric,
  timestamp_end_sec numeric,
  section_heading text,
  source_location text,
  rank float
)
language sql
stable
security definer
set search_path = public
as $$
  select
    c.id as chunk_id,
    c.document_id,
    d.title as document_title,
    c.content,
    c.page_number,
    c.slide_number,
    c.timestamp_start_sec,
    c.timestamp_end_sec,
    c.section_heading,
    c.source_location,
    ts_rank_cd(c.search_vector, websearch_to_tsquery('simple', p_query_text))::float as rank
  from public.document_chunks c
  join public.documents d on d.id = c.document_id
  where c.user_id = p_user_id
    and d.user_id = p_user_id
    and d.status = 'ready'
    and (p_document_ids is null or array_length(p_document_ids, 1) is null or c.document_id = any(p_document_ids))
    and c.search_vector @@ websearch_to_tsquery('simple', p_query_text)
  order by rank desc
  limit least(greatest(p_match_count, 1), 25);
$$;

-- -----------------------------------------------------------------------------
-- 4. Safe Atomic Background Job Claiming (SKIP LOCKED + Stale Lock Recovery)
-- -----------------------------------------------------------------------------
create or replace function public.claim_next_background_job(
  p_worker_id text,
  p_stale_after_seconds integer default 180
)
returns setof public.background_jobs
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job_id uuid;
begin
  -- Recover stale locked/running jobs whose worker timed out (serverless-safe)
  update public.background_jobs
  set status = case when attempts >= max_attempts then 'dead_letter'::public.job_status else 'pending'::public.job_status end,
      locked_by = null,
      locked_at = null,
      last_error = coalesce(last_error, 'Recovered from stale worker lock')
  where status in ('locked', 'running')
    and locked_at < timezone('utc', now()) - make_interval(secs => p_stale_after_seconds);

  select id into v_job_id
  from public.background_jobs
  where status = 'pending'
    and run_after <= timezone('utc', now())
  order by priority asc, created_at asc
  for update skip locked
  limit 1;

  if v_job_id is null then
    return;
  end if;

  return query
  update public.background_jobs
  set status = 'locked',
      locked_by = p_worker_id,
      locked_at = timezone('utc', now()),
      attempts = attempts + 1
  where id = v_job_id
  returning *;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5. Atomic Monthly Quota Counter Increment (Server-side only)
-- -----------------------------------------------------------------------------
create or replace function public.increment_user_ai_usage(
  p_user_id uuid,
  p_requests integer default 1,
  p_tokens bigint default 0
)
returns public.user_usage
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period date := date_trunc('month', timezone('utc', now()))::date;
  v_row public.user_usage;
begin
  insert into public.user_usage (user_id, period_month, ai_requests, ai_tokens)
  values (p_user_id, v_period, p_requests, p_tokens)
  on conflict (user_id, period_month) do update
  set ai_requests = public.user_usage.ai_requests + excluded.ai_requests,
      ai_tokens = public.user_usage.ai_tokens + excluded.ai_tokens,
      updated_at = timezone('utc', now())
  returning * into v_row;

  return v_row;
end;
$$;

-- Restrict security-definer RPC execution strictly to service_role (never anon or authenticated callers)
revoke execute on function public.match_document_chunks(uuid, vector, uuid[], integer, float) from public, anon, authenticated;
revoke execute on function public.search_document_chunks_fts(uuid, text, uuid[], integer) from public, anon, authenticated;
revoke execute on function public.claim_next_background_job(text, integer) from public, anon, authenticated;
revoke execute on function public.increment_user_ai_usage(uuid, integer, bigint) from public, anon, authenticated;

grant execute on function public.match_document_chunks(uuid, vector, uuid[], integer, float) to service_role;
grant execute on function public.search_document_chunks_fts(uuid, text, uuid[], integer) to service_role;
grant execute on function public.claim_next_background_job(text, integer) to service_role;
grant execute on function public.increment_user_ai_usage(uuid, integer, bigint) to service_role;
