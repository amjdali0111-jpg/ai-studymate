import { NextResponse } from "next/server";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { studyPlanCreateSchema } from "@/lib/security/validation";

export async function GET() {
  try {
    const { supabase, userId } = await requireUser();
    const [{ data: plans }, { data: sessions }] = await Promise.all([
      supabase.from("study_plans").select("*").eq("user_id", userId).order("created_at", { ascending: false }),
      supabase
        .from("study_sessions")
        .select("*, documents(title)")
        .eq("user_id", userId)
        .order("scheduled_date", { ascending: true })
        .order("sort_order", { ascending: true }),
    ]);

    return NextResponse.json({ plans: plans || [], sessions: sessions || [] });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "planner:post", userId, 20, 60_000);
    const parsed = studyPlanCreateSchema.safeParse(await request.json());
    if (!parsed.success) {
      throw new ValidationError("Invalid study plan data.", { issues: parsed.error.flatten().fieldErrors });
    }

    const { sessions, ...planData } = parsed.data;
    const { data: plan, error: pErr } = await supabase
      .from("study_plans")
      .insert({
        ...planData,
        user_id: userId,
        is_ai_generated: false,
        assumptions: ["Manually scheduled by learner."],
      })
      .select("*")
      .single();

    if (pErr || !plan) throw pErr || new Error("Failed to create study plan.");

    let createdSessions: unknown[] = [];
    if (sessions.length > 0) {
      const { data: sRows, error: sErr } = await supabase
        .from("study_sessions")
        .insert(
          sessions.map((s, idx) => ({
            ...s,
            plan_id: plan.id,
            user_id: userId,
            sort_order: idx,
          }))
        )
        .select("*");
      if (sErr) throw sErr;
      createdSessions = sRows || [];
    }

    return NextResponse.json({ plan, sessions: createdSessions }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
