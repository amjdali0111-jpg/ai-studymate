import { createClient } from "@supabase/supabase-js";
import { getPublicSupabaseEnv, isSupabaseAdminConfigured } from "@/lib/env";
import { ServiceNotConfiguredError } from "@/lib/security/errors";

/**
 * Privileged server-only Supabase client using SUPABASE_SERVICE_ROLE_KEY.
 * MUST ONLY be used inside server API routes / background jobs for:
 *  - background queue claiming & document indexing
 *  - atomic server-side quota enforcement
 *  - admin audit log insertion
 *  - account deletion cleanup (auth.admin.deleteUser)
 * Never import this module into Client Components.
 */
export function createSupabaseAdminClient() {
  if (!isSupabaseAdminConfigured()) {
    throw new ServiceNotConfiguredError("Supabase Admin Service Role");
  }
  const { url } = getPublicSupabaseEnv();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!.trim();

  return createClient(url, serviceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}
