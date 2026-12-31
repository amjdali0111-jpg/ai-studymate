import { NextResponse } from "next/server";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { preferencesUpdateSchema, notificationPreferencesSchema } from "@/lib/security/validation";

export async function PATCH(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "prefs:patch", userId, 40);

    const body = (await request.json()) as Record<string, unknown>;
    const hasNotificationKeys =
      "due_reviews" in body ||
      "daily_goals" in body ||
      "file_processing" in body ||
      "plan_reminders" in body ||
      "weekly_summaries" in body;

    if (hasNotificationKeys) {
      const parsedNotif = notificationPreferencesSchema.safeParse(body);
      if (!parsedNotif.success) {
        throw new ValidationError("Invalid notification preferences.");
      }
      const { data, error } = await supabase
        .from("notification_preferences")
        .upsert({ user_id: userId, ...parsedNotif.data }, { onConflict: "user_id" })
        .select("*")
        .single();
      if (error) throw error;
      return NextResponse.json({ notificationPreferences: data });
    }

    const parsed = preferencesUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError("Invalid preference fields.", { issues: parsed.error.flatten().fieldErrors });
    }

    const { data, error } = await supabase
      .from("user_preferences")
      .upsert({ user_id: userId, ...parsed.data }, { onConflict: "user_id" })
      .select("*")
      .single();

    if (error) throw error;
    return NextResponse.json({ preferences: data });
  } catch (err) {
    return handleApiError(err);
  }
}
