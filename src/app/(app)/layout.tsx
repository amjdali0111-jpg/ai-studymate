import React from "react";
import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/AppShell";
import { getPublicSupabaseEnv } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function AuthenticatedAppLayout({ children }: { children: React.ReactNode }) {
  const isConfigured = getPublicSupabaseEnv().isConfigured;

  if (!isConfigured) {
    return (
      <AppShell isConfigured={false} isStaff={false} unreadNotifications={0}>
        {children}
      </AppShell>
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const [{ data: profile }, { data: roles }, { count: unreadCount }] = await Promise.all([
    supabase.from("profiles").select("full_name, email").eq("id", user.id).maybeSingle(),
    supabase.from("user_roles").select("admin_roles(slug)").eq("user_id", user.id),
    supabase
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .eq("is_read", false),
  ]);

  const roleSlugs = (roles || [])
    .map((r) => {
      const joined = r.admin_roles as { slug?: string } | Array<{ slug?: string }> | null;
      return Array.isArray(joined) ? joined[0]?.slug : joined?.slug;
    })
    .filter((s): s is "super_admin" | "admin" | "support" =>
      s === "super_admin" || s === "admin" || s === "support"
    );

  const { rolesHavePermission } = await import("@/lib/security/auth");
  const isStaff = rolesHavePermission(roleSlugs, "monitoring.read");

  return (
    <AppShell
      isConfigured={true}
      userEmail={profile?.email || user.email || undefined}
      userName={profile?.full_name || undefined}
      isStaff={isStaff}
      unreadNotifications={unreadCount ?? 0}
    >
      {children}
    </AppShell>
  );
}
