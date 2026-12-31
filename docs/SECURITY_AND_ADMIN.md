# Security, Privacy & Admin Guide

## Data Isolation & RLS
- Row Level Security (RLS) is enabled on all 34 public tables.
- Private learning entities (`documents`, `document_pages`, `document_chunks`, `document_embeddings`, `conversations`, `messages`, `quizzes`, `flashcards`, `study_plans`, `learning_analytics`, `notifications`) are strictly restricted to `auth.uid() = user_id`.
- Administrators **do not** have blanket read policies on private user educational documents.
- Storage buckets (`study-materials`, `avatars`) are `public = false`, keyed by `<user_id>/<document_id>/<filename>`. Downloads use 60-second signed URLs.

## API Security Controls
- Strict `zod` validation on all request bodies.
- Binary magic-byte + MIME + extension validation in `src/lib/security/file-signature.ts` (never trusts client Content-Type alone).
- Path traversal sanitization and CSV formula neutralization in `src/lib/security/sanitize.ts`.
- Sliding-window rate limiting per route/user (`src/lib/security/rate-limit.ts`). *Note: for multi-region global enforcement, layer Vercel/Cloudflare edge rate limiting in front.*
- Security response headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, `CSP`) configured in `next.config.ts`.
- Automatic redaction of secret/token/password keys before writing `audit_logs`.
- Open-redirect protection on `/auth/callback`.

## Secrets & Credentials
- API keys (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`) are **strictly server-only**.
- The `ai_providers` database table stores only the environment variable *name* (e.g., `GEMINI_API_KEY`), never secret values.

## AI Training Consent Policy
- Uploaded materials are **private by default**.
- AI StudyMate does **not** currently operate a shared-model training pipeline.
- `training_consents` provides an explicit, append-only consent audit trail that defaults to `opted_in = false`.

## Assigning the First Super Admin
After registering your owner account via the UI, run in Supabase SQL Editor:
```sql
insert into public.user_roles (user_id, role_id)
select u.id, r.id
from auth.users u
join public.admin_roles r on r.slug = 'super_admin'
where u.email = 'your-owner-email@example.com'
on conflict do nothing;
```
Roles:
- **`super_admin`**: Full governance including global quotas, AI provider toggles/priorities, and role assignments.
- **`admin`**: User moderation, per-user quotas, monitoring, job retries, audit logs, and support tickets.
- **`support`**: View account status and handle support tickets only (blocked from global quotas, providers, and role management).
