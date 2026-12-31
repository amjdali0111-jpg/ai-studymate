import { NextResponse } from "next/server";
import { requirePermission } from "@/lib/security/auth";
import { handleApiError } from "@/lib/security/errors";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getConfiguredAiProviderSlugs } from "@/lib/env";

export async function GET() {
  try {
    const { roles } = await requirePermission("monitoring.read");
    const admin = createSupabaseAdminClient();

    const [
      { count: userCount },
      { count: docCount },
      { count: failedJobsCount },
      { count: pendingJobsCount },
      { count: openTicketsCount },
      { data: storageRows },
      { data: recentUsage },
      { data: providers },
    ] = await Promise.all([
      admin.from("profiles").select("id", { count: "exact", head: true }),
      admin.from("documents").select("id", { count: "exact", head: true }),
      admin.from("background_jobs").select("id", { count: "exact", head: true }).in("status", ["failed", "dead_letter"]),
      admin.from("background_jobs").select("id", { count: "exact", head: true }).in("status", ["pending", "locked", "running"]),
      admin.from("support_tickets").select("id", { count: "exact", head: true }).in("status", ["open", "in_progress"]),
      admin.from("documents").select("file_size_bytes"),
      admin.from("provider_usage").select("status, tokens_in, tokens_out").order("created_at", { ascending: false }).limit(500),
      admin.from("ai_providers").select("slug, display_name, is_enabled, priority, last_health_status, last_health_checked_at"),
    ]);

    const totalStorageBytes = (storageRows || []).reduce((s, r) => s + Number(r.file_size_bytes || 0), 0);
    const configuredEnvSlugs = getConfiguredAiProviderSlugs();

    return NextResponse.json({
      roles,
      metrics: {
        userCount: userCount ?? 0,
        docCount: docCount ?? 0,
        totalStorageBytes,
        failedJobsCount: failedJobsCount ?? 0,
        pendingJobsCount: pendingJobsCount ?? 0,
        openTicketsCount: openTicketsCount ?? 0,
        recentAiRequests: (recentUsage || []).length,
        recentAiErrors: (recentUsage || []).filter((u) => u.status === "failed" || u.status === "quota_exceeded").length,
      },
      providers: (providers || []).map((p) => ({
        ...p,
        envKeyPresent: configuredEnvSlugs.includes(p.slug),
      })),
    });
  } catch (err) {
    return handleApiError(err);
  }
}
