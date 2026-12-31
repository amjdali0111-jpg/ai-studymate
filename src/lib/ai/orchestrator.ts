import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseAdminConfigured } from "@/lib/env";
import { GeminiAdapter } from "./adapters/gemini";
import { OpenAiCompatibleAdapter } from "./adapters/openai-compat";
import {
  ProviderUnavailableError,
  type AiCapability,
  type AiProviderAdapter,
  type ChatCompletionResult,
  type ChatMessage,
  type EmbeddingResult,
  type OcrResult,
  type TranscriptionResult,
} from "./types";

interface DbProviderRow {
  id: string;
  slug: string;
  is_enabled: boolean;
  priority: number;
  config: Record<string, string | number | undefined>;
}

function createDefaultAdapters(): AiProviderAdapter[] {
  return [
    new GeminiAdapter(),
    new OpenAiCompatibleAdapter({
      slug: "groq",
      baseUrl: "https://api.groq.com/openai/v1",
      envKeyName: "GROQ_API_KEY",
      capabilities: ["chat", "transcribe"],
      chatModel: process.env.GROQ_CHAT_MODEL || "llama-3.3-70b-versatile",
      transcribeModel: process.env.GROQ_TRANSCRIBE_MODEL || "whisper-large-v3-turbo",
    }),
    new OpenAiCompatibleAdapter({
      slug: "openai",
      baseUrl: "https://api.openai.com/v1",
      envKeyName: "OPENAI_API_KEY",
      capabilities: ["chat", "embed", "vision_ocr", "transcribe"],
      chatModel: process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini",
      embedModel: process.env.OPENAI_EMBED_MODEL || "text-embedding-3-small",
      transcribeModel: process.env.OPENAI_TRANSCRIBE_MODEL || "whisper-1",
    }),
    new OpenAiCompatibleAdapter({
      slug: "openrouter",
      baseUrl: "https://openrouter.ai/api/v1",
      envKeyName: "OPENROUTER_API_KEY",
      capabilities: ["chat"],
      chatModel: process.env.OPENROUTER_CHAT_MODEL || "meta-llama/llama-3.3-70b-instruct:free",
    }),
  ];
}

function buildAdapterFromRow(row: DbProviderRow): AiProviderAdapter | null {
  const cfg = row.config || {};
  switch (row.slug) {
    case "gemini":
      return new GeminiAdapter(cfg.chatModel as string | undefined, cfg.embedModel as string | undefined);
    case "groq":
      return new OpenAiCompatibleAdapter({
        slug: "groq",
        baseUrl: "https://api.groq.com/openai/v1",
        envKeyName: "GROQ_API_KEY",
        capabilities: ["chat", "transcribe"],
        chatModel: (cfg.chatModel as string) || process.env.GROQ_CHAT_MODEL || "llama-3.3-70b-versatile",
        transcribeModel: (cfg.transcribeModel as string) || process.env.GROQ_TRANSCRIBE_MODEL || "whisper-large-v3-turbo",
      });
    case "openai":
      return new OpenAiCompatibleAdapter({
        slug: "openai",
        baseUrl: "https://api.openai.com/v1",
        envKeyName: "OPENAI_API_KEY",
        capabilities: ["chat", "embed", "vision_ocr", "transcribe"],
        chatModel: (cfg.chatModel as string) || process.env.OPENAI_CHAT_MODEL || "gpt-4o-mini",
        embedModel: (cfg.embedModel as string) || process.env.OPENAI_EMBED_MODEL || "text-embedding-3-small",
        transcribeModel: (cfg.transcribeModel as string) || process.env.OPENAI_TRANSCRIBE_MODEL || "whisper-1",
      });
    case "openrouter":
      return new OpenAiCompatibleAdapter({
        slug: "openrouter",
        baseUrl: "https://openrouter.ai/api/v1",
        envKeyName: "OPENROUTER_API_KEY",
        capabilities: ["chat"],
        chatModel: (cfg.chatModel as string) || process.env.OPENROUTER_CHAT_MODEL || "meta-llama/llama-3.3-70b-instruct:free",
      });
    default:
      return null;
  }
}

export async function getOrderedAdapters(capability: AiCapability): Promise<Array<{ adapter: AiProviderAdapter; dbId?: string }>> {
  if (!isSupabaseAdminConfigured()) {
    return createDefaultAdapters()
      .filter((a) => a.capabilities.includes(capability) && a.isConfigured())
      .map((adapter) => ({ adapter }));
  }

  try {
    const admin = createSupabaseAdminClient();
    const { data: rows } = await admin
      .from("ai_providers")
      .select("id, slug, is_enabled, priority, config")
      .eq("is_enabled", true)
      .order("priority", { ascending: true });

    if (!rows || rows.length === 0) {
      return createDefaultAdapters()
        .filter((a) => a.capabilities.includes(capability) && a.isConfigured())
        .map((adapter) => ({ adapter }));
    }

    const ordered: Array<{ adapter: AiProviderAdapter; dbId?: string }> = [];
    for (const row of rows as DbProviderRow[]) {
      const adapter = buildAdapterFromRow(row);
      if (adapter && adapter.capabilities.includes(capability) && adapter.isConfigured()) {
        ordered.push({ adapter, dbId: row.id });
      }
    }
    return ordered;
  } catch {
    return createDefaultAdapters()
      .filter((a) => a.capabilities.includes(capability) && a.isConfigured())
      .map((adapter) => ({ adapter }));
  }
}

let telemetryFailures = 0;

export function getTelemetryErrorCount(): number {
  return telemetryFailures;
}

async function logProviderUsage(entry: {
  providerId?: string;
  providerSlug: string;
  userId?: string;
  operation: string;
  model?: string;
  status: "success" | "fallback_used" | "failed" | "quota_exceeded";
  tokensIn?: number;
  tokensOut?: number;
  latencyMs?: number;
  errorCode?: string;
}) {
  if (!isSupabaseAdminConfigured()) return;
  try {
    const admin = createSupabaseAdminClient();
    const { error } = await admin.from("provider_usage").insert({
      provider_id: entry.providerId ?? null,
      provider_slug: entry.providerSlug,
      user_id: entry.userId ?? null,
      operation: entry.operation,
      model: entry.model ?? "",
      status: entry.status,
      tokens_in: entry.tokensIn ?? 0,
      tokens_out: entry.tokensOut ?? 0,
      latency_ms: entry.latencyMs ?? null,
      error_code: entry.errorCode ?? null,
    });
    if (error) {
      telemetryFailures += 1;
      console.error("[PROVIDER_TELEMETRY_ERROR]", error.message);
    }
  } catch (err) {
    telemetryFailures += 1;
    console.error("[PROVIDER_TELEMETRY_ERROR]", err instanceof Error ? err.message : "Unknown telemetry failure");
  }
}

/**
 * Executes chat completion across priority-ordered configured providers with
 * automatic fallback when an upstream provider fails or hits rate limits.
 * NEVER fabricates a response when all providers fail.
 */
export async function executeWithFallback<T>(opts: {
  capability: AiCapability;
  operation: string;
  userId?: string;
  adaptersOverride?: Array<{ adapter: AiProviderAdapter; dbId?: string }>;
  run: (adapter: AiProviderAdapter) => Promise<T>;
  getUsage?: (result: T) => { model?: string; tokensIn?: number; tokensOut?: number; latencyMs?: number };
}): Promise<{ result: T; provider: string; fallbackUsed: boolean }> {
  const candidates = opts.adaptersOverride ?? (await getOrderedAdapters(opts.capability));
  if (candidates.length === 0) {
    throw new ProviderUnavailableError(
      "orchestrator",
      `No configured AI provider supports "${opts.capability}". Please configure at least one provider API key on the server.`
    );
  }

  const errors: string[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const { adapter, dbId } = candidates[i];
    try {
      const result = await opts.run(adapter);
      const usage = opts.getUsage?.(result) ?? {};
      await logProviderUsage({
        providerId: dbId,
        providerSlug: adapter.slug,
        userId: opts.userId,
        operation: opts.operation,
        model: usage.model,
        status: i === 0 ? "success" : "fallback_used",
        tokensIn: usage.tokensIn,
        tokensOut: usage.tokensOut,
        latencyMs: usage.latencyMs,
      });
      return { result, provider: adapter.slug, fallbackUsed: i > 0 };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unknown provider error";
      const isQuota = err instanceof ProviderUnavailableError && err.isQuotaError;
      errors.push(msg);
      await logProviderUsage({
        providerId: dbId,
        providerSlug: adapter.slug,
        userId: opts.userId,
        operation: opts.operation,
        status: isQuota ? "quota_exceeded" : "failed",
        errorCode: isQuota ? "RATE_LIMIT" : "PROVIDER_ERROR",
      });
    }
  }

  throw new ProviderUnavailableError(
    "orchestrator",
    `All configured ${opts.capability} providers failed. Last errors: ${errors.join(" | ")}`
  );
}

export async function runChatWithFallback(
  messages: ChatMessage[],
  opts: { userId?: string; operation?: string; temperature?: number; maxTokens?: number; jsonMode?: boolean } = {}
): Promise<ChatCompletionResult & { fallbackUsed: boolean }> {
  const { result, fallbackUsed } = await executeWithFallback<ChatCompletionResult>({
    capability: "chat",
    operation: opts.operation || "chat",
    userId: opts.userId,
    run: (adapter) =>
      adapter.chat(messages, {
        temperature: opts.temperature,
        maxTokens: opts.maxTokens,
        jsonMode: opts.jsonMode,
      }),
    getUsage: (r) => ({
      model: r.model,
      tokensIn: r.tokensIn,
      tokensOut: r.tokensOut,
      latencyMs: r.latencyMs,
    }),
  });
  return { ...result, fallbackUsed };
}

export async function runEmbedWithFallback(
  texts: string[],
  opts: { userId?: string; dimensions?: number } = {}
): Promise<EmbeddingResult> {
  const { result } = await executeWithFallback<EmbeddingResult>({
    capability: "embed",
    operation: "embed",
    userId: opts.userId,
    run: async (adapter) => {
      if (!adapter.embed) throw new ProviderUnavailableError(adapter.slug, "No embed method");
      return adapter.embed(texts, opts.dimensions ?? 768);
    },
    getUsage: (r) => ({ model: r.model }),
  });
  return result;
}

export async function runOcrWithFallback(
  buffer: Buffer,
  mimeType: string,
  userId?: string
): Promise<OcrResult> {
  const { result } = await executeWithFallback<OcrResult>({
    capability: "vision_ocr",
    operation: "ocr",
    userId,
    run: async (adapter) => {
      if (!adapter.ocrImage) throw new ProviderUnavailableError(adapter.slug, "No OCR method");
      return adapter.ocrImage(buffer, mimeType);
    },
    getUsage: (r) => ({ model: r.model }),
  });
  return result;
}

export async function runTranscriptionWithFallback(
  buffer: Buffer,
  filename: string,
  mimeType: string,
  userId?: string
): Promise<TranscriptionResult> {
  const { result } = await executeWithFallback<TranscriptionResult>({
    capability: "transcribe",
    operation: "transcribe",
    userId,
    run: async (adapter) => {
      if (!adapter.transcribeAudio) throw new ProviderUnavailableError(adapter.slug, "No transcription method");
      return adapter.transcribeAudio(buffer, filename, mimeType);
    },
    getUsage: (r) => ({ model: r.model }),
  });
  return result;
}
