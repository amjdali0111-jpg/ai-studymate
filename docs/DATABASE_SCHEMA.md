# Database Schema Documentation

All migrations live under `supabase/migrations/`:

1. **`0001_initial_schema.sql`** — Core relational tables, enums, constraints, indexes, `pgvector` HNSW cosine index, `tsvector` generated full-text index, and system reference rows (`admin_roles`, `admin_permissions`, global default `usage_quotas`, and non-secret `ai_providers`).
2. **`0002_rls_and_storage.sql`** — Enables Row Level Security (RLS) on **every** public table, defines `security definer` RBAC helpers (`has_admin_role`, `is_staff`, `has_permission`), enforces strict owner isolation, and configures private Storage buckets (`study-materials`, `avatars`).
3. **`0003_functions_and_rag.sql`** — Automatic `auth.users` signup provisioning trigger (`handle_new_user`), user-scoped `match_document_chunks` (pgvector cosine), `search_document_chunks_fts` (Postgres FTS), atomic `claim_next_background_job` (`SKIP LOCKED` + stale lock recovery), and atomic `increment_user_ai_usage`.

## Key Entity Groups

- **Accounts & Preferences**: `profiles`, `user_preferences`, `notification_preferences`, `training_consents` (append-only; defaults to `opted_in = false`)
- **Documents & RAG**: `document_folders`, `documents`, `document_processing_jobs`, `document_pages`, `document_chunks` (GIN FTS), `document_embeddings` (`vector(768)` HNSW)
- **Tutor & Chat**: `conversations`, `messages` (stores `citations`, `evidence_status`, `provider`, `model`, token metrics)
- **Assessments & Revision**: `quizzes`, `quiz_questions`, `quiz_attempts`, `quiz_answers`, `flashcard_decks`, `flashcards` (SM-2 state), `flashcard_reviews`
- **Planning & Tracking**: `study_plans`, `study_sessions`, `learning_analytics`, `notifications`
- **Operations & Governance**: `support_tickets`, `support_messages`, `usage_quotas` (`user_id IS NULL` = global free default), `user_usage`, `ai_providers` (metadata only — no secrets), `provider_usage`, `admin_roles`, `admin_permissions`, `user_roles`, `audit_logs`, `background_jobs`

## Unified Embedding Dimension

`document_embeddings.embedding` uses `vector(768)` so both **Google Gemini** (`text-embedding-004`, `outputDimensionality: 768`) and **OpenAI** (`text-embedding-3-small`, `dimensions: 768`) share the same HNSW index without schema drift.

## Backup & Recovery Strategy

- On Supabase **Free tier**, automated daily PITR backups are not guaranteed by the platform. Schedule periodic logical exports using `pg_dump` (outside the app repo) into encrypted private storage, and keep all schema definitions version-controlled in `supabase/migrations/`.
- When a user deletes their account, active database records, embeddings, and storage objects are removed immediately; any infrastructure backup snapshots follow the configured retention rotation.
