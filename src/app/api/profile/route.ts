import { NextResponse } from "next/server";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { profileUpdateSchema } from "@/lib/security/validation";

export async function GET(request: Request) {
  try {
    enforceRateLimit(request, "profile:get", undefined, 60);
    const { supabase, userId } = await requireUser();
    const [{ data: profile }, { data: preferences }, { data: notificationPreferences }, { data: roles }] =
      await Promise.all([
        supabase.from("profiles").select("*").eq("id", userId).maybeSingle(),
        supabase.from("user_preferences").select("*").eq("user_id", userId).maybeSingle(),
        supabase.from("notification_preferences").select("*").eq("user_id", userId).maybeSingle(),
        supabase.from("user_roles").select("admin_roles(slug)").eq("user_id", userId),
      ]);

    const roleSlugs = (roles || [])
      .map((r) => {
        const j = r.admin_roles as { slug?: string } | Array<{ slug?: string }> | null;
        return Array.isArray(j) ? j[0]?.slug : j?.slug;
      })
      .filter(Boolean);

    return NextResponse.json({
      profile,
      preferences,
      notificationPreferences,
      roles: roleSlugs,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "profile:patch", userId, 30);

    const parsed = profileUpdateSchema.safeParse(await request.json());
    if (!parsed.success) {
      throw new ValidationError("Invalid profile fields.", { issues: parsed.error.flatten().fieldErrors });
    }

    const { data, error } = await supabase
      .from("profiles")
      .update(parsed.data)
      .eq("id", userId)
      .select("*")
      .single();

    if (error) throw error;
    return NextResponse.json({ profile: data });
  } catch (err) {
    return handleApiError(err);
  }
}
