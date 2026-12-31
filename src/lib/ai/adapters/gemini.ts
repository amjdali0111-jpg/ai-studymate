import { getProviderApiKey } from "@/lib/env";
import {
  ProviderUnavailableError,
  type AiProviderAdapter,
  type ChatCompletionResult,
  type ChatMessage,
  type EmbeddingResult,
  type OcrResult,
} from "../types";

export class GeminiAdapter implements AiProviderAdapter {
  readonly slug = "gemini";
  readonly capabilities = ["chat", "embed", "vision_ocr"] as const;
  private chatModel: string;
  private embedModel: string;

  constructor(chatModel?: string, embedModel?: string) {
    this.chatModel = chatModel || process.env.GEMINI_CHAT_MODEL || "gemini-2.5-flash";
    this.embedModel = embedModel || process.env.GEMINI_EMBED_MODEL || "text-embedding-004";
  }

  isConfigured(): boolean {
    return Boolean(getProviderApiKey("GEMINI_API_KEY"));
  }

  async chat(
    messages: ChatMessage[],
    options: { temperature?: number; maxTokens?: number; jsonMode?: boolean } = {}
  ): Promise<ChatCompletionResult> {
    const apiKey = getProviderApiKey("GEMINI_API_KEY");
    if (!apiKey) throw new ProviderUnavailableError(this.slug, "GEMINI_API_KEY is not configured.");

    const started = Date.now();
    const systemMsg = messages.find((m) => m.role === "system")?.content;
    const contents = messages
      .filter((m) => m.role !== "system")
      .map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));

    const body: Record<string, unknown> = {
      contents,
      generationConfig: {
        temperature: options.temperature ?? 0.2,
        maxOutputTokens: options.maxTokens ?? 2048,
        ...(options.jsonMode ? { responseMimeType: "application/json" } : {}),
      },
    };
    if (systemMsg) {
      body.systemInstruction = { parts: [{ text: systemMsg }] };
    }

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.chatModel)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new ProviderUnavailableError(this.slug, `Chat request failed (${res.status}): ${errText.slice(0, 200)}`, res.status);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };

    const text =
      data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("")?.trim() || "";
    if (!text) {
      throw new ProviderUnavailableError(this.slug, "Empty response returned from Gemini.");
    }

    return {
      text,
      provider: this.slug,
      model: this.chatModel,
      tokensIn: data.usageMetadata?.promptTokenCount ?? 0,
      tokensOut: data.usageMetadata?.candidatesTokenCount ?? 0,
      latencyMs: Date.now() - started,
    };
  }

  async embed(texts: string[], dimensions = 768): Promise<EmbeddingResult> {
    const apiKey = getProviderApiKey("GEMINI_API_KEY");
    if (!apiKey) throw new ProviderUnavailableError(this.slug, "GEMINI_API_KEY is not configured.");

    const requests = texts.map((text) => ({
      model: `models/${this.embedModel}`,
      content: { parts: [{ text }] },
      outputDimensionality: dimensions,
    }));

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.embedModel)}:batchEmbedContents?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requests }),
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new ProviderUnavailableError(this.slug, `Embedding failed (${res.status}): ${errText.slice(0, 200)}`, res.status);
    }

    const data = (await res.json()) as { embeddings?: Array<{ values?: number[] }> };
    const vectors = (data.embeddings || []).map((e) => e.values || []);
    if (vectors.length !== texts.length || vectors.some((v) => v.length !== dimensions)) {
      throw new ProviderUnavailableError(this.slug, "Unexpected embedding dimensions returned from Gemini.");
    }

    return {
      vectors,
      provider: this.slug,
      model: this.embedModel,
      dimensions,
    };
  }

  async ocrImage(imageBuffer: Buffer, mimeType: string): Promise<OcrResult> {
    const apiKey = getProviderApiKey("GEMINI_API_KEY");
    if (!apiKey) throw new ProviderUnavailableError(this.slug, "GEMINI_API_KEY is not configured.");

    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(this.chatModel)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: "Extract ALL readable text verbatim from this educational image (Arabic and/or English). Preserve headings, equations, bullet points, and tables in clean plain text. Do not invent or summarize anything that is not visible.",
                },
                {
                  inline_data: {
                    mime_type: mimeType,
                    data: imageBuffer.toString("base64"),
                  },
                },
              ],
            },
          ],
          generationConfig: { temperature: 0 },
        }),
      }
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => res.statusText);
      throw new ProviderUnavailableError(this.slug, `Vision OCR failed (${res.status}): ${errText.slice(0, 200)}`, res.status);
    }

    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("")?.trim() || "";
    return { text, provider: this.slug, model: this.chatModel };
  }

  async healthCheck(): Promise<{ healthy: boolean; message?: string }> {
    const apiKey = getProviderApiKey("GEMINI_API_KEY");
    if (!apiKey) return { healthy: false, message: "API key not configured" };
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`
      );
      return res.ok ? { healthy: true } : { healthy: false, message: `HTTP ${res.status}` };
    } catch (err) {
      return { healthy: false, message: err instanceof Error ? err.message : "Network error" };
    }
  }
}
