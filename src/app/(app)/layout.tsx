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

  const isStaff = (roles || []).length > 0;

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
