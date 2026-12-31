import { createSupabaseServerClient } from "@/lib/supabase/server";
import { ForbiddenError, UnauthorizedError } from "@/lib/security/errors";
import { checkRateLimit, checkRateLimitDistributed, getClientIpFromHeaders } from "@/lib/security/rate-limit";
import { RateLimitError, handleApiError } from "@/lib/security/errors";

export type AdminRoleSlug = "super_admin" | "admin" | "support";

export interface AuthenticatedContext {
  userId: string;
  email: string;
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
}

export const ROLE_PERMISSIONS: Record<AdminRoleSlug, string[]> = {
  super_admin: [
    "users.read",
    "users.manage",
    "users.ban",
    "roles.manage",
    "providers.read",
    "providers.manage",
    "quotas.read",
    "quotas.global",
    "quotas.user",
    "monitoring.read",
    "jobs.manage",
    "tickets.read",
    "tickets.respond",
    "audit.read",
  ],
  admin: [
    "users.read",
    "users.manage",
    "users.ban",
    "providers.read",
    "quotas.read",
    "quotas.user",
    "monitoring.read",
    "jobs.manage",
    "tickets.read",
    "tickets.respond",
    "audit.read",
  ],
  support: ["users.read", "tickets.read", "tickets.respond"],
};

export function rolesHavePermission(roles: AdminRoleSlug[], permission: string): boolean {
  return roles.some((role) => ROLE_PERMISSIONS[role]?.includes(permission) ?? false);
}

export function getHighestRole(roles: AdminRoleSlug[]): AdminRoleSlug | null {
  if (roles.includes("super_admin")) return "super_admin";
  if (roles.includes("admin")) return "admin";
  if (roles.includes("support")) return "support";
  return null;
}

export async function requireUser(): Promise<AuthenticatedContext> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();

  if (error || !user) {
    throw new UnauthorizedError("Please sign in to continue.");
  }

  // Verify account is not banned or disabled
  const { data: profile } = await supabase
    .from("profiles")
    .select("account_status")
    .eq("id", user.id)
    .maybeSingle();

  if (profile?.account_status === "banned" || profile?.account_status === "disabled") {
    throw new ForbiddenError("Your account has been disabled or suspended. Please contact support.");
  }

  return {
    userId: user.id,
    email: user.email || "",
    supabase,
  };
}

export async function requirePermission(permission: string): Promise<AuthenticatedContext & { roles: AdminRoleSlug[] }> {
  const ctx = await requireUser();
  const { data: rows, error } = await ctx.supabase
    .from("user_roles")
    .select("admin_roles(slug)")
    .eq("user_id", ctx.userId);

  if (error) {
    throw new ForbiddenError("Unable to verify administrative permissions.");
  }

  const roles: AdminRoleSlug[] = [];
  for (const row of rows || []) {
    const joined = row.admin_roles as { slug?: string } | { slug?: string }[] | null;
    const slug = Array.isArray(joined) ? joined[0]?.slug : joined?.slug;
    if (slug === "super_admin" || slug === "admin" || slug === "support") {
      roles.push(slug);
    }
  }

  if (!rolesHavePermission(roles, permission)) {
    throw new ForbiddenError(`Missing required permission: ${permission}`);
  }

  return { ...ctx, roles };
}

export function enforceRateLimit(request: Request, scope: string, userId?: string, maxRequests = 60, windowMs = 60_000) {
  const ip = getClientIpFromHeaders(request.headers);
  const key = `${scope}:${userId ?? ip}`;
  const result = checkRateLimit(key, maxRequests, windowMs);
  if (!result.allowed) {
    throw new RateLimitError(result.retryAfterSeconds);
  }
}

export async function enforceRateLimitAsync(
  request: Request,
  scope: string,
  userId?: string,
  maxRequests = 60,
  windowMs = 60_000
) {
  const ip = getClientIpFromHeaders(request.headers);
  const key = `${scope}:${userId ?? ip}`;
  const result = await checkRateLimitDistributed(key, maxRequests, windowMs);
  if (!result.allowed) {
    throw new RateLimitError(result.retryAfterSeconds);
  }
}

/**
 * Deny-by-default route wrapper for authenticated endpoints.
 */
export function withUser(
  handler: (request: Request, ctx: AuthenticatedContext) => Promise<Response>
) {
  return async (request: Request) => {
    try {
      const ctx = await requireUser();
      return await handler(request, ctx);
    } catch (err) {
      return handleApiError(err);
    }
  };
}

/**
 * Deny-by-default route wrapper for RBAC-protected admin/staff endpoints.
 */
export function withPermission(
  permission: string,
  handler: (request: Request, ctx: AuthenticatedContext & { roles: AdminRoleSlug[] }) => Promise<Response>
) {
  return async (request: Request) => {
    try {
      const ctx = await requirePermission(permission);
      return await handler(request, ctx);
    } catch (err) {
      return handleApiError(err);
    }
  };
}
