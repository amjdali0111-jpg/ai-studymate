import { NextResponse } from "next/server";
import { requireUser } from "@/lib/security/auth";
import { handleApiError } from "@/lib/security/errors";

export async function GET() {
  try {
    const { supabase, userId } = await requireUser();
    const [{ data: notifications }, { data: preferences }] = await Promise.all([
      supabase
        .from("notifications")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(50),
      supabase.from("notification_preferences").select("*").eq("user_id", userId).maybeSingle(),
    ]);
    return NextResponse.json({
      notifications: notifications || [],
      preferences: preferences || {
        due_reviews: true,
        daily_goals: true,
        file_processing: true,
        plan_reminders: true,
        weekly_summaries: true,
      },
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH() {
  try {
    const { supabase, userId } = await requireUser();
    const { error } = await supabase
      .from("notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("user_id", userId)
      .eq("is_read", false);
    if (error) throw error;
    return NextResponse.json({ markedAllRead: true });
  } catch (err) {
    return handleApiError(err);
  }
}
