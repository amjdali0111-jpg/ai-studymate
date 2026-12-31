import { NextResponse } from "next/server";
import { requireUser } from "@/lib/security/auth";
import { handleApiError, ValidationError, NotFoundError } from "@/lib/security/errors";
import { uuidSchema } from "@/lib/security/validation";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid quiz ID.");
    const { supabase, userId } = await requireUser();

    const [{ data: quiz }, { data: questions }, { data: attempts }] = await Promise.all([
      supabase.from("quizzes").select("*").eq("id", id).eq("user_id", userId).maybeSingle(),
      supabase
        .from("quiz_questions")
        .select("*")
        .eq("quiz_id", id)
        .eq("user_id", userId)
        .order("question_index", { ascending: true }),
      supabase
        .from("quiz_attempts")
        .select("*, quiz_answers(*)")
        .eq("quiz_id", id)
        .eq("user_id", userId)
        .order("started_at", { ascending: false }),
    ]);

    if (!quiz) throw new NotFoundError("Quiz not found.");
    return NextResponse.json({ quiz, questions: questions || [], attempts: attempts || [] });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid quiz ID.");
    const { supabase, userId } = await requireUser();
    const { error } = await supabase.from("quizzes").delete().eq("id", id).eq("user_id", userId);
    if (error) throw error;
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
