import { NextResponse } from "next/server";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { flashcardDeckCreateSchema, flashcardCreateSchema } from "@/lib/security/validation";

export async function GET(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    const { searchParams } = new URL(request.url);
    const dueOnly = searchParams.get("due") === "1";

    const [{ data: decks }, { data: cards }] = await Promise.all([
      supabase.from("flashcard_decks").select("*").eq("user_id", userId).order("updated_at", { ascending: false }),
      (() => {
        let q = supabase.from("flashcards").select("*").eq("user_id", userId).order("due_at", { ascending: true });
        if (dueOnly) q = q.lte("due_at", new Date().toISOString());
        return q;
      })(),
    ]);

    return NextResponse.json({ decks: decks || [], cards: cards || [] });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "flashcards:post", userId, 60, 60_000);
    const body = (await request.json()) as Record<string, unknown>;

    if (body.kind === "deck") {
      const parsed = flashcardDeckCreateSchema.safeParse(body);
      if (!parsed.success) throw new ValidationError("Invalid deck details.");
      const { data, error } = await supabase
        .from("flashcard_decks")
        .insert({ ...parsed.data, user_id: userId, document_id: parsed.data.document_id ?? null })
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ deck: data }, { status: 201 });
    }

    const parsed = flashcardCreateSchema.safeParse(body);
    if (!parsed.success) throw new ValidationError("Invalid flashcard details.");
    const { data, error } = await supabase
      .from("flashcards")
      .insert({
        ...parsed.data,
        user_id: userId,
        document_id: parsed.data.document_id ?? null,
        is_ai_generated: false,
      })
      .select("*")
      .single();
    if (error) throw error;
    return NextResponse.json({ card: data }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
