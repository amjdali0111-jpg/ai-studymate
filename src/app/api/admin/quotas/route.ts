import { NextResponse } from "next/server";
import { requirePermission, getHighestRole } from "@/lib/security/auth";
import { handleApiError, ValidationError, ForbiddenError } from "@/lib/security/errors";
import { quotaUpdateSchema } from "@/lib/security/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit/logger";

export async function GET() {
  try {
    await requirePermission("quotas.read");
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("usage_quotas")
      .select("*")
      .order("user_id", { ascending: true, nullsFirst: true });
    if (error) throw error;
    return NextResponse.json({ quotas: data || [] });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PUT(request: Request) {
  try {
    const parsed = quotaUpdateSchema.safeParse(await request.json());
    if (!parsed.success) throw new ValidationError("Invalid quota values.");

    const isGlobal = parsed.data.user_id === null;
    const { userId: actorId, roles } = await requirePermission(isGlobal ? "quotas.global" : "quotas.user");
    if (isGlobal && !roles.includes("super_admin")) {
      throw new ForbiddenError("Only Super Admins can modify global quotas.");
    }

    const admin = createSupabaseAdminClient();
    const payload = { ...parsed.data, updated_by: actorId, updated_at: new Date().toISOString() };

    let result;
    if (isGlobal) {
      const { data: existing } = await admin
        .from("usage_quotas")
        .select("id")
        .is("user_id", null)
        .maybeSingle();
      if (existing) {
        result = await admin.from("usage_quotas").update(payload).eq("id", existing.id).select("*").single();
      } else {
        result = await admin.from("usage_quotas").insert(payload).select("*").single();
      }
    } else {
      result = await admin
        .from("usage_quotas")
        .upsert(payload, { onConflict: "user_id" })
        .select("*")
        .single();
    }

    if (result.error) throw result.error;

    await logAuditEvent({
      actorId,
      actorRole: getHighestRole(roles),
      action: isGlobal ? "quota.update_global" : "quota.update_user",
      targetType: "usage_quotas",
      targetId: parsed.data.user_id || "global",
      outcome: "success",
      metadata: parsed.data,
    });

    return NextResponse.json({ quota: result.data });
  } catch (err) {
    return handleApiError(err);
  }
}
