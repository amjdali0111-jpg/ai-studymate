/**
 * Rate limiter for Next.js serverless routes.
 * Uses Postgres `check_and_increment_rate_limit` RPC when Supabase Admin is
 * configured, with an in-memory sliding-window fallback for local/unit tests.
 * See docs/SECURITY_AND_ADMIN.md.
 */

interface Bucket {
  timestamps: number[];
}

const buckets = new Map<string, Bucket>();
const MAX_BUCKETS = 10_000;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  nowMs = Date.now()
): RateLimitResult {
  if (buckets.size > MAX_BUCKETS) {
    const cutoff = nowMs - windowMs;
    for (const [k, b] of buckets.entries()) {
      if (b.timestamps.every((t) => t <= cutoff)) {
        buckets.delete(k);
      }
    }
  }

  const cutoff = nowMs - windowMs;
  const bucket = buckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

  if (bucket.timestamps.length >= maxRequests) {
    const oldest = bucket.timestamps[0] ?? nowMs;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - nowMs) / 1000));
    buckets.set(key, bucket);
    return { allowed: false, remaining: 0, retryAfterSeconds };
  }

  bucket.timestamps.push(nowMs);
  buckets.set(key, bucket);
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - bucket.timestamps.length),
    retryAfterSeconds: 0,
  };
}

export function resetRateLimitsForTest() {
  buckets.clear();
}

export function getClientIpFromHeaders(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return headers.get("x-real-ip")?.trim() || "unknown";
}

export async function checkRateLimitDistributed(
  key: string,
  maxRequests: number,
  windowMs: number
): Promise<RateLimitResult> {
  const { isSupabaseAdminConfigured } = await import("@/lib/env");
  if (!isSupabaseAdminConfigured()) {
    return checkRateLimit(key, maxRequests, windowMs);
  }
  try {
    const { createSupabaseAdminClient } = await import("@/lib/supabase/admin");
    const admin = createSupabaseAdminClient();
    const windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));
    const { data, error } = await admin.rpc("check_and_increment_rate_limit", {
      p_key: key,
      p_max_requests: maxRequests,
      p_window_seconds: windowSeconds,
    });
    if (error || !data || data.length === 0) {
      return checkRateLimit(key, maxRequests, windowMs);
    }
    const row = data[0] as { allowed: boolean; remaining: number; retry_after_seconds: number };
    return {
      allowed: Boolean(row.allowed),
      remaining: Number(row.remaining ?? 0),
      retryAfterSeconds: Number(row.retry_after_seconds ?? 0),
    };
  } catch {
    return checkRateLimit(key, maxRequests, windowMs);
  }
}
