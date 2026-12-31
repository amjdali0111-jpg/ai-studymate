import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getCurrentPeriodMonth, getNextMonthlyResetDate } from "@/lib/format";
import { QuotaExceededError } from "@/lib/security/errors";

export interface QuotaLimits {
  monthly_ai_requests: number;
  monthly_ai_tokens: number;
  max_storage_bytes: number;
  max_file_size_bytes: number;
  max_documents: number;
}

export interface UsageSnapshot {
  period_month: string;
  ai_requests: number;
  ai_tokens: number;
  storage_bytes: number;
  documents_count: number;
  ocr_pages: number;
  audio_minutes: number;
  limits: QuotaLimits;
  remaining_ai_requests: number;
  remaining_ai_tokens: number;
  remaining_storage_bytes: number;
  next_reset_at: string;
}

export const DEFAULT_FREE_QUOTA: QuotaLimits = {
  monthly_ai_requests: 150,
  monthly_ai_tokens: 250_000,
  max_storage_bytes: 100 * 1024 * 1024, // 100 MB
  max_file_size_bytes: 20 * 1024 * 1024, // 20 MB
  max_documents: 50,
};

export function computeRemaining(used: number, limit: number): number {
  return Math.max(0, limit - Math.max(0, used));
}

export function isQuotaAvailable(used: number, requested: number, limit: number): boolean {
  return Math.max(0, used) + Math.max(0, requested) <= limit;
}

export async function getUserEffectiveQuota(userId: string): Promise<QuotaLimits> {
  const admin = createSupabaseAdminClient();
  const { data: rows } = await admin
    .from("usage_quotas")
    .select("*")
    .or(`user_id.eq.${userId},user_id.is.null`);

  const userRow = (rows || []).find((r) => r.user_id === userId);
  const globalRow = (rows || []).find((r) => r.user_id === null);
  const active = userRow || globalRow;

  if (!active) return DEFAULT_FREE_QUOTA;
  return {
    monthly_ai_requests: Number(active.monthly_ai_requests),
    monthly_ai_tokens: Number(active.monthly_ai_tokens),
    max_storage_bytes: Number(active.max_storage_bytes),
    max_file_size_bytes: Number(active.max_file_size_bytes),
    max_documents: Number(active.max_documents),
  };
}

export async function getUserUsageSnapshot(userId: string): Promise<UsageSnapshot> {
  const admin = createSupabaseAdminClient();
  const period = getCurrentPeriodMonth();

  const [limits, usageRes, docsRes] = await Promise.all([
    getUserEffectiveQuota(userId),
    admin
      .from("user_usage")
      .select("*")
      .eq("user_id", userId)
      .eq("period_month", period)
      .maybeSingle(),
    admin.from("documents").select("file_size_bytes").eq("user_id", userId),
  ]);

  const storageBytes = (docsRes.data || []).reduce(
    (sum, d) => sum + Number(d.file_size_bytes || 0),
    0
  );
  const documentsCount = (docsRes.data || []).length;
  const aiRequests = Number(usageRes.data?.ai_requests || 0);
  const aiTokens = Number(usageRes.data?.ai_tokens || 0);

  return {
    period_month: period,
    ai_requests: aiRequests,
    ai_tokens: aiTokens,
    storage_bytes: storageBytes,
    documents_count: documentsCount,
    ocr_pages: Number(usageRes.data?.ocr_pages || 0),
    audio_minutes: Number(usageRes.data?.audio_minutes || 0),
    limits,
    remaining_ai_requests: computeRemaining(aiRequests, limits.monthly_ai_requests),
    remaining_ai_tokens: computeRemaining(aiTokens, limits.monthly_ai_tokens),
    remaining_storage_bytes: computeRemaining(storageBytes, limits.max_storage_bytes),
    next_reset_at: getNextMonthlyResetDate().toISOString(),
  };
}

export async function enforceAiQuota(userId: string, estimatedTokens = 500): Promise<UsageSnapshot> {
  const snapshot = await getUserUsageSnapshot(userId);
  if (!isQuotaAvailable(snapshot.ai_requests, 1, snapshot.limits.monthly_ai_requests)) {
    throw new QuotaExceededError(
      `Monthly AI request quota (${snapshot.limits.monthly_ai_requests}) has been reached. Your quota resets on ${snapshot.next_reset_at.slice(0, 10)}.`,
      {
        quotaType: "monthly_ai_requests",
        used: snapshot.ai_requests,
        limit: snapshot.limits.monthly_ai_requests,
        nextResetAt: snapshot.next_reset_at,
      }
    );
  }
  if (!isQuotaAvailable(snapshot.ai_tokens, estimatedTokens, snapshot.limits.monthly_ai_tokens)) {
    throw new QuotaExceededError(
      `Monthly AI token quota (${snapshot.limits.monthly_ai_tokens}) has been reached. Your quota resets on ${snapshot.next_reset_at.slice(0, 10)}.`,
      {
        quotaType: "monthly_ai_tokens",
        used: snapshot.ai_tokens,
        limit: snapshot.limits.monthly_ai_tokens,
        nextResetAt: snapshot.next_reset_at,
      }
    );
  }
  return snapshot;
}

export async function enforceStorageQuota(userId: string, incomingBytes: number): Promise<UsageSnapshot> {
  const snapshot = await getUserUsageSnapshot(userId);
  if (incomingBytes > snapshot.limits.max_file_size_bytes) {
    throw new QuotaExceededError(
      `File exceeds the maximum single-file size limit of ${Math.round(snapshot.limits.max_file_size_bytes / (1024 * 1024))} MB.`,
      {
        quotaType: "max_file_size_bytes",
        limit: snapshot.limits.max_file_size_bytes,
      }
    );
  }
  if (!isQuotaAvailable(snapshot.documents_count, 1, snapshot.limits.max_documents)) {
    throw new QuotaExceededError(
      `Maximum document count (${snapshot.limits.max_documents}) has been reached. Delete an unused document to upload more.`,
      {
        quotaType: "max_documents",
        used: snapshot.documents_count,
        limit: snapshot.limits.max_documents,
      }
    );
  }
  if (!isQuotaAvailable(snapshot.storage_bytes, incomingBytes, snapshot.limits.max_storage_bytes)) {
    throw new QuotaExceededError(
      `Storage quota (${Math.round(snapshot.limits.max_storage_bytes / (1024 * 1024))} MB) has been reached. Delete unused files to free space.`,
      {
        quotaType: "max_storage_bytes",
        used: snapshot.storage_bytes,
        limit: snapshot.limits.max_storage_bytes,
      }
    );
  }
  return snapshot;
}

export async function recordAiUsage(userId: string, requests: number, tokens: number): Promise<void> {
  const admin = createSupabaseAdminClient();
  await admin.rpc("increment_user_ai_usage", {
    p_user_id: userId,
    p_requests: requests,
    p_tokens: Math.max(0, Math.round(tokens)),
  });
}
