import { LandingPage } from "@/components/landing/LandingPage";
import { getPublicSupabaseEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function HomePage() {
  let isAuthenticated = false;
  if (getPublicSupabaseEnv().isConfigured) {
    try {
      const supabase = await createSupabaseServerClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      isAuthenticated = Boolean(user);
    } catch {
      isAuthenticated = false;
    }
  }
  return <LandingPage isAuthenticated={isAuthenticated} />;
}
