import { NextResponse } from "next/server";
import { requireUser } from "@/lib/security/auth";
import { handleApiError, ValidationError, NotFoundError } from "@/lib/security/errors";
import { uuidSchema } from "@/lib/security/validation";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid conversation ID.");
    const { supabase, userId } = await requireUser();

    const [{ data: conversation }, { data: messages }] = await Promise.all([
      supabase.from("conversations").select("*").eq("id", id).eq("user_id", userId).maybeSingle(),
      supabase
        .from("messages")
        .select("*")
        .eq("conversation_id", id)
        .eq("user_id", userId)
        .order("created_at", { ascending: true }),
    ]);

    if (!conversation) throw new NotFoundError("Conversation not found.");
    return NextResponse.json({ conversation, messages: messages || [] });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid conversation ID.");
    const { supabase, userId } = await requireUser();

    const { error } = await supabase
      .from("conversations")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);
    if (error) throw error;
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
