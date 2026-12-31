import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/security/auth";
import { handleApiError } from "@/lib/security/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET() {
  try {
    await requirePermission("audit.read");
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("audit_logs")
      .select("id, actor_id, actor_role, action, target_type, target_id, outcome, metadata, created_at")
      .order("created_at", { ascending: false })
      .limit(150);
    if (error) throw error;
    return NextResponse.json({ logs: data || [] });
  } catch (err) {
    return handleApiError(err);
  }
}
