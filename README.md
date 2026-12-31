# AI StudyMate

AI StudyMate is a **free, bilingual (Arabic RTL / English LTR), privacy-first AI-powered learning platform** built with Next.js App Router, TypeScript, Tailwind CSS, Supabase (PostgreSQL + pgvector + Auth + private Storage), and a replaceable multi-provider AI architecture.

There are **no advertisements, no mandatory subscriptions, and no paid dependencies**. Free-tier infrastructure limits are enforced transparently through server-side monthly quotas.

## Features

- **Strict Source Grounding**: All answers about uploaded materials cite real pages, slides, sections, or audio timestamps. When evidence is missing, the assistant clearly abstains: *"The answer could not be verified from your uploaded materials."*
- **Equal Arabic & English Support**: Full RTL/LTR layouts, dark/light/system themes, and independent configuration for Interface Language, AI Question Language, and AI Answer Language.
- **Document Library & Processing Pipeline**: Supports `PDF`, `DOCX`, `PPTX`, `TXT`, `JPG`, `PNG`, `MP3`, and `WAV` with magic-byte content validation, private buckets, folders, grid/list views, search, filtering, sorting, signed downloads, and retryable background jobs.
- **3-Panel Study Workspace**: Left source navigation, center document viewer/summary, and right grounded AI Assistant supporting **Free Chat** and **Interactive AI Tutor** modes across Simple, Intermediate, and Advanced explanation levels.
- **6-Type Quiz & Examination Engine**: MCQ, True/False, Fill in the Blanks, Short Answer, Essay, and Matching — with immediate feedback or full final correction plus advisory AI rubric grading.
- **Flashcards & SM-2 Spaced Repetition**: Automatic source-grounded generation, manual deck/card management, and an adaptive SM-2 review queue backed by real stored review history.
- **Hybrid Study Planner**: Manual plans and editable AI-assisted plans with explicit planning assumptions, daily/weekly goals, and delayed-session rescheduling that preserves completed sessions.
- **Real Learning Analytics & Search**: Topic accuracy, weak/strong topics, quiz trends, study consistency (Recharts), Basic Search, and AI Semantic Search (pgvector + Postgres FTS + RRF).
- **Privacy, Quotas & Administration**: 5 independent notification categories, WCAG 2.2 AA-oriented accessibility controls (font sizes, contrast, reduced motion, Alt+key shortcuts), explicit opt-in AI training consent ledger (disabled by default; no active shared-model training pipeline), ZIP data export, permanent account deletion, support tickets, audit logs, and an RBAC-protected Admin Dashboard (`super_admin`, `admin`, `support`).

## Technology Stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js (App Router), React, TypeScript (strict), Tailwind CSS v4 |
| Backend | Next.js API Routes (Modular Monolith) |
| Database | Supabase PostgreSQL + `pgvector` + Row Level Security |
| Auth & Storage | Supabase Auth (Email + Google OAuth) & private Supabase Storage |
| AI Providers | Replaceable server-side adapters: Gemini, Groq, OpenAI, OpenRouter |
| Job Queue | PostgreSQL-backed queue (`SKIP LOCKED` + stale-lock recovery) + Vercel Cron |
| Tests & CI | Vitest + GitHub Actions CI |

## Quick Start

### 1. Prerequisites
- Node.js 22+
- A free [Supabase](https://supabase.com) project
- At least one AI provider API key (Google Gemini free tier and/or Groq free tier recommended)

### 2. Install dependencies
```bash
npm install
```

### 3. Configure environment variables
```bash
cp .env.example .env.local
```
Fill in:
- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-only — never expose to client!)
- `CRON_SECRET` (random 32-byte secret for `/api/jobs/process`)
- At least one AI key (`GEMINI_API_KEY`, `GROQ_API_KEY`, `OPENAI_API_KEY`, or `OPENROUTER_API_KEY`)

### 4. Apply Supabase database migrations
Run the SQL migration files in order inside the Supabase SQL Editor or via Supabase CLI:
1. `supabase/migrations/0001_initial_schema.sql`
2. `supabase/migrations/0002_rls_and_storage.sql`
3. `supabase/migrations/0003_functions_and_rag.sql`

### 5. Local development
```bash
npm run dev
```
Open `http://localhost:3000`.

### 6. Run verification suite
```bash
npx tsc --noEmit
npm run lint
npx vitest run
npm run build
```

## Optional Demo Seed (Development Only)
The production database starts **completely empty**. To create a fictional development test user explicitly:
```bash
ALLOW_DEMO_SEED=true NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npx tsx scripts/seed-demo.ts
```

## Documentation
- [Database Schema & Migrations](docs/DATABASE_SCHEMA.md)
- [Security, Privacy & Admin Guide](docs/SECURITY_AND_ADMIN.md)
- [Architecture, AI Providers, Jobs & Free-Tier Limits](docs/ARCHITECTURE_AND_OPS.md)
