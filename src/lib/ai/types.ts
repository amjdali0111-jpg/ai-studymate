export type AiCapability = "chat" | "embed" | "vision_ocr" | "transcribe";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatCompletionResult {
  text: string;
  provider: string;
  model: string;
  tokensIn: number;
  tokensOut: number;
  latencyMs: number;
}

export interface EmbeddingResult {
  vectors: number[][];
  provider: string;
  model: string;
  dimensions: number;
}

export interface TranscriptionSegment {
  startSec: number;
  endSec: number;
  text: string;
}

export interface TranscriptionResult {
  text: string;
  segments: TranscriptionSegment[];
  provider: string;
  model: string;
  durationSeconds?: number;
}

export interface OcrResult {
  text: string;
  provider: string;
  model: string;
}

export interface ProviderConfig {
  slug: string;
  displayName: string;
  providerType: "gemini" | "openai" | "groq" | "openrouter" | "ollama";
  capabilities: AiCapability[];
  isEnabled: boolean;
  priority: number;
  envKeyName: string;
  chatModel?: string;
  embedModel?: string;
  transcribeModel?: string;
  embedDimensions?: number;
}

export interface AiProviderAdapter {
  readonly slug: string;
  readonly capabilities: readonly AiCapability[];
  isConfigured(): boolean;
  chat(messages: ChatMessage[], options?: { temperature?: number; maxTokens?: number; jsonMode?: boolean }): Promise<ChatCompletionResult>;
  embed?(texts: string[], dimensions?: number): Promise<EmbeddingResult>;
  ocrImage?(imageBuffer: Buffer, mimeType: string): Promise<OcrResult>;
  transcribeAudio?(audioBuffer: Buffer, filename: string, mimeType: string): Promise<TranscriptionResult>;
  healthCheck(): Promise<{ healthy: boolean; message?: string }>;
}

export class ProviderUnavailableError extends Error {
  public readonly status?: number;
  public readonly isQuotaError: boolean;

  constructor(provider: string, message: string, status?: number) {
    super(`[${provider}] ${message}`);
    this.name = "ProviderUnavailableError";
    this.status = status;
    this.isQuotaError = status === 429 || /quota|rate.?limit/i.test(message);
  }
}
