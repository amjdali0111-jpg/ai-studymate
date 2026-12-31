"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  FolderOpen,
  ClipboardCheck,
  Layers,
  CalendarClock,
  BarChart3,
  Search,
  Bell,
  LifeBuoy,
  Settings,
  Shield,
  BookOpen,
  Menu,
  X,
  LogOut,
} from "lucide-react";
import { useApp } from "./AppProviders";
import { LanguageSwitcher, ThemeSwitcher } from "./QuickToggles";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { SetupNoticeBanner } from "@/components/ui";

export function AppShell({
  children,
  userEmail,
  userName,
  isStaff,
  unreadNotifications = 0,
  isConfigured = true,
}: {
  children: React.ReactNode;
  userEmail?: string;
  userName?: string;
  isStaff?: boolean;
  unreadNotifications?: number;
  isConfigured?: boolean;
}) {
  const { t, shortcutsEnabled } = useApp();
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  // Keyboard shortcuts (Alt + key) for fast navigation across devices/layouts
  useEffect(() => {
    if (!shortcutsEnabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey) return;
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;

      const map: Record<string, string> = {
        d: "/dashboard",
        l: "/library",
        q: "/quizzes",
        f: "/flashcards",
        p: "/planner",
        a: "/analytics",
        s: "/search",
        n: "/notifications",
      };
      const dest = map[e.key.toLowerCase()];
      if (dest) {
        e.preventDefault();
        router.push(dest);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [shortcutsEnabled, router]);

  const navItems = [
    { href: "/dashboard", label: t.nav.dashboard, icon: LayoutDashboard },
    { href: "/library", label: t.nav.library, icon: FolderOpen },
    { href: "/quizzes", label: t.nav.quizzes, icon: ClipboardCheck },
    { href: "/flashcards", label: t.nav.flashcards, icon: Layers },
    { href: "/planner", label: t.nav.planner, icon: CalendarClock },
    { href: "/analytics", label: t.nav.analytics, icon: BarChart3 },
    { href: "/search", label: t.nav.search, icon: Search },
    { href: "/notifications", label: t.nav.notifications, icon: Bell, badge: unreadNotifications },
    { href: "/support", label: t.nav.support, icon: LifeBuoy },
    { href: "/settings", label: t.nav.settings, icon: Settings },
    ...(isStaff ? [{ href: "/admin", label: t.nav.admin, icon: Shield }] : []),
  ];

  async function handleSignOut() {
    try {
      const supabase = createSupabaseBrowserClient();
      await supabase.auth.signOut();
    } catch {
      // Ignore if not configured
    }
    router.push("/login");
    router.refresh();
  }

  const sidebarContent = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-line px-4">
        <Link href="/dashboard" className="flex items-center gap-2.5 font-semibold" onClick={() => setMobileOpen(false)}>
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-white">
            <BookOpen className="h-4 w-4" />
          </span>
          <span className="text-sm tracking-tight text-ink">{t.brand.name}</span>
        </Link>
        <button
          type="button"
          className="rounded-lg p-1.5 text-ink-secondary hover:bg-subtle lg:hidden cursor-pointer"
          onClick={() => setMobileOpen(false)}
          aria-label={t.common.close}
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Workspace navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileOpen(false)}
              className={`flex items-center justify-between rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                active
                  ? "bg-brand-soft text-brand"
                  : "text-ink-secondary hover:bg-subtle hover:text-ink"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </span>
              {typeof item.badge === "number" && item.badge > 0 && (
                <span className="rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-semibold text-white">
                  {item.badge > 99 ? "99+" : item.badge}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      <div className="border-t border-line p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-1">
          <LanguageSwitcher compact />
          <ThemeSwitcher />
        </div>
        {(userName || userEmail) && (
          <div className="rounded-lg bg-subtle/70 px-3 py-2">
            <p className="truncate text-xs font-semibold text-ink">{userName || userEmail}</p>
            {userEmail && <p className="truncate text-[11px] text-ink-muted">{userEmail}</p>}
          </div>
        )}
        <button
          type="button"
          onClick={handleSignOut}
          className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-ink-secondary transition-colors hover:bg-danger-soft hover:text-danger cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          <span>{t.nav.signOut}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 border-e border-line bg-surface lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="fixed inset-0 bg-black/45" onClick={() => setMobileOpen(false)} />
          <aside className="relative z-10 h-full w-64 bg-surface shadow-xl">{sidebarContent}</aside>
        </div>
      )}

      {/* Main content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-surface/95 px-4 backdrop-blur-sm lg:hidden">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label={t.nav.menu}
            className="rounded-lg p-1.5 text-ink hover:bg-subtle cursor-pointer"
          >
            <Menu className="h-5 w-5" />
          </button>
          <span className="text-sm font-semibold">{t.brand.name}</span>
          <div className="flex items-center gap-1.5">
            <LanguageSwitcher compact />
            <ThemeSwitcher />
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
          {!isConfigured && (
            <div className="mb-5">
              <SetupNoticeBanner title={t.common.setupNoticeTitle} body={t.common.setupNoticeBody} />
            </div>
          )}
          {children}
        </main>
      </div>
    </div>
  );
}
