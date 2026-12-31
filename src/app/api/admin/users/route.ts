import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission, getHighestRole } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { uuidSchema } from "@/lib/security/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit/logger";

export async function GET(request: Request) {
  try {
    await requirePermission("users.read");
    const admin = createSupabaseAdminClient();
    const q = new URL(request.url).searchParams.get("q")?.trim();

    let query = admin
      .from("profiles")
      .select("id, email, full_name, learning_level, account_status, banned_reason, created_at, user_roles(admin_roles(slug))")
      .order("created_at", { ascending: false })
      .limit(100);

    if (q) {
      const safe = q.replace(/[%_]/g, "");
      query = query.or(`email.ilike.%${safe}%,full_name.ilike.%${safe}%`);
    }

    const { data, error } = await query;
    if (error) throw error;
    return NextResponse.json({ users: data || [] });
  } catch (err) {
    return handleApiError(err);
  }
}

const patchUserSchema = z.object({
  user_id: uuidSchema,
  account_status: z.enum(["active", "disabled", "banned"]),
  banned_reason: z.string().trim().max(300).optional(),
});

export async function PATCH(request: Request) {
  try {
    const { userId: actorId, roles } = await requirePermission("users.ban");
    const parsed = patchUserSchema.safeParse(await request.json());
    if (!parsed.success) throw new ValidationError("Invalid user moderation payload.");

    if (parsed.data.user_id === actorId) {
      throw new ValidationError("Administrators cannot ban or disable their own account.");
    }

    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("profiles")
      .update({
        account_status: parsed.data.account_status,
        banned_reason: parsed.data.account_status === "active" ? null : parsed.data.banned_reason || "Moderation action",
      })
      .eq("id", parsed.data.user_id)
      .select("id, email, account_status")
      .single();

    if (error) throw error;

    await logAuditEvent({
      actorId,
      actorRole: getHighestRole(roles),
      action: `user.status_${parsed.data.account_status}`,
      targetType: "profiles",
      targetId: parsed.data.user_id,
      outcome: "success",
      metadata: { reason: parsed.data.banned_reason || null },
    });

    return NextResponse.json({ user: data });
  } catch (err) {
    return handleApiError(err);
  }
}
