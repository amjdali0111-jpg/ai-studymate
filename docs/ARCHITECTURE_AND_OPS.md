# Architecture, AI Providers, Background Jobs & Free-Tier Limits

## Modular Monolith Structure
- `src/lib/ai/`: Replaceable adapters (`gemini`, `groq`, `openai`, `openrouter`), priority orchestrator, fallback, and strict grounding prompt builder.
- `src/lib/documents/`: Real extractors (`unpdf`, `mammoth`, `jszip` PPTX XML, TXT), metadata-preserving chunker, language detector, and 12-step processing pipeline.
- `src/lib/rag/`: Hybrid retrieval combining `pgvector` cosine similarity + Postgres `tsvector` FTS via Reciprocal Rank Fusion (RRF).
- `src/lib/quiz/`: Deterministic grader for MCQ/True-False/Fill-Blank/Matching + source-grounded AI rubric grader for Short Answer/Essay.
- `src/lib/spaced-repetition/`: Pure, unit-tested SM-2 scheduler.
- `src/lib/planner/`: Pure delayed-session rescheduler preserving completed sessions.
- `src/lib/quotas/`: Server-side monthly AI and storage quota enforcement.
- `src/lib/jobs/`: PostgreSQL-backed background queue with idempotency keys, retries, exponential backoff, and stale-lock recovery.

## Deployment to Vercel
1. Push this repository to GitHub (GitHub Actions runs `tsc`, `eslint`, `vitest`, and `next build` automatically).
2. Import the repository in Vercel and configure all environment variables from `.env.example`.
3. `vercel.json` configures `/api/jobs/process` as a cron job (adjust schedule if on Vercel Hobby — Hobby plan allows daily crons; for sub-5-minute polling on Hobby, trigger `/api/jobs/process` with `Authorization: Bearer $CRON_SECRET` from a free external scheduler such as GitHub Actions scheduled workflow or cron-job.org).
4. Enable Google OAuth inside Supabase Auth (`Authentication -> Providers -> Google`) and add `https://<your-domain>/auth/callback` to Supabase Redirect URLs.

## Honest Free-Tier Limitations
- **Supabase Free**: ~500 MB database, ~1 GB file storage, projects may pause after 7 days of inactivity, no guaranteed automated PITR backups.
- **Vercel Hobby**: Function execution timeout limits apply (up to 60s configured); native Vercel Cron frequency is limited on Hobby. Small files (`<= 5 MB`) process inline immediately upon upload so learners rarely wait for cron.
- **AI Provider Free Quotas**: Gemini, Groq, and OpenRouter free tiers enforce rate and token limits. Automatic fallback switches to the next enabled & configured provider when allowed. If all providers are exhausted or unconfigured, the app reports the real error and never fabricates answers.
- **Scanned PDFs**: Text-based PDFs extract natively via `unpdf`. Scanned image-only PDFs are flagged in processing logs; upload images directly (JPG/PNG) for Vision OCR.
- **Audio Transcription**: Requires a configured transcription provider (`GROQ_API_KEY` for `whisper-large-v3-turbo` or `OPENAI_API_KEY` for `whisper-1`).

## Troubleshooting
- **503 Service Not Configured**: Verify `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in `.env.local` / Vercel env vars.
- **AI answers always abstain**: Ensure the document status is `ready` and contains indexed chunks in `document_chunks`.
- **Upload rejected**: Confirm extension is supported (`pdf`, `docx`, `pptx`, `txt`, `jpg`, `png`, `mp3`, `wav`), actual file bytes match extension, and user storage quota is not exhausted.
