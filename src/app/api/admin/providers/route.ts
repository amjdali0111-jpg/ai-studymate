import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission, getHighestRole } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { uuidSchema } from "@/lib/security/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getConfiguredAiProviderSlugs } from "@/lib/env";
import { logAuditEvent } from "@/lib/audit/logger";

export async function GET() {
  try {
    await requirePermission("providers.read");
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("ai_providers")
      .select("id, slug, display_name, provider_type, capabilities, is_enabled, priority, env_key_name, config, last_health_status, last_health_checked_at, last_error, updated_at")
      .order("priority", { ascending: true });

    if (error) throw error;
    const configured = getConfiguredAiProviderSlugs();

    // Never expose secret API key values — only boolean presence indicator
    return NextResponse.json({
      providers: (data || []).map((p) => ({
        ...p,
        envKeyConfigured: configured.includes(p.slug),
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}

const patchProviderSchema = z.object({
  id: uuidSchema,
  is_enabled: z.boolean().optional(),
  priority: z.number().int().min(1).max(999).optional(),
});

export async function PATCH(request: Request) {
  try {
    const { userId: actorId, roles } = await requirePermission("providers.manage");
    const parsed = patchProviderSchema.safeParse(await request.json());
    if (!parsed.success) throw new ValidationError("Invalid provider configuration payload.");

    const admin = createSupabaseAdminClient();
    const { id, ...updates } = parsed.data;
    const { data, error } = await admin
      .from("ai_providers")
      .update(updates)
      .eq("id", id)
      .select("id, slug, is_enabled, priority")
      .single();
    if (error) throw error;

    await logAuditEvent({
      actorId,
      actorRole: getHighestRole(roles),
      action: "provider.update",
      targetType: "ai_providers",
      targetId: id,
      outcome: "success",
      metadata: updates,
    });

    return NextResponse.json({ provider: data });
  } catch (err) {
    return handleApiError(err);
  }
}
