import { NextResponse } from "next/server";
import { requireUser } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { uuidSchema, flashcardCreateSchema } from "@/lib/security/validation";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid ID.");
    const { supabase, userId } = await requireUser();
    const parsed = flashcardCreateSchema.partial().safeParse(await request.json());
    if (!parsed.success) throw new ValidationError("Invalid update payload.");

    const { data, error } = await supabase
      .from("flashcards")
      .update(parsed.data)
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .single();
    if (error) throw error;
    return NextResponse.json({ card: data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid ID.");
    const { supabase, userId } = await requireUser();
    const kind = new URL(request.url).searchParams.get("kind");

    if (kind === "deck") {
      const { error } = await supabase.from("flashcard_decks").delete().eq("id", id).eq("user_id", userId);
      if (error) throw error;
    } else {
      const { error } = await supabase.from("flashcards").delete().eq("id", id).eq("user_id", userId);
      if (error) throw error;
    }
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
