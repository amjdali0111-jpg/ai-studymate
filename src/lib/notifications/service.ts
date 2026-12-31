import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { isSupabaseAdminConfigured } from "@/lib/env";

export type NotificationCategory =
  | "due_reviews"
  | "daily_goals"
  | "file_processing"
  | "plan_reminders"
  | "weekly_summaries";

/**
 * Dispatches an in-app notification ONLY if the user has NOT disabled that
 * notification category in notification_preferences.
 */
export async function sendNotificationIfEnabled(input: {
  userId: string;
  category: NotificationCategory;
  title: string;
  body: string;
  linkUrl?: string;
  metadata?: Record<string, unknown>;
}): Promise<boolean> {
  if (!isSupabaseAdminConfigured()) return false;
  const admin = createSupabaseAdminClient();

  const { data: prefs } = await admin
    .from("notification_preferences")
    .select(input.category)
    .eq("user_id", input.userId)
    .maybeSingle();

  const enabled = prefs ? Boolean((prefs as Record<string, unknown>)[input.category]) : true;
  if (!enabled) {
    return false;
  }

  const { error } = await admin.from("notifications").insert({
    user_id: input.userId,
    category: input.category,
    title: input.title,
    body: input.body,
    link_url: input.linkUrl ?? null,
    metadata: input.metadata ?? {},
  });

  return !error;
}
