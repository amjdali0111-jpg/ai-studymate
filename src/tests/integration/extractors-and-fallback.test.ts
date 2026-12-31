import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { extractPptxSegments, extractTxtSegments } from "@/lib/documents/extractors";
import { executeWithFallback } from "@/lib/ai/orchestrator";
import { ProviderUnavailableError, type AiProviderAdapter } from "@/lib/ai/types";

describe("Integration: Document Extractors", () => {
  it("extracts TXT sections with headings and page numbers", () => {
    const sample = "# Chapter 1\nPhotosynthesis converts light energy.\n\n# Chapter 2\nCellular respiration releases ATP.";
    const segments = extractTxtSegments(Buffer.from(sample, "utf-8"));
    expect(segments.length).toBe(2);
    expect(segments[0].sectionHeading).toBe("Chapter 1");
    expect(segments[0].pageNumber).toBe(1);
    expect(segments[1].sectionHeading).toBe("Chapter 2");
    expect(segments[1].pageNumber).toBe(2);
  });

  it("extracts PPTX slides preserving exact slide numbers and XML unescaping", async () => {
    const zip = new JSZip();
    zip.file(
      "ppt/slides/slide1.xml",
      `<p:sld><a:t>Intro &amp; Overview</a:t><a:t>Welcome to Algorithms</a:t></p:sld>`
    );
    zip.file(
      "ppt/slides/slide2.xml",
      `<p:sld><a:t>Binary Search</a:t><a:t>Runs in O(log n) time.</a:t></p:sld>`
    );
    const buffer = await zip.generateAsync({ type: "nodebuffer" });
    const slides = await extractPptxSegments(buffer);
    expect(slides.length).toBe(2);
    expect(slides[0].slideNumber).toBe(1);
    expect(slides[0].content).toContain("Intro & Overview");
    expect(slides[1].slideNumber).toBe(2);
    expect(slides[1].content).toContain("O(log n)");
  });
});

describe("Integration: AI Multi-Provider Fallback", () => {
  it("automatically falls back when primary provider hits quota", async () => {
    const failingPrimary: AiProviderAdapter = {
      slug: "primary",
      capabilities: ["chat"],
      isConfigured: () => true,
      chat: async () => {
        throw new ProviderUnavailableError("primary", "Rate limit exceeded", 429);
      },
      healthCheck: async () => ({ healthy: false }),
    };

    const healthyFallback: AiProviderAdapter = {
      slug: "backup",
      capabilities: ["chat"],
      isConfigured: () => true,
      chat: async () => ({
        text: "Grounded answer from backup [SOURCE 1]",
        provider: "backup",
        model: "backup-model",
        tokensIn: 10,
        tokensOut: 8,
        latencyMs: 42,
      }),
      healthCheck: async () => ({ healthy: true }),
    };

    const out = await executeWithFallback({
      capability: "chat",
      operation: "rag_chat",
      adaptersOverride: [{ adapter: failingPrimary }, { adapter: healthyFallback }],
      run: (a) => a.chat([{ role: "user", content: "Explain ATP" }]),
    });

    expect(out.provider).toBe("backup");
    expect(out.fallbackUsed).toBe(true);
    expect(out.result.text).toContain("backup");
  });

  it("throws cleanly without fabricating answers when ALL providers fail", async () => {
    const dead: AiProviderAdapter = {
      slug: "dead",
      capabilities: ["chat"],
      isConfigured: () => true,
      chat: async () => {
        throw new ProviderUnavailableError("dead", "Service down", 503);
      },
      healthCheck: async () => ({ healthy: false }),
    };

    await expect(
      executeWithFallback({
        capability: "chat",
        operation: "rag_chat",
        adaptersOverride: [{ adapter: dead }],
        run: (a) => a.chat([{ role: "user", content: "Hi" }]),
      })
    ).rejects.toThrow(/All configured chat providers failed/);
  });
});
