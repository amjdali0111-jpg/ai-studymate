"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck } from "lucide-react";
import { useApp } from "@/components/layout/AppProviders";
import { Badge, Button, EmptyState } from "@/components/ui";
import { formatDate } from "@/lib/format";

interface NotificationItem {
  id: string;
  category: string;
  title: string;
  body: string;
  link_url: string | null;
  is_read: boolean;
  created_at: string;
}

const CATEGORIES = [
  "due_reviews",
  "daily_goals",
  "file_processing",
  "plan_reminders",
  "weekly_summaries",
] as const;

export default function NotificationsPage() {
  const { t, locale } = useApp();
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [prefs, setPrefs] = useState<Record<string, boolean>>({
    due_reviews: true,
    daily_goals: true,
    file_processing: true,
    plan_reminders: true,
    weekly_summaries: true,
  });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/notifications");
      if (res.ok) {
        const j = await res.json();
        setItems(j.notifications || []);
        if (j.preferences) setPrefs(j.preferences);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [load]);

  async function togglePref(key: string) {
    const next = !prefs[key];
    setPrefs((prev) => ({ ...prev, [key]: next }));
    await fetch("/api/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ [key]: next }),
    });
  }

  async function markAllRead() {
    await fetch("/api/notifications", { method: "PATCH" });
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{t.notifications.title}</h1>
          <p className="mt-1 text-sm text-ink-secondary">{t.notifications.subtitle}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={markAllRead}>
          <CheckCheck className="h-4 w-4" />
          <span>{t.notifications.markAllRead}</span>
        </Button>
      </div>

      {/* 5 Independent Categories */}
      <section className="card-surface p-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CATEGORIES.map((cat) => (
            <label key={cat} className="flex items-center justify-between gap-3 rounded-lg border border-line px-3.5 py-3 text-xs font-medium text-ink cursor-pointer">
              <span>{t.notifications.categories[cat]}</span>
              <input
                type="checkbox"
                checked={Boolean(prefs[cat])}
                onChange={() => togglePref(cat)}
                className="h-4 w-4 accent-brand"
              />
            </label>
          ))}
        </div>
      </section>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-muted">{t.common.loading}</div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<Bell className="h-6 w-6" />}
          title={t.notifications.empty}
          description={t.notifications.subtitle}
        />
      ) : (
        <div className="space-y-2.5">
          {items.map((n) => (
            <article
              key={n.id}
              className={`card-surface flex items-start justify-between gap-4 p-4 ${
                !n.is_read ? "border-brand/40 bg-brand-soft/20" : ""
              }`}
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge tone={!n.is_read ? "brand" : "neutral"}>{n.category}</Badge>
                  <span className="text-[11px] text-ink-muted">{formatDate(n.created_at, locale)}</span>
                </div>
                <h3 className="text-sm font-semibold text-ink">{n.title}</h3>
                <p className="text-xs text-ink-secondary">{n.body}</p>
              </div>
              {n.link_url && (
                <Link href={n.link_url} className="text-xs font-medium text-brand hover:underline shrink-0">
                  {t.common.open}
                </Link>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
