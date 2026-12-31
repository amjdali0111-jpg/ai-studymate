import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseAdminConfigured } from "@/lib/env";
import { redactSensitiveMetadata } from "@/lib/security/sanitize";

export interface AuditLogInput {
  actorId: string | null;
  actorRole: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  outcome: "success" | "denied" | "failed";
  metadata?: Record<string, unknown>;
}

/**
 * Records sensitive administrative and privacy operations safely.
 * Automatically redacts secret/token/password keys before persisting.
 */
export async function logAuditEvent(entry: AuditLogInput): Promise<void> {
  if (!isSupabaseAdminConfigured()) return;

  try {
    const admin = createSupabaseAdminClient();
    await admin.from("audit_logs").insert({
      actor_id: entry.actorId,
      actor_role: entry.actorRole,
      action: entry.action,
      target_type: entry.targetType,
      target_id: entry.targetId ?? null,
      outcome: entry.outcome,
      metadata: redactSensitiveMetadata(entry.metadata),
    });
  } catch (err) {
    console.error("[AUDIT_LOG_ERROR]", err instanceof Error ? err.message : "Failed to write audit log");
  }
}
