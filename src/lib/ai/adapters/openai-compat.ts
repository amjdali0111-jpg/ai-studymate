import { getProviderApiKey } from "@/lib/env";
import {
  ProviderUnavailableError,
  type AiCapability,
  type AiProviderAdapter,
  type ChatCompletionResult,
  type ChatMessage,
  type EmbeddingResult,
  type OcrResult,
  type TranscriptionResult,
} from "../types";

export class OpenAiCompatibleAdapter implements AiProviderAdapter {
  readonly slug: string;
  readonly capabilities: AiCapability[];
  private readonly baseUrl: string;
  private readonly envKeyName: string;
  private readonly chatModel: string;
  private readonly embedModel?: string;
  private readonly transcribeModel?: string;

  constructor(opts: {
    slug: string;
    baseUrl: string;
    envKeyName: string;
    capabilities: AiCapability[];
    chatModel: string;
    embedModel?: string;
    transcribeModel?: string;
  }) {
    this.slug = opts.slug;
    this.baseUrl = opts.baseUrl.replace(/\/+$/, "");
    this.envKeyName = opts.envKeyName;
    this.capabilities = opts.capabilities;
    this.chatModel = opts.chatModel;
    this.embedModel = opts.embedModel;
    this.transcribeModel = opts.transcribeModel;
  }

  isConfigured(): boolean {
    return Boolean(getProviderApiKey(this.envKeyName));
  }

  async chat(
    messages: ChatMessage[],
    options: { temperature?: number; maxTokens?: number; jsonMode?: boolean } = {}
  ): Promise<ChatCompletionResult> {
    const apiKey = getProviderApiKey(this.envKeyName);
    if (!apiKey) throw new ProviderUnavailableError(this.slug, `${this.envKeyName} is not configured.`);

    const started = Date.now();
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: this.chatModel,
        messages,
        temperature: options.temperature ?? 0.2,
        max_tokens: options.maxTokens ?? 2048,
        ...(options.jsonMode ? { response_format: { type: "json_object" } } : {}),
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new ProviderUnavailableError(this.slug, `Chat failed (${res.status}): ${errText.slice(0, 200)}`, res.status);
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };

    const text = data.choices?.[0]?.message?.content?.trim() || "";
    if (!text) {
      throw new ProviderUnavailableError(this.slug, "Empty chat response received.");
    }

    return {
      text,
      provider: this.slug,
      model: this.chatModel,
      tokensIn: data.usage?.prompt_tokens ?? 0,
      tokensOut: data.usage?.completion_tokens ?? 0,
      latencyMs: Date.now() - started,
    };
  }

  async embed(texts: string[], dimensions = 768): Promise<EmbeddingResult> {
    if (!this.embedModel) {
      throw new ProviderUnavailableError(this.slug, "Embedding model not supported by this provider.");
    }
    const apiKey = getProviderApiKey(this.envKeyName);
    if (!apiKey) throw new ProviderUnavailableError(this.slug, `${this.envKeyName} is not configured.`);

    const res = await fetch(`${this.baseUrl}/embeddings`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: this.embedModel,
        input: texts,
        dimensions,
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new ProviderUnavailableError(this.slug, `Embedding failed (${res.status}): ${errText.slice(0, 200)}`, res.status);
    }

    const data = (await res.json()) as { data?: Array<{ embedding: number[]; index: number }> };
    const vectors = (data.data || [])
      .sort((a, b) => a.index - b.index)
      .map((item) => item.embedding);

    return {
      vectors,
      provider: this.slug,
      model: this.embedModel,
      dimensions,
    };
  }

  async ocrImage(imageBuffer: Buffer, mimeType: string): Promise<OcrResult> {
    const apiKey = getProviderApiKey(this.envKeyName);
    if (!apiKey) throw new ProviderUnavailableError(this.slug, `${this.envKeyName} is not configured.`);

    const dataUrl = `data:${mimeType};base64,${imageBuffer.toString("base64")}`;
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: this.chatModel,
        temperature: 0,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: "Extract ALL visible text verbatim from this educational image (Arabic and/or English). Preserve structure. Do not invent missing content.",
              },
              { type: "image_url", image_url: { url: dataUrl } },
            ],
          },
        ],
      }),
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new ProviderUnavailableError(this.slug, `OCR failed (${res.status}): ${errText.slice(0, 200)}`, res.status);
    }

    const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
    return {
      text: data.choices?.[0]?.message?.content?.trim() || "",
      provider: this.slug,
      model: this.chatModel,
    };
  }

  async transcribeAudio(audioBuffer: Buffer, filename: string, mimeType: string): Promise<TranscriptionResult> {
    if (!this.transcribeModel) {
      throw new ProviderUnavailableError(this.slug, "Transcription model not configured.");
    }
    const apiKey = getProviderApiKey(this.envKeyName);
    if (!apiKey) throw new ProviderUnavailableError(this.slug, `${this.envKeyName} is not configured.`);

    const form = new FormData();
    form.append("model", this.transcribeModel);
    form.append("response_format", "verbose_json");
    form.append(
      "file",
      new Blob([new Uint8Array(audioBuffer)], { type: mimeType }),
      filename
    );

    const res = await fetch(`${this.baseUrl}/audio/transcriptions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}` },
      body: form,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new ProviderUnavailableError(this.slug, `Transcription failed (${res.status}): ${errText.slice(0, 200)}`, res.status);
    }

    const data = (await res.json()) as {
      text?: string;
      duration?: number;
      segments?: Array<{ start: number; end: number; text: string }>;
    };

    return {
      text: (data.text || "").trim(),
      durationSeconds: data.duration,
      segments: (data.segments || []).map((s) => ({
        startSec: Number(s.start || 0),
        endSec: Number(s.end || 0),
        text: String(s.text || "").trim(),
      })),
      provider: this.slug,
      model: this.transcribeModel,
    };
  }

  async healthCheck(): Promise<{ healthy: boolean; message?: string }> {
    const apiKey = getProviderApiKey(this.envKeyName);
    if (!apiKey) return { healthy: false, message: "API key not configured" };
    try {
      const res = await fetch(`${this.baseUrl}/models`, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      return res.ok ? { healthy: true } : { healthy: false, message: `HTTP ${res.status}` };
    } catch (err) {
      return { healthy: false, message: err instanceof Error ? err.message : "Network error" };
    }
  }
}
