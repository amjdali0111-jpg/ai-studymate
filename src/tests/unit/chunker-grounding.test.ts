import { describe, expect, it } from "vitest";
import { chunkExtractedSegments, detectLanguage, formatSourceLocation } from "@/lib/documents/chunker";
import {
  ABSTENTION_AR,
  ABSTENTION_EN,
  buildGroundedSystemPrompt,
  evaluateEvidenceSufficiency,
  isAbstentionResponse,
} from "@/lib/ai/grounding";

describe("Document Chunker & Language Detection", () => {
  it("detects English, Arabic, and mixed text", () => {
    expect(detectLanguage("Cellular respiration produces ATP inside mitochondria.")).toBe("en");
    expect(detectLanguage("تنتج عملية التنفس الخلوي جزيئات الطاقة داخل الميتوكوندريا.")).toBe("ar");
    expect(detectLanguage("تستخدم الخلية ATP لإنتاج الطاقة في eukaryotic cells")).toBe("mixed");
  });

  it("preserves exact page, slide, and timestamp metadata when chunking", () => {
    const longText = "Sentence one explains mitochondria. ".repeat(80);
    const chunks = chunkExtractedSegments(
      [{ pageNumber: 7, sectionHeading: "Energy Systems", content: longText }],
      { maxChars: 600, overlapChars: 100 }
    );
    expect(chunks.length).toBeGreaterThan(2);
    for (const c of chunks) {
      expect(c.pageNumber).toBe(7);
      expect(c.sectionHeading).toBe("Energy Systems");
      expect(c.sourceLocation).toContain("Page 7");
      expect(c.tokenCount).toBeGreaterThan(0);
    }
  });

  it("formats audio timestamps accurately", () => {
    expect(formatSourceLocation({ timestampStartSec: 65, timestampEndSec: 125 })).toBe("1:05-2:05");
  });
});

describe("Strict Source Grounding & Abstention", () => {
  it("abstains when evidence list is empty or below score threshold", () => {
    expect(evaluateEvidenceSufficiency([], 0.25)).toBe("insufficient");
    expect(
      evaluateEvidenceSufficiency(
        [
          {
            chunkId: "c1",
            documentId: "d1",
            documentTitle: "Doc",
            content: "irrelevant",
            sourceLocation: "Page 1",
            score: 0.1,
          },
        ],
        0.25
      )
    ).toBe("insufficient");
  });

  it("recognizes both English and Arabic abstention messages", () => {
    expect(isAbstentionResponse(ABSTENTION_EN)).toBe(true);
    expect(isAbstentionResponse(ABSTENTION_AR)).toBe(true);
    expect(isAbstentionResponse("Mitochondria generate ATP [SOURCE 1].")).toBe(false);
  });

  it("includes strict grounding rules and tutor waiting instruction in prompt", () => {
    const prompt = buildGroundedSystemPrompt({
      mode: "tutor",
      explanationLevel: "simple",
      answerLanguage: "ar",
      evidence: [
        {
          chunkId: "c1",
          documentId: "d1",
          documentTitle: "Biology.pdf",
          content: "ATP stores chemical energy.",
          sourceLocation: "Page 3",
          score: 0.9,
        },
      ],
    });
    expect(prompt).toContain("Biology.pdf");
    expect(prompt).toContain("Page 3");
    expect(prompt).toContain("WAIT for the learner's response");
    expect(prompt).toContain(ABSTENTION_AR);
  });
});
