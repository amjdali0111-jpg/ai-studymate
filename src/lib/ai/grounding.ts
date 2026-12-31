/**
 * Strict source-grounding rules, abstention detection, and prompt construction.
 */

export const ABSTENTION_EN = "The answer could not be verified from your uploaded materials.";
export const ABSTENTION_AR = "تعذر التحقق من الإجابة من خلال المواد التي قمت برفعها.";
export const MIN_EVIDENCE_SCORE = 0.3;

export interface EvidenceChunk {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  content: string;
  pageNumber?: number | null;
  slideNumber?: number | null;
  timestampStartSec?: number | null;
  timestampEndSec?: number | null;
  sectionHeading?: string | null;
  sourceLocation: string;
  score: number;
}

export function getAbstentionText(language: "en" | "ar"): string {
  return language === "ar" ? ABSTENTION_AR : ABSTENTION_EN;
}

export function evaluateEvidenceSufficiency(
  evidence: EvidenceChunk[],
  minScore = MIN_EVIDENCE_SCORE
): "sufficient" | "insufficient" {
  if (!evidence || evidence.length === 0) return "insufficient";
  const topScore = Math.max(...evidence.map((e) => e.score));
  return topScore >= minScore ? "sufficient" : "insufficient";
}

export function buildCitationList(evidence: EvidenceChunk[]) {
  return evidence.map((e, idx) => ({
    index: idx + 1,
    chunk_id: e.chunkId,
    document_id: e.documentId,
    document_title: e.documentTitle,
    page_number: e.pageNumber ?? null,
    slide_number: e.slideNumber ?? null,
    timestamp_start_sec: e.timestampStartSec ?? null,
    timestamp_end_sec: e.timestampEndSec ?? null,
    section_heading: e.sectionHeading ?? null,
    source_location: e.sourceLocation,
    excerpt: e.content.slice(0, 220),
    score: Math.round(e.score * 100) / 100,
  }));
}

export function isAbstentionResponse(text: string): boolean {
  const normalized = text.toLowerCase();
  return (
    normalized.includes("could not be verified from your uploaded materials") ||
    normalized.includes("تعذر التحقق من الإجابة من خلال المواد")
  );
}

export function buildGroundedSystemPrompt(opts: {
  mode: "chat" | "tutor";
  explanationLevel: "simple" | "intermediate" | "advanced";
  answerLanguage: "en" | "ar";
  evidence: EvidenceChunk[];
}): string {
  const abstention = getAbstentionText(opts.answerLanguage);
  const langLabel = opts.answerLanguage === "ar" ? "Arabic (العربية)" : "English";

  const levelGuidance = {
    simple: "Use clear, beginner-friendly language, short paragraphs, and define technical terms while keeping original terminology.",
    intermediate: "Provide a balanced, structured explanation with examples grounded strictly in the excerpts.",
    advanced: "Provide precise, concise, technically rigorous explanations preserving exact terminology from the source.",
  }[opts.explanationLevel];

  const evidenceBlock = opts.evidence
    .map(
      (e, i) =>
        `[SOURCE ${i + 1}] Document: "${e.documentTitle}" | Location: ${e.sourceLocation}\n${e.content}`
    )
    .join("\n\n---\n\n");

  const tutorInstruction =
    opts.mode === "tutor"
      ? `
INTERACTIVE TUTOR MODE RULES:
- Teach ONE manageable section at a time based strictly on the provided sources.
- Explain clearly at the selected level, then end with ONE focused comprehension question for the learner.
- WAIT for the learner's response — never answer your own question or skip ahead to the next section.
- When evaluating a learner's answer, praise what is right, gently correct mistakes citing the source, and offer a hint if they struggled.`
      : "";

  return `You are AI StudyMate, a strictly source-grounded educational assistant.

MANDATORY GROUNDING RULES (NEVER VIOLATE):
1. Answer ONLY using facts explicitly supported by the [SOURCE N] excerpts below.
2. Cite sources inline as [SOURCE 1], [SOURCE 2], etc., matching the exact excerpt numbers below.
3. NEVER invent document content, page numbers, slide numbers, timestamps, quotes, or external facts.
4. If the provided excerpts do NOT contain enough evidence to answer the question accurately, respond with:
   "${abstention}"
   You may briefly note what topic is missing, without filling it from outside knowledge.
5. Respond in ${langLabel}. Keep important technical terms in their original language when helpful (e.g., Arabic explanation with the English term in parentheses).
6. Explanation level: ${opts.explanationLevel}. ${levelGuidance}${tutorInstruction}

RETRIEVED SOURCES:
${evidenceBlock || "(No matching excerpts retrieved from the user's documents.)"}`;
}
