export interface ExtractedSegment {
  pageNumber?: number;
  slideNumber?: number;
  timestampStartSec?: number;
  timestampEndSec?: number;
  sectionHeading?: string;
  content: string;
  metadata?: Record<string, unknown>;
}

export interface DocumentChunkDraft {
  chunkIndex: number;
  pageNumber?: number;
  slideNumber?: number;
  timestampStartSec?: number;
  timestampEndSec?: number;
  sectionHeading?: string;
  sourceLocation: string;
  content: string;
  tokenCount: number;
}

export function normalizeText(text: string): string {
  return text
    .replace(/\u0000/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function estimateTokenCount(text: string): number {
  if (!text.trim()) return 0;
  // Works reasonably for both English (~4 chars/token) and Arabic (~2.5 chars/token)
  const hasArabic = /[\u0600-\u06FF]/.test(text);
  const charsPerToken = hasArabic ? 2.6 : 4;
  return Math.max(1, Math.ceil(text.length / charsPerToken));
}

export function detectLanguage(text: string): "ar" | "en" | "mixed" {
  const sample = text.slice(0, 4000);
  const arabicChars = (sample.match(/[\u0600-\u06FF]/g) || []).length;
  const latinChars = (sample.match(/[A-Za-z]/g) || []).length;
  const total = arabicChars + latinChars;
  if (total === 0) return "en";
  const arRatio = arabicChars / total;
  if (arRatio > 0.65) return "ar";
  if (arRatio < 0.2) return "en";
  return "mixed";
}

export function formatSourceLocation(seg: Pick<ExtractedSegment, "pageNumber" | "slideNumber" | "timestampStartSec" | "timestampEndSec" | "sectionHeading">): string {
  const parts: string[] = [];
  if (typeof seg.pageNumber === "number") parts.push(`Page ${seg.pageNumber}`);
  if (typeof seg.slideNumber === "number") parts.push(`Slide ${seg.slideNumber}`);
  if (typeof seg.timestampStartSec === "number") {
    const start = Math.floor(seg.timestampStartSec);
    const mm = Math.floor(start / 60);
    const ss = String(start % 60).padStart(2, "0");
    if (typeof seg.timestampEndSec === "number") {
      const end = Math.floor(seg.timestampEndSec);
      const em = Math.floor(end / 60);
      const es = String(end % 60).padStart(2, "0");
      parts.push(`${mm}:${ss}-${em}:${es}`);
    } else {
      parts.push(`${mm}:${ss}`);
    }
  }
  if (seg.sectionHeading) parts.push(seg.sectionHeading);
  return parts.join(" · ") || "Document";
}

/**
 * Splits extracted document segments into overlapping retrieval chunks while
 * preserving exact source metadata (page, slide, timestamp, section heading).
 */
export function chunkExtractedSegments(
  segments: ExtractedSegment[],
  options: { maxChars?: number; overlapChars?: number } = {}
): DocumentChunkDraft[] {
  const maxChars = options.maxChars ?? 1200;
  const overlapChars = Math.min(options.overlapChars ?? 180, Math.floor(maxChars / 3));
  const chunks: DocumentChunkDraft[] = [];

  let chunkIndex = 0;

  for (const seg of segments) {
    const clean = normalizeText(seg.content);
    if (!clean) continue;

    const sourceLocation = formatSourceLocation(seg);

    if (clean.length <= maxChars) {
      chunks.push({
        chunkIndex: chunkIndex++,
        pageNumber: seg.pageNumber,
        slideNumber: seg.slideNumber,
        timestampStartSec: seg.timestampStartSec,
        timestampEndSec: seg.timestampEndSec,
        sectionHeading: seg.sectionHeading,
        sourceLocation,
        content: clean,
        tokenCount: estimateTokenCount(clean),
      });
      continue;
    }

    let start = 0;
    while (start < clean.length) {
      let end = Math.min(clean.length, start + maxChars);
      if (end < clean.length) {
        // Prefer breaking on paragraph, sentence, or whitespace boundary
        const paraBreak = clean.lastIndexOf("\n\n", end);
        const sentenceBreak = Math.max(
          clean.lastIndexOf(". ", end),
          clean.lastIndexOf(".\n", end),
          clean.lastIndexOf("؟ ", end),
          clean.lastIndexOf("। ", end)
        );
        const spaceBreak = clean.lastIndexOf(" ", end);
        const minGood = start + Math.floor(maxChars * 0.5);
        if (paraBreak >= minGood) end = paraBreak;
        else if (sentenceBreak >= minGood) end = sentenceBreak + 1;
        else if (spaceBreak >= minGood) end = spaceBreak;
      }

      const slice = clean.slice(start, end).trim();
      if (slice.length > 0) {
        chunks.push({
          chunkIndex: chunkIndex++,
          pageNumber: seg.pageNumber,
          slideNumber: seg.slideNumber,
          timestampStartSec: seg.timestampStartSec,
          timestampEndSec: seg.timestampEndSec,
          sectionHeading: seg.sectionHeading,
          sourceLocation,
          content: slice,
          tokenCount: estimateTokenCount(slice),
        });
      }

      if (end >= clean.length) break;
      start = Math.max(start + 1, end - overlapChars);
    }
  }

  return chunks;
}
