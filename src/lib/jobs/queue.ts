import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { processDocumentPipeline } from "@/lib/documents/pipeline";
import { sendNotificationIfEnabled } from "@/lib/notifications/service";

export interface EnqueueJobInput {
  userId?: string | null;
  jobType:
    | "process_document"
    | "generate_weekly_summary"
    | "cleanup_user_storage"
    | "due_reviews_reminder";
  payload: Record<string, unknown>;
  idempotencyKey?: string;
  priority?: number;
}

export async function enqueueJob(input: EnqueueJobInput): Promise<{ id: string; status: string }> {
  const admin = createSupabaseAdminClient();
  const row = {
    user_id: input.userId ?? null,
    job_type: input.jobType,
    payload: input.payload,
    idempotency_key: input.idempotencyKey ?? null,
    priority: input.priority ?? 10,
    status: "pending",
  };

  if (input.idempotencyKey) {
    const { data: existing } = await admin
      .from("background_jobs")
      .select("id, status")
      .eq("idempotency_key", input.idempotencyKey)
      .maybeSingle();
    if (existing) return existing;
  }

  const { data, error } = await admin
    .from("background_jobs")
    .insert(row)
    .select("id, status")
    .single();

  if (error || !data) {
    throw new Error(`Failed to enqueue background job: ${error?.message || "Unknown error"}`);
  }
  return data;
}

/**
 * Processes up to `maxJobs` queued jobs inside serverless execution limits.
 * Uses PostgreSQL SKIP LOCKED RPC for safe concurrency & stale-lock recovery.
 */
export async function processQueuedJobs(workerId: string, maxJobs = 3): Promise<{
  claimed: number;
  completed: number;
  failed: number;
}> {
  const admin = createSupabaseAdminClient();
  let claimed = 0;
  let completed = 0;
  let failed = 0;

  for (let i = 0; i < maxJobs; i++) {
    const { data: jobs, error } = await admin.rpc("claim_next_background_job", {
      p_worker_id: workerId,
      p_stale_after_seconds: 180,
    });

    if (error || !jobs || jobs.length === 0) break;
    const job = jobs[0];
    claimed++;

    await admin.from("background_jobs").update({ status: "running" }).eq("id", job.id);

    try {
      let result: Record<string, unknown> = {};

      if (job.job_type === "process_document") {
        const docId = String(job.payload?.document_id || "");
        const userId = String(job.user_id || job.payload?.user_id || "");
        if (!docId || !userId) throw new Error("Missing document_id or user_id in job payload.");
        result = await processDocumentPipeline(docId, userId);
      } else if (job.job_type === "due_reviews_reminder") {
        const userId = String(job.user_id || "");
        if (userId) {
          const { count } = await admin
            .from("flashcards")
            .select("id", { count: "exact", head: true })
            .eq("user_id", userId)
            .lte("due_at", new Date().toISOString());
          if ((count ?? 0) > 0) {
            await sendNotificationIfEnabled({
              userId,
              category: "due_reviews",
              title: `${count} flashcard(s) ready for review`,
              body: "Keep your spaced-repetition streak active by completing today's due cards.",
              linkUrl: "/flashcards",
            });
          }
          result = { dueCount: count ?? 0 };
        }
      } else if (job.job_type === "cleanup_user_storage") {
        const paths = Array.isArray(job.payload?.storage_paths)
          ? (job.payload.storage_paths as string[])
          : [];
        if (paths.length > 0) {
          await admin.storage.from("study-materials").remove(paths);
        }
        result = { removedCount: paths.length };
      } else {
        throw new Error(`Unknown job type: ${job.job_type}`);
      }

      await admin
        .from("background_jobs")
        .update({ status: "completed", completed_at: new Date().toISOString(), result, last_error: null })
        .eq("id", job.id);
      completed++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Job execution failed";
      const attempts = Number(job.attempts || 1);
      const maxAttempts = Number(job.max_attempts || 3);
      const deadLetter = attempts >= maxAttempts;
      const backoffSeconds = Math.min(3600, Math.pow(2, attempts) * 30);

      await admin
        .from("background_jobs")
        .update({
          status: deadLetter ? "dead_letter" : "pending",
          locked_by: null,
          locked_at: null,
          run_after: new Date(Date.now() + backoffSeconds * 1000).toISOString(),
          last_error: msg.slice(0, 500),
        })
        .eq("id", job.id);
      failed++;
    }
  }

  return { claimed, completed, failed };
}
