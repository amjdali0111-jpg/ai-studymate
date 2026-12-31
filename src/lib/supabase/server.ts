import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { getPublicSupabaseEnv } from "@/lib/env";
import { ServiceNotConfiguredError } from "@/lib/security/errors";

export async function createSupabaseServerClient() {
  const { url, anonKey, isConfigured } = getPublicSupabaseEnv();
  if (!isConfigured) {
    throw new ServiceNotConfiguredError("Supabase Authentication & Database");
  }

  const cookieStore = await cookies();

  return createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component where mutating cookies is not allowed.
          // Middleware/proxy refreshes the session cookie instead.
        }
      },
    },
  });
}
