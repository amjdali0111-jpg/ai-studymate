-- =============================================================================
-- AI StudyMate - Migration 0001: Core Relational & Vector Schema
-- =============================================================================
-- Designed for Supabase PostgreSQL + pgvector (free-tier compatible).
-- Production database starts empty of user/demo data. Only system reference
-- definitions (admin_roles, admin_permissions, default usage_quotas, and
-- non-secret AI provider metadata) are initialized here.
-- =============================================================================

create extension if not exists "pgcrypto";
create extension if not exists "vector";

-- -----------------------------------------------------------------------------
-- 1. Custom ENUM types
-- -----------------------------------------------------------------------------
do $$ begin
  create type public.document_status as enum ('uploaded', 'queued', 'processing', 'ready', 'failed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.conversation_mode as enum ('chat', 'tutor');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.message_role as enum ('user', 'assistant', 'system');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.evidence_status as enum ('grounded', 'insufficient', 'abstention', 'system');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.question_type as enum ('mcq', 'true_false', 'fill_blank', 'short_answer', 'essay', 'matching');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.grading_mode as enum ('immediate', 'final');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.attempt_status as enum ('in_progress', 'submitted', 'graded');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.grading_method as enum ('auto', 'ai_rubric', 'manual');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.flashcard_status as enum ('new', 'learning', 'review', 'mastered');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.study_plan_status as enum ('active', 'paused', 'completed', 'archived');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.study_session_type as enum ('reading', 'tutor', 'quiz', 'flashcards', 'review', 'summary');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.study_session_status as enum ('planned', 'in_progress', 'completed', 'skipped', 'rescheduled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.notification_category as enum (
    'due_reviews',
    'daily_goals',
    'file_processing',
    'plan_reminders',
    'weekly_summaries'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.ticket_status as enum ('open', 'in_progress', 'waiting_user', 'resolved', 'closed');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.ticket_priority as enum ('low', 'normal', 'high', 'urgent');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.job_status as enum ('pending', 'locked', 'running', 'completed', 'failed', 'dead_letter');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.account_status as enum ('active', 'disabled', 'banned', 'deletion_pending');
exception when duplicate_object then null; end $$;

-- -----------------------------------------------------------------------------
-- 2. Shared updated_at trigger helper
-- -----------------------------------------------------------------------------
create or replace function public.handle_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3. User Accounts, Preferences, Consent
-- -----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  avatar_url text,
  learning_level text not null default 'beginner' check (learning_level in ('beginner', 'intermediate', 'advanced')),
  learning_goals text[] not null default '{}',
  account_status public.account_status not null default 'active',
  banned_reason text,
  last_active_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_profiles_email on public.profiles (email);
create index if not exists idx_profiles_status on public.profiles (account_status);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.handle_updated_at();

create table if not exists public.user_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  interface_language text not null default 'en' check (interface_language in ('en', 'ar')),
  ai_question_language text not null default 'auto' check (ai_question_language in ('auto', 'en', 'ar')),
  ai_answer_language text not null default 'auto' check (ai_answer_language in ('auto', 'en', 'ar')),
  explanation_level text not null default 'intermediate' check (explanation_level in ('simple', 'intermediate', 'advanced')),
  theme text not null default 'light' check (theme in ('light', 'dark', 'system')),
  font_size text not null default 'medium' check (font_size in ('small', 'medium', 'large', 'xlarge')),
  reduced_motion boolean not null default false,
  high_contrast boolean not null default false,
  keyboard_shortcuts_enabled boolean not null default true,
  onboarding_completed boolean not null default false,
  onboarding_step integer not null default 0 check (onboarding_step >= 0 and onboarding_step <= 5),
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_user_preferences_updated_at
  before update on public.user_preferences
  for each row execute function public.handle_updated_at();

create table if not exists public.notification_preferences (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  due_reviews boolean not null default true,
  daily_goals boolean not null default true,
  file_processing boolean not null default true,
  plan_reminders boolean not null default true,
  weekly_summaries boolean not null default true,
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_notification_preferences_updated_at
  before update on public.notification_preferences
  for each row execute function public.handle_updated_at();

-- Explicit append-only consent history for optional AI training participation.
-- Training is disabled by default; no shared-model training pipeline runs unless
-- explicitly configured and explicitly consented to.
create table if not exists public.training_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  opted_in boolean not null default false,
  scope text not null default 'none' check (scope in ('none', 'anonymized_feedback', 'future_model_improvement')),
  policy_version text not null default '1.0',
  reason text,
  changed_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_training_consents_user_time
  on public.training_consents (user_id, changed_at desc);

-- -----------------------------------------------------------------------------
-- 4. RBAC (Admin Roles & Permissions)
-- -----------------------------------------------------------------------------
create table if not exists public.admin_roles (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug in ('super_admin', 'admin', 'support')),
  display_name text not null,
  description text not null default '',
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.admin_permissions (
  id uuid primary key default gen_random_uuid(),
  role_id uuid not null references public.admin_roles(id) on delete cascade,
  permission_key text not null,
  unique (role_id, permission_key)
);

create table if not exists public.user_roles (
  user_id uuid not null references public.profiles(id) on delete cascade,
  role_id uuid not null references public.admin_roles(id) on delete cascade,
  granted_by uuid references public.profiles(id) on delete set null,
  granted_at timestamptz not null default timezone('utc', now()),
  primary key (user_id, role_id)
);

-- -----------------------------------------------------------------------------
-- 5. Documents, Folders, Pages, Chunks, Embeddings (pgvector)
-- -----------------------------------------------------------------------------
create table if not exists public.document_folders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  parent_id uuid references public.document_folders(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, parent_id, name)
);

create index if not exists idx_folders_user on public.document_folders (user_id);

create trigger trg_folders_updated_at
  before update on public.document_folders
  for each row execute function public.handle_updated_at();

create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  folder_id uuid references public.document_folders(id) on delete set null,
  title text not null check (char_length(title) between 1 and 240),
  original_filename text not null,
  storage_path text not null unique,
  mime_type text not null,
  file_extension text not null check (file_extension in ('pdf', 'docx', 'pptx', 'txt', 'jpg', 'jpeg', 'png', 'mp3', 'wav')),
  file_size_bytes bigint not null check (file_size_bytes > 0),
  file_hash_sha256 text,
  status public.document_status not null default 'uploaded',
  error_code text,
  error_message text,
  retry_count integer not null default 0,
  page_count integer,
  word_count integer,
  duration_seconds numeric(10, 2),
  detected_language text,
  summary_cache jsonb not null default '{}'::jsonb,
  metadata jsonb not null default '{}'::jsonb,
  processed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_documents_user_created on public.documents (user_id, created_at desc);
create index if not exists idx_documents_user_folder on public.documents (user_id, folder_id);
create index if not exists idx_documents_user_status on public.documents (user_id, status);
create index if not exists idx_documents_user_ext on public.documents (user_id, file_extension);

create trigger trg_documents_updated_at
  before update on public.documents
  for each row execute function public.handle_updated_at();

create table if not exists public.document_processing_jobs (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  stage text not null check (stage in ('queued', 'extract', 'ocr', 'transcribe', 'normalize', 'chunk', 'embed', 'index', 'finalize')),
  status public.job_status not null default 'pending',
  attempt_count integer not null default 0,
  max_attempts integer not null default 3,
  error_message text,
  metadata jsonb not null default '{}'::jsonb,
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_doc_proc_jobs_doc on public.document_processing_jobs (document_id, created_at desc);
create index if not exists idx_doc_proc_jobs_user on public.document_processing_jobs (user_id);

create table if not exists public.document_pages (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  page_number integer,
  slide_number integer,
  timestamp_start_sec numeric(10, 2),
  timestamp_end_sec numeric(10, 2),
  section_heading text,
  content text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_document_pages_doc_page on public.document_pages (document_id, page_number, slide_number);
create index if not exists idx_document_pages_user on public.document_pages (user_id);

create table if not exists public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  page_id uuid references public.document_pages(id) on delete set null,
  user_id uuid not null references public.profiles(id) on delete cascade,
  chunk_index integer not null,
  content text not null,
  token_count integer not null default 0,
  page_number integer,
  slide_number integer,
  timestamp_start_sec numeric(10, 2),
  timestamp_end_sec numeric(10, 2),
  section_heading text,
  source_location text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  search_vector tsvector generated always as (to_tsvector('simple', coalesce(section_heading, '') || ' ' || content)) stored,
  created_at timestamptz not null default timezone('utc', now()),
  unique (document_id, chunk_index)
);

create index if not exists idx_chunks_user_doc on public.document_chunks (user_id, document_id);
create index if not exists idx_chunks_fts on public.document_chunks using gin (search_vector);

-- Unified 768-dim vector column (compatible with Gemini text-embedding-004 and OpenAI text-embedding-3-small w/ dimensions=768)
create table if not exists public.document_embeddings (
  id uuid primary key default gen_random_uuid(),
  chunk_id uuid not null unique references public.document_chunks(id) on delete cascade,
  document_id uuid not null references public.documents(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  provider text not null,
  model text not null,
  dimensions integer not null default 768 check (dimensions = 768),
  embedding vector(768) not null,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_embeddings_user_doc on public.document_embeddings (user_id, document_id);
create index if not exists idx_embeddings_hnsw
  on public.document_embeddings
  using hnsw (embedding vector_cosine_ops)
  with (m = 16, ef_construction = 64);

-- -----------------------------------------------------------------------------
-- 6. Conversations, AI Tutor, Messages
-- -----------------------------------------------------------------------------
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  document_id uuid references public.documents(id) on delete cascade,
  title text not null default 'New Conversation' check (char_length(title) between 1 and 200),
  mode public.conversation_mode not null default 'chat',
  explanation_level text not null default 'intermediate' check (explanation_level in ('simple', 'intermediate', 'advanced')),
  question_language text not null default 'auto' check (question_language in ('auto', 'en', 'ar')),
  answer_language text not null default 'auto' check (answer_language in ('auto', 'en', 'ar')),
  tutor_state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_conversations_user_doc on public.conversations (user_id, document_id, updated_at desc);

create trigger trg_conversations_updated_at
  before update on public.conversations
  for each row execute function public.handle_updated_at();

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role public.message_role not null,
  content text not null,
  citations jsonb not null default '[]'::jsonb,
  evidence_status public.evidence_status not null default 'system',
  provider text,
  model text,
  tokens_in integer not null default 0,
  tokens_out integer not null default 0,
  latency_ms integer,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_messages_conversation on public.messages (conversation_id, created_at asc);
create index if not exists idx_messages_user on public.messages (user_id);

-- -----------------------------------------------------------------------------
-- 7. Quizzes & Examinations (6 Question Types)
-- -----------------------------------------------------------------------------
create table if not exists public.quizzes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  document_id uuid references public.documents(id) on delete set null,
  title text not null check (char_length(title) between 1 and 240),
  description text not null default '',
  language text not null default 'en' check (language in ('en', 'ar')),
  difficulty text not null default 'intermediate' check (difficulty in ('easy', 'intermediate', 'hard', 'mixed')),
  grading_mode public.grading_mode not null default 'final',
  passing_score numeric(5, 2) not null default 70 check (passing_score >= 0 and passing_score <= 100),
  time_limit_minutes integer check (time_limit_minutes is null or time_limit_minutes > 0),
  randomize_questions boolean not null default false,
  randomize_options boolean not null default false,
  total_questions integer not null default 0,
  config jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_quizzes_user on public.quizzes (user_id, created_at desc);

create trigger trg_quizzes_updated_at
  before update on public.quizzes
  for each row execute function public.handle_updated_at();

create table if not exists public.quiz_questions (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  question_index integer not null,
  question_type public.question_type not null,
  prompt text not null,
  options jsonb not null default '[]'::jsonb,
  correct_answer jsonb not null,
  rubric jsonb not null default '{}'::jsonb,
  explanation text not null default '',
  topic text not null default 'General',
  difficulty text not null default 'intermediate' check (difficulty in ('easy', 'intermediate', 'hard')),
  points numeric(6, 2) not null default 1 check (points > 0),
  source_citation jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  unique (quiz_id, question_index)
);

create index if not exists idx_quiz_questions_quiz on public.quiz_questions (quiz_id, question_index);

create table if not exists public.quiz_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.quizzes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  status public.attempt_status not null default 'in_progress',
  grading_mode public.grading_mode not null default 'final',
  score_earned numeric(8, 2) not null default 0,
  score_total numeric(8, 2) not null default 0,
  percentage numeric(5, 2) not null default 0,
  passed boolean,
  duration_seconds integer,
  question_order jsonb not null default '[]'::jsonb,
  summary jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default timezone('utc', now()),
  submitted_at timestamptz
);

create index if not exists idx_quiz_attempts_user on public.quiz_attempts (user_id, started_at desc);
create index if not exists idx_quiz_attempts_quiz on public.quiz_attempts (quiz_id);

create table if not exists public.quiz_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.quiz_attempts(id) on delete cascade,
  question_id uuid not null references public.quiz_questions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  user_answer jsonb,
  is_correct boolean,
  score_earned numeric(6, 2) not null default 0,
  score_max numeric(6, 2) not null default 1,
  feedback text,
  grading_method public.grading_method not null default 'auto',
  graded_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  unique (attempt_id, question_id)
);

create index if not exists idx_quiz_answers_attempt on public.quiz_answers (attempt_id);

-- -----------------------------------------------------------------------------
-- 8. Flashcards & Spaced Repetition (SM-2)
-- -----------------------------------------------------------------------------
create table if not exists public.flashcard_decks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  document_id uuid references public.documents(id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '',
  topic text not null default 'General',
  language text not null default 'en' check (language in ('en', 'ar')),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_flashcard_decks_user on public.flashcard_decks (user_id, updated_at desc);

create trigger trg_flashcard_decks_updated_at
  before update on public.flashcard_decks
  for each row execute function public.handle_updated_at();

create table if not exists public.flashcards (
  id uuid primary key default gen_random_uuid(),
  deck_id uuid not null references public.flashcard_decks(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  document_id uuid references public.documents(id) on delete set null,
  front text not null,
  back text not null,
  topic text not null default 'General',
  difficulty text not null default 'intermediate' check (difficulty in ('easy', 'intermediate', 'hard')),
  source_citation jsonb not null default '{}'::jsonb,
  is_ai_generated boolean not null default false,
  status public.flashcard_status not null default 'new',
  ease_factor numeric(4, 2) not null default 2.50 check (ease_factor >= 1.30),
  interval_days integer not null default 0 check (interval_days >= 0),
  repetitions integer not null default 0 check (repetitions >= 0),
  lapses integer not null default 0 check (lapses >= 0),
  due_at timestamptz not null default timezone('utc', now()),
  last_reviewed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_flashcards_user_due on public.flashcards (user_id, due_at asc);
create index if not exists idx_flashcards_deck on public.flashcards (deck_id);

create trigger trg_flashcards_updated_at
  before update on public.flashcards
  for each row execute function public.handle_updated_at();

create table if not exists public.flashcard_reviews (
  id uuid primary key default gen_random_uuid(),
  flashcard_id uuid not null references public.flashcards(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  rating integer not null check (rating between 1 and 4), -- 1=Again, 2=Hard, 3=Good, 4=Easy
  previous_interval_days integer not null,
  new_interval_days integer not null,
  previous_ease numeric(4, 2) not null,
  new_ease numeric(4, 2) not null,
  response_time_ms integer,
  reviewed_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_flashcard_reviews_user_time on public.flashcard_reviews (user_id, reviewed_at desc);

-- -----------------------------------------------------------------------------
-- 9. Study Planner & Sessions
-- -----------------------------------------------------------------------------
create table if not exists public.study_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '',
  is_ai_generated boolean not null default false,
  assumptions jsonb not null default '[]'::jsonb,
  daily_goal_minutes integer not null default 45 check (daily_goal_minutes > 0),
  weekly_goal_minutes integer not null default 300 check (weekly_goal_minutes > 0),
  start_date date not null default current_date,
  end_date date,
  status public.study_plan_status not null default 'active',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_study_plans_user on public.study_plans (user_id, status);

create trigger trg_study_plans_updated_at
  before update on public.study_plans
  for each row execute function public.handle_updated_at();

create table if not exists public.study_sessions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.study_plans(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  document_id uuid references public.documents(id) on delete set null,
  title text not null check (char_length(title) between 1 and 240),
  topic text not null default 'General',
  session_type public.study_session_type not null default 'reading',
  scheduled_date date not null,
  duration_minutes integer not null default 30 check (duration_minutes > 0),
  status public.study_session_status not null default 'planned',
  notes text not null default '',
  sort_order integer not null default 0,
  completed_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_study_sessions_user_date on public.study_sessions (user_id, scheduled_date asc);
create index if not exists idx_study_sessions_plan on public.study_sessions (plan_id, scheduled_date asc, sort_order asc);

create trigger trg_study_sessions_updated_at
  before update on public.study_sessions
  for each row execute function public.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 10. Learning Analytics & Notifications
-- -----------------------------------------------------------------------------
create table if not exists public.learning_analytics (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  metric_date date not null,
  topic text not null default 'General',
  skill text not null default 'comprehension',
  study_minutes integer not null default 0,
  quizzes_taken integer not null default 0,
  questions_answered integer not null default 0,
  questions_correct integer not null default 0,
  flashcards_reviewed integer not null default 0,
  sessions_completed integer not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, metric_date, topic, skill)
);

create index if not exists idx_learning_analytics_user_date on public.learning_analytics (user_id, metric_date desc);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  category public.notification_category not null,
  title text not null,
  body text not null,
  link_url text,
  is_read boolean not null default false,
  read_at timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_notifications_user_unread on public.notifications (user_id, is_read, created_at desc);

-- -----------------------------------------------------------------------------
-- 11. Support Tickets
-- -----------------------------------------------------------------------------
create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  assigned_to uuid references public.profiles(id) on delete set null,
  subject text not null check (char_length(subject) between 3 and 200),
  category text not null default 'general',
  priority public.ticket_priority not null default 'normal',
  status public.ticket_status not null default 'open',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_support_tickets_user on public.support_tickets (user_id, updated_at desc);
create index if not exists idx_support_tickets_status on public.support_tickets (status, priority);

create trigger trg_support_tickets_updated_at
  before update on public.support_tickets
  for each row execute function public.handle_updated_at();

create table if not exists public.support_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  is_internal_note boolean not null default false,
  body text not null check (char_length(body) between 1 and 5000),
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_support_messages_ticket on public.support_messages (ticket_id, created_at asc);

-- -----------------------------------------------------------------------------
-- 12. Quotas, Usage Tracking, AI Providers, Audit Logs, Background Jobs
-- -----------------------------------------------------------------------------
create table if not exists public.usage_quotas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid unique references public.profiles(id) on delete cascade, -- NULL = global default
  monthly_ai_requests integer not null default 150 check (monthly_ai_requests >= 0),
  monthly_ai_tokens bigint not null default 250000 check (monthly_ai_tokens >= 0),
  max_storage_bytes bigint not null default 104857600 check (max_storage_bytes >= 0), -- 100 MB default free quota
  max_file_size_bytes bigint not null default 20971520 check (max_file_size_bytes > 0), -- 20 MB per file
  max_documents integer not null default 50 check (max_documents >= 0),
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.user_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  period_month date not null, -- Always normalized to first day of UTC month
  ai_requests integer not null default 0,
  ai_tokens bigint not null default 0,
  storage_bytes bigint not null default 0,
  documents_count integer not null default 0,
  ocr_pages integer not null default 0,
  audio_minutes numeric(10, 2) not null default 0,
  updated_at timestamptz not null default timezone('utc', now()),
  unique (user_id, period_month)
);

create index if not exists idx_user_usage_period on public.user_usage (user_id, period_month desc);

-- Non-secret AI provider configuration. API keys live ONLY in server env vars.
create table if not exists public.ai_providers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  display_name text not null,
  provider_type text not null check (provider_type in ('gemini', 'openai', 'groq', 'openrouter', 'ollama')),
  capabilities text[] not null default '{}',
  is_enabled boolean not null default true,
  priority integer not null default 100,
  env_key_name text not null,
  config jsonb not null default '{}'::jsonb,
  last_health_status text not null default 'unknown' check (last_health_status in ('unknown', 'healthy', 'degraded', 'unavailable')),
  last_health_checked_at timestamptz,
  last_error text,
  updated_at timestamptz not null default timezone('utc', now())
);

create trigger trg_ai_providers_updated_at
  before update on public.ai_providers
  for each row execute function public.handle_updated_at();

create table if not exists public.provider_usage (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid references public.ai_providers(id) on delete set null,
  provider_slug text not null,
  user_id uuid references public.profiles(id) on delete set null,
  operation text not null,
  model text not null default '',
  status text not null check (status in ('success', 'fallback_used', 'failed', 'quota_exceeded')),
  tokens_in integer not null default 0,
  tokens_out integer not null default 0,
  latency_ms integer,
  error_code text,
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_provider_usage_time on public.provider_usage (created_at desc);
create index if not exists idx_provider_usage_provider on public.provider_usage (provider_slug, created_at desc);

create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  actor_role text,
  action text not null,
  target_type text not null,
  target_id text,
  outcome text not null check (outcome in ('success', 'denied', 'failed')),
  metadata jsonb not null default '{}'::jsonb, -- MUST NEVER contain passwords, keys, tokens, or private document contents
  created_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_audit_logs_time on public.audit_logs (created_at desc);
create index if not exists idx_audit_logs_actor on public.audit_logs (actor_id, created_at desc);

create table if not exists public.background_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete cascade,
  job_type text not null,
  payload jsonb not null default '{}'::jsonb,
  idempotency_key text unique,
  status public.job_status not null default 'pending',
  priority integer not null default 10,
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  locked_by text,
  locked_at timestamptz,
  run_after timestamptz not null default timezone('utc', now()),
  last_error text,
  result jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  completed_at timestamptz
);

create index if not exists idx_bg_jobs_claim on public.background_jobs (status, run_after, priority, created_at);
create index if not exists idx_bg_jobs_user on public.background_jobs (user_id, created_at desc);

create trigger trg_background_jobs_updated_at
  before update on public.background_jobs
  for each row execute function public.handle_updated_at();

-- -----------------------------------------------------------------------------
-- 13. System Reference Initialization (NO demo users or fake user data)
-- -----------------------------------------------------------------------------
insert into public.admin_roles (slug, display_name, description)
values
  ('super_admin', 'Super Admin', 'Full system administration including role assignments, providers, and global quotas.'),
  ('admin', 'Admin', 'User management, quota adjustments, monitoring, and support ticket management.'),
  ('support', 'Support', 'View and respond to support tickets and inspect non-sensitive account status.')
on conflict (slug) do nothing;

insert into public.admin_permissions (role_id, permission_key)
select r.id, p.permission_key
from public.admin_roles r
join (values
  ('super_admin', 'users.read'),
  ('super_admin', 'users.manage'),
  ('super_admin', 'users.ban'),
  ('super_admin', 'roles.manage'),
  ('super_admin', 'providers.read'),
  ('super_admin', 'providers.manage'),
  ('super_admin', 'quotas.read'),
  ('super_admin', 'quotas.global'),
  ('super_admin', 'quotas.user'),
  ('super_admin', 'monitoring.read'),
  ('super_admin', 'jobs.manage'),
  ('super_admin', 'tickets.read'),
  ('super_admin', 'tickets.respond'),
  ('super_admin', 'audit.read'),
  ('admin', 'users.read'),
  ('admin', 'users.manage'),
  ('admin', 'users.ban'),
  ('admin', 'providers.read'),
  ('admin', 'quotas.read'),
  ('admin', 'quotas.user'),
  ('admin', 'monitoring.read'),
  ('admin', 'jobs.manage'),
  ('admin', 'tickets.read'),
  ('admin', 'tickets.respond'),
  ('admin', 'audit.read'),
  ('support', 'users.read'),
  ('support', 'tickets.read'),
  ('support', 'tickets.respond')
) as p(role_slug, permission_key) on p.role_slug = r.slug
on conflict (role_id, permission_key) do nothing;

-- Global default free-tier quota row (user_id IS NULL)
insert into public.usage_quotas (
  user_id,
  monthly_ai_requests,
  monthly_ai_tokens,
  max_storage_bytes,
  max_file_size_bytes,
  max_documents
)
select null, 150, 250000, 104857600, 20971520, 50
where not exists (select 1 from public.usage_quotas where user_id is null);

-- Non-secret AI provider registry (secrets resolved strictly from server env vars)
insert into public.ai_providers (slug, display_name, provider_type, capabilities, is_enabled, priority, env_key_name, config)
values
  ('gemini', 'Google Gemini', 'gemini', array['chat', 'embed', 'vision_ocr'], true, 10, 'GEMINI_API_KEY', '{"chatModel":"gemini-2.5-flash","embedModel":"text-embedding-004","embedDimensions":768}'::jsonb),
  ('groq', 'Groq Cloud', 'groq', array['chat', 'transcribe'], true, 20, 'GROQ_API_KEY', '{"chatModel":"llama-3.3-70b-versatile","transcribeModel":"whisper-large-v3-turbo"}'::jsonb),
  ('openai', 'OpenAI', 'openai', array['chat', 'embed', 'transcribe', 'vision_ocr'], true, 30, 'OPENAI_API_KEY', '{"chatModel":"gpt-4o-mini","embedModel":"text-embedding-3-small","embedDimensions":768,"transcribeModel":"whisper-1"}'::jsonb),
  ('openrouter', 'OpenRouter Free Models', 'openrouter', array['chat'], true, 40, 'OPENROUTER_API_KEY', '{"chatModel":"meta-llama/llama-3.3-70b-instruct:free"}'::jsonb)
on conflict (slug) do nothing;
