import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser } from "@/lib/security/auth";
import { handleApiError, ValidationError, NotFoundError } from "@/lib/security/errors";
import { uuidSchema } from "@/lib/security/validation";

const patchSchema = z.object({
  status: z.enum(["planned", "in_progress", "completed", "skipped", "rescheduled"]).optional(),
  scheduled_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  title: z.string().trim().min(1).max(240).optional(),
  duration_minutes: z.number().int().min(5).max(360).optional(),
  notes: z.string().trim().max(500).optional(),
});

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid session ID.");
    const { supabase, userId } = await requireUser();
    const parsed = patchSchema.safeParse(await request.json());
    if (!parsed.success) throw new ValidationError("Invalid session update.");

    const updatePayload: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.status === "completed") {
      updatePayload.completed_at = new Date().toISOString();
    }

    const { data, error } = await supabase
      .from("study_sessions")
      .update(updatePayload)
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new NotFoundError("Study session not found.");

    if (parsed.data.status === "completed") {
      const today = new Date().toISOString().slice(0, 10);
      const { data: existing } = await supabase
        .from("learning_analytics")
        .select("*")
        .eq("user_id", userId)
        .eq("metric_date", today)
        .eq("topic", data.topic || "General")
        .eq("skill", "study_session")
        .maybeSingle();

      if (existing) {
        await supabase
          .from("learning_analytics")
          .update({
            sessions_completed: existing.sessions_completed + 1,
            study_minutes: existing.study_minutes + Number(data.duration_minutes || 0),
          })
          .eq("id", existing.id);
      } else {
        await supabase.from("learning_analytics").insert({
          user_id: userId,
          metric_date: today,
          topic: data.topic || "General",
          skill: "study_session",
          sessions_completed: 1,
          study_minutes: Number(data.duration_minutes || 0),
        });
      }
    }

    return NextResponse.json({ session: data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid session ID.");
    const { supabase, userId } = await requireUser();
    await supabase.from("study_sessions").delete().eq("id", id).eq("user_id", userId);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
