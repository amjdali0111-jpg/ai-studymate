"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  FileText,
  Layers,
  ClipboardCheck,
  CalendarClock,
  Upload,
  Search,
  BarChart3,
  ArrowRight,
  Clock,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { useApp } from "@/components/layout/AppProviders";
import { Badge, Button, EmptyState } from "@/components/ui";
import { formatDate, formatNumber, formatPercent } from "@/lib/format";

interface DashboardData {
  profile: { full_name: string; learning_goals: string[] } | null;
  stats: {
    documentsCount: number;
    dueReviewsCount: number;
    avgQuizScore: number | null;
    studyMinutes7d: number;
  };
  recentDocuments: Array<{
    id: string;
    title: string;
    file_extension: string;
    status: string;
    created_at: string;
  }>;
  todaySessions: Array<{
    id: string;
    title: string;
    duration_minutes: number;
    status: string;
    session_type: string;
  }>;
  recentNotifications: Array<{
    id: string;
    title: string;
    body: string;
    created_at: string;
  }>;
}

export default function DashboardPage() {
  const { t, locale, dir } = useApp();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const res = await fetch("/api/analytics?view=dashboard");
        if (!res.ok) {
          const json = await res.json().catch(() => ({}));
          throw new Error(json?.error?.message || "Unable to load dashboard.");
        }
        const json = await res.json();
        if (active) setData(json);
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : t.common.error);
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [t.common.error]);

  const statusTone = (status: string): "success" | "warning" | "danger" | "neutral" => {
    if (status === "ready" || status === "completed") return "success";
    if (status === "processing" || status === "queued") return "warning";
    if (status === "failed") return "danger";
    return "neutral";
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">
            {t.dashboard.welcomeBack}
            {data?.profile?.full_name ? `, ${data.profile.full_name}` : ""}
          </h1>
          <p className="mt-1 text-sm text-ink-secondary">{t.dashboard.subtitle}</p>
        </div>
        <Link href="/library?upload=1">
          <Button>
            <Upload className="h-4 w-4" />
            <span>{t.dashboard.uploadMaterial}</span>
          </Button>
        </Link>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning-soft px-4 py-3 text-xs text-ink">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <span>{error}</span>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="card-surface p-5">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium">{t.dashboard.stats.documents}</span>
            <FileText className="h-4 w-4 text-brand" />
          </div>
          <p className="mt-2 text-2xl font-bold text-ink">
            {loading ? "—" : formatNumber(data?.stats.documentsCount ?? 0, locale)}
          </p>
        </div>
        <div className="card-surface p-5">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium">{t.dashboard.stats.dueReviews}</span>
            <Layers className="h-4 w-4 text-amber" />
          </div>
          <p className="mt-2 text-2xl font-bold text-ink">
            {loading ? "—" : formatNumber(data?.stats.dueReviewsCount ?? 0, locale)}
          </p>
        </div>
        <div className="card-surface p-5">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium">{t.dashboard.stats.avgQuizScore}</span>
            <ClipboardCheck className="h-4 w-4 text-success" />
          </div>
          <p className="mt-2 text-2xl font-bold text-ink">
            {loading
              ? "—"
              : data?.stats.avgQuizScore !== null && data?.stats.avgQuizScore !== undefined
              ? formatPercent(data.stats.avgQuizScore, locale)
              : "—"}
          </p>
        </div>
        <div className="card-surface p-5">
          <div className="flex items-center justify-between text-ink-muted">
            <span className="text-xs font-medium">{t.dashboard.stats.studyMinutes}</span>
            <Clock className="h-4 w-4 text-brand" />
          </div>
          <p className="mt-2 text-2xl font-bold text-ink">
            {loading ? "—" : formatNumber(data?.stats.studyMinutes7d ?? 0, locale)}
          </p>
        </div>
      </div>

      {/* Main grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent files */}
        <section className="card-surface p-5 lg:col-span-2">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">{t.dashboard.recentFiles}</h2>
            <Link href="/library" className="text-xs font-medium text-brand hover:underline">
              {t.common.all}
            </Link>
          </div>
          {!data || data.recentDocuments.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-5 w-5" />}
              title={t.library.emptyTitle}
              description={t.dashboard.emptyFiles}
              action={
                <Link href="/library?upload=1">
                  <Button size="sm">{t.dashboard.uploadMaterial}</Button>
                </Link>
              }
            />
          ) : (
            <div className="divide-y divide-line">
              {data.recentDocuments.map((doc) => (
                <Link
                  key={doc.id}
                  href={`/workspace/${doc.id}`}
                  className="flex items-center justify-between gap-3 py-3 transition-colors hover:bg-subtle/40 px-2 rounded-lg"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink">{doc.title}</p>
                    <p className="text-xs text-ink-muted">
                      {doc.file_extension.toUpperCase()} · {formatDate(doc.created_at, locale)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge tone={statusTone(doc.status)}>{doc.status}</Badge>
                    <ArrowRight className={`h-4 w-4 text-ink-muted ${dir === "rtl" ? "rotate-180" : ""}`} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Quick tools + goals */}
        <div className="space-y-6">
          <section className="card-surface p-5">
            <h2 className="mb-3 text-base font-semibold text-ink">{t.dashboard.quickTools}</h2>
            <div className="grid grid-cols-2 gap-2.5">
              {[
                { href: "/quizzes", label: t.nav.quizzes, icon: ClipboardCheck },
                { href: "/flashcards", label: t.nav.flashcards, icon: Layers },
                { href: "/planner", label: t.nav.planner, icon: CalendarClock },
                { href: "/search", label: t.nav.search, icon: Search },
                { href: "/analytics", label: t.nav.analytics, icon: BarChart3 },
                { href: "/library", label: t.nav.library, icon: FileText },
              ].map((tool) => {
                const Icon = tool.icon;
                return (
                  <Link
                    key={tool.href}
                    href={tool.href}
                    className="flex items-center gap-2 rounded-lg border border-line bg-surface px-3 py-2.5 text-xs font-medium text-ink transition-colors hover:border-brand hover:bg-brand-soft/40"
                  >
                    <Icon className="h-4 w-4 text-brand shrink-0" />
                    <span className="truncate">{tool.label}</span>
                  </Link>
                );
              })}
            </div>
          </section>

          <section className="card-surface p-5">
            <h2 className="mb-3 text-base font-semibold text-ink">{t.dashboard.studyGoals}</h2>
            {data?.todaySessions && data.todaySessions.length > 0 ? (
              <ul className="space-y-2 text-xs">
                {data.todaySessions.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg bg-subtle/60 px-3 py-2">
                    <span className="flex items-center gap-2 min-w-0">
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${
                          s.status === "completed" ? "text-success" : "text-ink-muted"
                        }`}
                      />
                      <span className="truncate text-ink">{s.title}</span>
                    </span>
                    <span className="text-ink-muted shrink-0">{s.duration_minutes}m</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-ink-secondary">{t.dashboard.emptyReviews}</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
