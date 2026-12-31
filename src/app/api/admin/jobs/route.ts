import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission, getHighestRole } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { uuidSchema } from "@/lib/security/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit/logger";

export async function GET() {
  try {
    await requirePermission("jobs.manage");
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("background_jobs")
      .select("id, user_id, job_type, status, priority, attempts, max_attempts, last_error, created_at, updated_at, completed_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    return NextResponse.json({ jobs: data || [] });
  } catch (err) {
    return handleApiError(err);
  }
}

const retrySchema = z.object({ job_id: uuidSchema });

export async function POST(request: Request) {
  try {
    const { userId: actorId, roles } = await requirePermission("jobs.manage");
    const parsed = retrySchema.safeParse(await request.json());
    if (!parsed.success) throw new ValidationError("Valid job_id is required.");

    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("background_jobs")
      .update({
        status: "pending",
        attempts: 0,
        locked_by: null,
        locked_at: null,
        run_after: new Date().toISOString(),
        last_error: null,
      })
      .eq("id", parsed.data.job_id)
      .select("id, status")
      .single();
    if (error) throw error;

    await logAuditEvent({
      actorId,
      actorRole: getHighestRole(roles),
      action: "job.retry",
      targetType: "background_jobs",
      targetId: parsed.data.job_id,
      outcome: "success",
    });

    return NextResponse.json({ job: data });
  } catch (err) {
    return handleApiError(err);
  }
}
