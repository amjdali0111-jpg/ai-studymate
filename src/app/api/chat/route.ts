import { NextResponse } from "next/server";
import { requireUser, enforceRateLimitAsync } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { chatRequestSchema } from "@/lib/security/validation";
import { enforceAiQuota, recordAiUsage } from "@/lib/quotas/service";
import { retrieveUserEvidence } from "@/lib/rag/retriever";
import {
  buildCitationList,
  buildGroundedSystemPrompt,
  evaluateEvidenceSufficiency,
  getAbstentionText,
  isAbstentionResponse,
  MIN_EVIDENCE_SCORE,
} from "@/lib/ai/grounding";
import { runChatWithFallback } from "@/lib/ai/orchestrator";
import { detectLanguage } from "@/lib/documents/chunker";
import type { ChatMessage } from "@/lib/ai/types";

const ESTIMATED_CHAT_TOKENS = 800;

function resolveAnswerLanguage(
  requested: "auto" | "en" | "ar",
  userMessage: string
): "en" | "ar" {
  if (requested === "ar" || requested === "en") return requested;
  return detectLanguage(userMessage) === "ar" ? "ar" : "en";
}

export async function POST(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    await enforceRateLimitAsync(request, "chat:post", userId, 30, 60_000);

    const parsed = chatRequestSchema.safeParse(await request.json());
    if (!parsed.success) {
      throw new ValidationError("Invalid chat request.", { issues: parsed.error.flatten().fieldErrors });
    }

    const input = parsed.data;
    const answerLang = resolveAnswerLanguage(input.answer_language, input.message);

    // Server-side monthly AI quota enforcement (reads limits from usage_quotas)
    await enforceAiQuota(userId, ESTIMATED_CHAT_TOKENS);

    // Create or verify conversation ownership
    let conversationId = input.conversation_id;
    if (conversationId) {
      const { data: existing } = await supabase
        .from("conversations")
        .select("id")
        .eq("id", conversationId)
        .eq("user_id", userId)
        .maybeSingle();
      if (!existing) throw new ValidationError("Conversation not found.");
    } else {
      const { data: created, error: convErr } = await supabase
        .from("conversations")
        .insert({
          user_id: userId,
          document_id: input.document_id ?? null,
          title: input.message.slice(0, 80),
          mode: input.mode,
          explanation_level: input.explanation_level,
          question_language: input.question_language,
          answer_language: input.answer_language,
        })
        .select("id")
        .single();
      if (convErr || !created) throw convErr || new Error("Failed to create conversation.");
      conversationId = created.id;
    }

    // Save user message
    await supabase.from("messages").insert({
      conversation_id: conversationId,
      user_id: userId,
      role: "user",
      content: input.message,
      evidence_status: "system",
    });

    // Retrieve strictly user-scoped evidence from pgvector + FTS
    const evidence = await retrieveUserEvidence({
      userId,
      query: input.message,
      documentIds: input.document_id ? [input.document_id] : undefined,
      matchCount: 6,
      mode: "hybrid",
    });

    const sufficiency = evaluateEvidenceSufficiency(evidence, MIN_EVIDENCE_SCORE);

    // Strict abstention when no grounded evidence exists
    if (sufficiency === "insufficient") {
      const abstentionText = getAbstentionText(answerLang);
      const { data: savedMsg } = await supabase
        .from("messages")
        .insert({
          conversation_id: conversationId,
          user_id: userId,
          role: "assistant",
          content: abstentionText,
          citations: [],
          evidence_status: "abstention",
        })
        .select("*")
        .single();

      return NextResponse.json({
        conversationId,
        message: savedMsg,
        evidenceStatus: "abstention",
        citations: [],
      });
    }

    // Fetch last 8 turns for multi-turn tutoring continuity
    const { data: history } = await supabase
      .from("messages")
      .select("role, content")
      .eq("conversation_id", conversationId)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(8);

    const systemPrompt = buildGroundedSystemPrompt({
      mode: input.mode,
      explanationLevel: input.explanation_level,
      answerLanguage: answerLang,
      evidence,
    });

    const messages: ChatMessage[] = [
      { role: "system", content: systemPrompt },
      ...(history || [])
        .reverse()
        .filter((m) => m.role === "user" || m.role === "assistant")
        .map((m) => ({
          role: m.role as "user" | "assistant",
          content: m.content,
        })),
    ];

    const completion = await runChatWithFallback(messages, {
      userId,
      operation: input.mode === "tutor" ? "tutor" : "rag_chat",
      temperature: 0.2,
    });

    await recordAiUsage(userId, 1, completion.tokensIn + completion.tokensOut);

    const abstained = isAbstentionResponse(completion.text);
    const citations = abstained ? [] : buildCitationList(evidence);
    const evidenceStatus = abstained ? "abstention" : "grounded";

    const { data: assistantMsg } = await supabase
      .from("messages")
      .insert({
        conversation_id: conversationId,
        user_id: userId,
        role: "assistant",
        content: completion.text,
        citations,
        evidence_status: evidenceStatus,
        provider: completion.provider,
        model: completion.model,
        tokens_in: completion.tokensIn,
        tokens_out: completion.tokensOut,
        latency_ms: completion.latencyMs,
      })
      .select("*")
      .single();

    await supabase
      .from("conversations")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", conversationId)
      .eq("user_id", userId);

    return NextResponse.json({
      conversationId,
      message: assistantMsg,
      evidenceStatus,
      citations,
      provider: completion.provider,
      fallbackUsed: completion.fallbackUsed,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
