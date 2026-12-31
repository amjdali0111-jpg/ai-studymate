import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError, NotFoundError } from "@/lib/security/errors";
import { uuidSchema, localeSchema } from "@/lib/security/validation";
import { enforceAiQuota, recordAiUsage } from "@/lib/quotas/service";
import { runChatWithFallback } from "@/lib/ai/orchestrator";

const generateSchema = z.object({
  document_id: uuidSchema,
  deck_id: uuidSchema.optional(),
  deck_title: z.string().trim().max(200).optional(),
  count: z.number().int().min(1).max(20).default(8),
  language: localeSchema.default("en"),
});

export async function POST(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "flashcards:generate", userId, 10, 60_000);
    const parsed = generateSchema.safeParse(await request.json());
    if (!parsed.success) throw new ValidationError("Invalid generation request.");

    const { data: doc } = await supabase
      .from("documents")
      .select("id, title, status")
      .eq("id", parsed.data.document_id)
      .eq("user_id", userId)
      .maybeSingle();

    if (!doc) throw new NotFoundError("Document not found.");
    if (doc.status !== "ready") throw new ValidationError("Document is not processed yet.");

    await enforceAiQuota(userId, 1000);

    const { data: chunks } = await supabase
      .from("document_chunks")
      .select("source_location, content")
      .eq("document_id", doc.id)
      .eq("user_id", userId)
      .order("chunk_index", { ascending: true })
      .limit(14);

    const source = (chunks || [])
      .map((c) => `[${c.source_location}] ${c.content}`)
      .join("\n\n")
      .slice(0, 11000);

    const aiRes = await runChatWithFallback(
      [
        {
          role: "system",
          content: `Create ${parsed.data.count} high-yield study flashcards grounded strictly in the provided excerpts.
Language: ${parsed.data.language === "ar" ? "Arabic (العربية)" : "English"}.
Return ONLY JSON: {"cards":[{"front":"question or term","back":"concise answer grounded in excerpt","topic":"string","difficulty":"easy|intermediate|hard","source_location":"exact [location] from excerpt"}]}.`,
        },
        { role: "user", content: source },
      ],
      { userId, operation: "flashcards_generate", temperature: 0.25, jsonMode: true }
    );

    await recordAiUsage(userId, 1, aiRes.tokensIn + aiRes.tokensOut);

    const payload = JSON.parse(aiRes.text) as {
      cards?: Array<{ front: string; back: string; topic?: string; difficulty?: string; source_location?: string }>;
    };
    const valid = (payload.cards || []).filter((c) => c.front && c.back);
    if (valid.length === 0) throw new Error("No valid flashcards were returned.");

    let deckId = parsed.data.deck_id;
    if (!deckId) {
      const { data: deck, error: dErr } = await supabase
        .from("flashcard_decks")
        .insert({
          user_id: userId,
          document_id: doc.id,
          title: parsed.data.deck_title || `${doc.title} — Cards`,
          language: parsed.data.language,
        })
        .select("id")
        .single();
      if (dErr || !deck) throw dErr || new Error("Failed to create deck.");
      deckId = deck.id;
    }

    const { data: cards, error: cErr } = await supabase
      .from("flashcards")
      .insert(
        valid.map((c) => ({
          deck_id: deckId,
          user_id: userId,
          document_id: doc.id,
          front: c.front,
          back: c.back,
          topic: c.topic || "General",
          difficulty: c.difficulty === "easy" || c.difficulty === "hard" ? c.difficulty : "intermediate",
          source_citation: { source_location: c.source_location || "" },
          is_ai_generated: true,
        }))
      )
      .select("*");

    if (cErr) throw cErr;
    return NextResponse.json({ deckId, cards: cards || [] }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
