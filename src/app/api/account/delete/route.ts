import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit/logger";

const deleteSchema = z.object({
  confirmation: z.literal("DELETE"),
});

export async function POST(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "account:delete", userId, 3, 60_000);

    const parsed = deleteSchema.safeParse(await request.json());
    if (!parsed.success) {
      throw new ValidationError('Please type "DELETE" to confirm permanent account deletion.');
    }

    const admin = createSupabaseAdminClient();

    // 1. Collect and remove all private storage objects belonging to the user
    const { data: docs } = await admin
      .from("documents")
      .select("storage_path")
      .eq("user_id", userId);
    const paths = (docs || []).map((d) => d.storage_path).filter(Boolean);
    if (paths.length > 0) {
      await admin.storage.from("study-materials").remove(paths);
    }

    // 2. Log anonymized deletion audit event BEFORE deleting profile
    await logAuditEvent({
      actorId: null,
      actorRole: "user",
      action: "account.permanent_delete",
      targetType: "auth.users",
      targetId: userId,
      outcome: "success",
      metadata: { removed_storage_objects: paths.length },
    });

    // 3. Delete Supabase Auth user (cascades through profiles, documents, chunks,
    //    embeddings, conversations, quizzes, flashcards, plans, analytics, jobs)
    const { error: delErr } = await admin.auth.admin.deleteUser(userId);
    if (delErr) {
      throw new Error(`Failed to delete account: ${delErr.message}`);
    }

    await supabase.auth.signOut().catch(() => {});

    return NextResponse.json({
      deleted: true,
      note: "Your active account, database records, embeddings, and storage objects have been removed. Infrastructure backup snapshots rotate according to Supabase retention policy.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}
