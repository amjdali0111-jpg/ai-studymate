import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError, NotFoundError } from "@/lib/security/errors";
import { uuidSchema, localeSchema, explanationLevelSchema } from "@/lib/security/validation";
import { enforceAiQuota, recordAiUsage } from "@/lib/quotas/service";
import { runChatWithFallback } from "@/lib/ai/orchestrator";

const summarySchema = z.object({
  document_id: uuidSchema,
  language: localeSchema.default("en"),
  level: explanationLevelSchema.default("intermediate"),
});

export async function POST(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "summaries:post", userId, 15, 60_000);

    const parsed = summarySchema.safeParse(await request.json());
    if (!parsed.success) throw new ValidationError("Invalid summary request.");

    const { data: doc } = await supabase
      .from("documents")
      .select("id, title, status")
      .eq("id", parsed.data.document_id)
      .eq("user_id", userId)
      .maybeSingle();

    if (!doc) throw new NotFoundError("Document not found.");
    if (doc.status !== "ready") {
      throw new ValidationError("Document must finish processing before summarizing.");
    }

    await enforceAiQuota(userId, 1200);

    const { data: chunks } = await supabase
      .from("document_chunks")
      .select("source_location, content")
      .eq("document_id", doc.id)
      .eq("user_id", userId)
      .order("chunk_index", { ascending: true })
      .limit(18);

    const sourceText = (chunks || [])
      .map((c) => `[${c.source_location}] ${c.content}`)
      .join("\n\n")
      .slice(0, 14000);

    const langLabel = parsed.data.language === "ar" ? "Arabic (العربية)" : "English";
    const result = await runChatWithFallback(
      [
        {
          role: "system",
          content: `Summarize ONLY the provided study material in ${langLabel} at the "${parsed.data.level}" level. Cite source locations ([Page X] / [Slide X] / [MM:SS]). Do NOT add outside facts. Structure with: 1) Core Overview, 2) Key Concepts & Definitions, 3) Takeaways.`,
        },
        { role: "user", content: `Document: ${doc.title}\n\n${sourceText}` },
      ],
      { userId, operation: "summary", temperature: 0.2 }
    );

    await recordAiUsage(userId, 1, result.tokensIn + result.tokensOut);

    return NextResponse.json({
      summary: result.text,
      provider: result.provider,
      model: result.model,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
