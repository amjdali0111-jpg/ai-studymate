/**
 * Environment configuration helpers.
 * Strictly separates client-safe public vars from server-only secrets.
 * Never fabricates credentials or falls back to hardcoded keys.
 */

export function getPublicSupabaseEnv() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() || "";
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() || "";
  return {
    url,
    anonKey,
    isConfigured: Boolean(url && anonKey && !url.includes("your-project-ref")),
  };
}

export function isSupabaseAdminConfigured(): boolean {
  const pub = getPublicSupabaseEnv();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || "";
  return pub.isConfigured && Boolean(serviceKey && !serviceKey.includes("your-supabase-service-role-key"));
}

export function getAppUrl(): string {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "http://localhost:3000";
}

export function getProviderApiKey(envKeyName: string): string | null {
  const allowed = new Set([
    "GEMINI_API_KEY",
    "GROQ_API_KEY",
    "OPENAI_API_KEY",
    "OPENROUTER_API_KEY",
  ]);
  if (!allowed.has(envKeyName)) return null;
  const val = process.env[envKeyName]?.trim();
  return val && val.length > 0 ? val : null;
}

export function getConfiguredAiProviderSlugs(): string[] {
  const slugs: string[] = [];
  if (getProviderApiKey("GEMINI_API_KEY")) slugs.push("gemini");
  if (getProviderApiKey("GROQ_API_KEY")) slugs.push("groq");
  if (getProviderApiKey("OPENAI_API_KEY")) slugs.push("openai");
  if (getProviderApiKey("OPENROUTER_API_KEY")) slugs.push("openrouter");
  return slugs;
}
