import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, enforceRateLimitAsync } from "@/lib/security/auth";
import { handleApiError, ValidationError, NotFoundError } from "@/lib/security/errors";
import { uuidSchema } from "@/lib/security/validation";
import { rescheduleDelayedSessions, type SchedulableSession } from "@/lib/planner/scheduler";

const bodySchema = z.object({ plan_id: uuidSchema });

export async function POST(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    await enforceRateLimitAsync(request, "planner:reschedule", userId, 20, 60_000);
    const parsed = bodySchema.safeParse(await request.json());
    if (!parsed.success) throw new ValidationError("Valid plan_id is required.");

    const [{ data: plan }, { data: sessions }] = await Promise.all([
      supabase.from("study_plans").select("*").eq("id", parsed.data.plan_id).eq("user_id", userId).maybeSingle(),
      supabase.from("study_sessions").select("*").eq("plan_id", parsed.data.plan_id).eq("user_id", userId),
    ]);

    if (!plan) throw new NotFoundError("Study plan not found.");

    const todayIso = new Date().toISOString().slice(0, 10);
    const updates = rescheduleDelayedSessions(
      (sessions || []) as SchedulableSession[],
      Number(plan.daily_goal_minutes || 45),
      todayIso
    );

    for (const u of updates) {
      await supabase
        .from("study_sessions")
        .update({ scheduled_date: u.scheduled_date, status: u.status })
        .eq("id", u.id)
        .eq("user_id", userId);
    }

    return NextResponse.json({ rescheduledCount: updates.length, updates });
  } catch (err) {
    return handleApiError(err);
  }
}
