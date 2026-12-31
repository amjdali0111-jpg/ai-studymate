import { NextResponse } from "next/server";
import { getPublicSupabaseEnv, isSupabaseAdminConfigured, getConfiguredAiProviderSlugs } from "@/lib/env";
import { getTelemetryErrorCount } from "@/lib/ai/orchestrator";

export async function GET() {
  const supabase = getPublicSupabaseEnv();
  const providers = getConfiguredAiProviderSlugs();

  return NextResponse.json({
    status: "ok",
    timestamp: new Date().toISOString(),
    services: {
      supabasePublicConfigured: supabase.isConfigured,
      supabaseAdminConfigured: isSupabaseAdminConfigured(),
      configuredAiProviders: providers,
      telemetryFailures: getTelemetryErrorCount(),
    },
  });
}
