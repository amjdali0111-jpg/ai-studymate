-- =============================================================================
-- AI StudyMate - Migration 0002: Row Level Security (RLS) & Private Storage
-- =============================================================================
-- Strict multi-tenant isolation: one user can NEVER access another user's
-- private profiles, documents, chunks, embeddings, conversations, quizzes,
-- flashcards, study plans, analytics, or notifications.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Security-definer authorization helpers
-- -----------------------------------------------------------------------------
create or replace function public.has_admin_role(required_role text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.admin_roles ar on ar.id = ur.role_id
    where ur.user_id = auth.uid()
      and ar.slug = required_role
  );
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.admin_roles ar on ar.id = ur.role_id
    where ur.user_id = auth.uid()
      and ar.slug in ('super_admin', 'admin', 'support')
  );
$$;

create or replace function public.has_permission(perm_key text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.admin_permissions ap on ap.role_id = ur.role_id
    where ur.user_id = auth.uid()
      and ap.permission_key = perm_key
  );
$$;

-- -----------------------------------------------------------------------------
-- 2. Enable RLS on ALL public tables
-- -----------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.user_preferences enable row level security;
alter table public.notification_preferences enable row level security;
alter table public.training_consents enable row level security;
alter table public.admin_roles enable row level security;
alter table public.admin_permissions enable row level security;
alter table public.user_roles enable row level security;
alter table public.document_folders enable row level security;
alter table public.documents enable row level security;
alter table public.document_processing_jobs enable row level security;
alter table public.document_pages enable row level security;
alter table public.document_chunks enable row level security;
alter table public.document_embeddings enable row level security;
alter table public.conversations enable row level security;
alter table public.messages enable row level security;
alter table public.quizzes enable row level security;
alter table public.quiz_questions enable row level security;
alter table public.quiz_attempts enable row level security;
alter table public.quiz_answers enable row level security;
alter table public.flashcard_decks enable row level security;
alter table public.flashcards enable row level security;
alter table public.flashcard_reviews enable row level security;
alter table public.study_plans enable row level security;
alter table public.study_sessions enable row level security;
alter table public.learning_analytics enable row level security;
alter table public.notifications enable row level security;
alter table public.support_tickets enable row level security;
alter table public.support_messages enable row level security;
alter table public.usage_quotas enable row level security;
alter table public.user_usage enable row level security;
alter table public.ai_providers enable row level security;
alter table public.provider_usage enable row level security;
alter table public.audit_logs enable row level security;
alter table public.background_jobs enable row level security;

-- -----------------------------------------------------------------------------
-- 3. Profile & Preferences Policies
-- -----------------------------------------------------------------------------
create policy "profiles_select_own_or_staff" on public.profiles
  for select using (auth.uid() = id or public.has_permission('users.read'));

create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id)
  with check (
    auth.uid() = id
    and account_status = (select p.account_status from public.profiles p where p.id = auth.uid())
  );

create policy "profiles_admin_update" on public.profiles
  for update using (public.has_permission('users.manage'))
  with check (public.has_permission('users.manage'));

create policy "user_preferences_own" on public.user_preferences
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "notification_preferences_own" on public.notification_preferences
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "training_consents_select_own" on public.training_consents
  for select using (auth.uid() = user_id);

create policy "training_consents_insert_own" on public.training_consents
  for insert with check (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 4. RBAC Tables
-- -----------------------------------------------------------------------------
create policy "admin_roles_select_staff" on public.admin_roles
  for select using (public.is_staff());

create policy "admin_permissions_select_staff" on public.admin_permissions
  for select using (public.is_staff());

create policy "user_roles_select_own_or_super" on public.user_roles
  for select using (auth.uid() = user_id or public.has_permission('roles.manage'));

create policy "user_roles_manage_super" on public.user_roles
  for all using (public.has_permission('roles.manage'))
  with check (public.has_permission('roles.manage'));

-- -----------------------------------------------------------------------------
-- 5. Strict Owner-Only Policies for Private Educational Data
--    (Admins do NOT get broad read access to private user content!)
-- -----------------------------------------------------------------------------
create policy "document_folders_own" on public.document_folders
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "documents_own" on public.documents
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "document_processing_jobs_select_own" on public.document_processing_jobs
  for select using (auth.uid() = user_id);

create policy "document_pages_select_own" on public.document_pages
  for select using (auth.uid() = user_id);

create policy "document_chunks_select_own" on public.document_chunks
  for select using (auth.uid() = user_id);

create policy "document_embeddings_select_own" on public.document_embeddings
  for select using (auth.uid() = user_id);

create policy "conversations_own" on public.conversations
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "messages_own" on public.messages
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "quizzes_own" on public.quizzes
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "quiz_questions_own" on public.quiz_questions
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "quiz_attempts_own" on public.quiz_attempts
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "quiz_answers_own" on public.quiz_answers
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "flashcard_decks_own" on public.flashcard_decks
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "flashcards_own" on public.flashcards
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "flashcard_reviews_own" on public.flashcard_reviews
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "study_plans_own" on public.study_plans
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "study_sessions_own" on public.study_sessions
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "learning_analytics_own" on public.learning_analytics
  for all using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "notifications_select_own" on public.notifications
  for select using (auth.uid() = user_id);

create policy "notifications_update_own" on public.notifications
  for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "notifications_delete_own" on public.notifications
  for delete using (auth.uid() = user_id);

-- -----------------------------------------------------------------------------
-- 6. Support Tickets Policies
-- -----------------------------------------------------------------------------
create policy "support_tickets_select" on public.support_tickets
  for select using (auth.uid() = user_id or public.has_permission('tickets.read'));

create policy "support_tickets_insert_own" on public.support_tickets
  for insert with check (auth.uid() = user_id);

create policy "support_tickets_update_staff" on public.support_tickets
  for update using (public.has_permission('tickets.respond'))
  with check (public.has_permission('tickets.respond'));

create policy "support_messages_select" on public.support_messages
  for select using (
    (
      not is_internal_note
      and exists (
        select 1 from public.support_tickets t
        where t.id = ticket_id and t.user_id = auth.uid()
      )
    )
    or public.has_permission('tickets.read')
  );

create policy "support_messages_insert_user" on public.support_messages
  for insert with check (
    sender_id = auth.uid()
    and not is_internal_note
    and exists (
      select 1 from public.support_tickets t
      where t.id = ticket_id and t.user_id = auth.uid()
    )
  );

create policy "support_messages_insert_staff" on public.support_messages
  for insert with check (
    sender_id = auth.uid()
    and public.has_permission('tickets.respond')
  );

-- -----------------------------------------------------------------------------
-- 7. Quotas, Usage, AI Providers, Audit Logs, Jobs
-- -----------------------------------------------------------------------------
create policy "usage_quotas_select" on public.usage_quotas
  for select using (
    user_id is null
    or auth.uid() = user_id
    or public.has_permission('quotas.read')
  );

create policy "usage_quotas_manage_global" on public.usage_quotas
  for all using (user_id is null and public.has_permission('quotas.global'))
  with check (user_id is null and public.has_permission('quotas.global'));

create policy "usage_quotas_manage_user" on public.usage_quotas
  for all using (user_id is not null and public.has_permission('quotas.user'))
  with check (user_id is not null and public.has_permission('quotas.user'));

create policy "user_usage_select_own_or_admin" on public.user_usage
  for select using (auth.uid() = user_id or public.has_permission('quotas.read'));

create policy "ai_providers_select_admin" on public.ai_providers
  for select using (public.has_permission('providers.read'));

create policy "ai_providers_manage_super" on public.ai_providers
  for all using (public.has_permission('providers.manage'))
  with check (public.has_permission('providers.manage'));

create policy "provider_usage_select_admin" on public.provider_usage
  for select using (public.has_permission('monitoring.read'));

create policy "audit_logs_select_admin" on public.audit_logs
  for select using (public.has_permission('audit.read'));

create policy "background_jobs_select_own_or_admin" on public.background_jobs
  for select using (auth.uid() = user_id or public.has_permission('jobs.manage'));

-- -----------------------------------------------------------------------------
-- 8. Private Supabase Storage Buckets & Policies
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'study-materials',
  'study-materials',
  false,
  20971520,
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain',
    'image/jpeg',
    'image/png',
    'audio/mpeg',
    'audio/wav',
    'audio/x-wav'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'avatars',
  'avatars',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Storage objects are keyed strictly as `<auth.uid()>/<document_id>/<safe_filename>`
create policy "study_materials_select_own" on storage.objects
  for select using (
    bucket_id = 'study-materials'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "study_materials_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'study-materials'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "study_materials_update_own" on storage.objects
  for update using (
    bucket_id = 'study-materials'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "study_materials_delete_own" on storage.objects
  for delete using (
    bucket_id = 'study-materials'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "avatars_select_own" on storage.objects
  for select using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "avatars_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create policy "avatars_delete_own" on storage.objects
  for delete using (
    bucket_id = 'avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
