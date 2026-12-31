"use client";

import React, { useEffect, useState } from "react";
import { BarChart3 } from "lucide-react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
} from "recharts";
import { useApp } from "@/components/layout/AppProviders";
import { Badge, EmptyState } from "@/components/ui";
import { formatNumber, formatPercent } from "@/lib/format";

interface AnalyticsPayload {
  stats: {
    documentsCount: number;
    dueReviewsCount: number;
    avgQuizScore: number | null;
    studyMinutes14d: number;
    totalFlashcardReviews: number;
    totalSessionsCompleted: number;
  };
  byTopic: Array<{ topic: string; answered: number; correct: number; accuracy: number | null; reviews: number }>;
  weakTopics: Array<{ topic: string; accuracy: number | null }>;
  strongTopics: Array<{ topic: string; accuracy: number | null }>;
  dailyActivity: Array<{ date: string; minutes: number; reviews: number; questions: number }>;
  quizHistory: Array<{ id: string; title: string; percentage: number; passed: boolean }>;
}

export default function AnalyticsPage() {
  const { t, locale } = useApp();
  const [data, setData] = useState<AnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch("/api/analytics");
        if (res.ok) setData(await res.json());
      } finally {
        setLoading(false);
      }
    }
    load();
  }, []);

  if (loading) return <div className="py-16 text-center text-sm text-ink-muted">{t.common.loading}</div>;

  const hasActivity =
    data &&
    (data.dailyActivity.length > 0 || data.quizHistory.length > 0 || data.byTopic.length > 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">{t.analytics.title}</h1>
        <p className="mt-1 text-sm text-ink-secondary">{t.analytics.subtitle}</p>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="card-surface p-5">
          <p className="text-xs text-ink-muted">{t.dashboard.stats.avgQuizScore}</p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {data?.stats.avgQuizScore !== null && data?.stats.avgQuizScore !== undefined
              ? formatPercent(data.stats.avgQuizScore, locale)
              : "—"}
          </p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs text-ink-muted">Minutes (14d)</p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {formatNumber(data?.stats.studyMinutes14d ?? 0, locale)}
          </p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs text-ink-muted">Flashcard reviews</p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {formatNumber(data?.stats.totalFlashcardReviews ?? 0, locale)}
          </p>
        </div>
        <div className="card-surface p-5">
          <p className="text-xs text-ink-muted">Sessions completed</p>
          <p className="mt-1 text-2xl font-bold text-ink">
            {formatNumber(data?.stats.totalSessionsCompleted ?? 0, locale)}
          </p>
        </div>
      </div>

      {!hasActivity ? (
        <EmptyState
          icon={<BarChart3 className="h-6 w-6" />}
          title={t.analytics.emptyTitle}
          description={t.analytics.emptyDesc}
        />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="card-surface p-5">
            <h2 className="mb-4 text-sm font-semibold text-ink">{t.analytics.consistency}</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.dailyActivity}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="minutes" fill="#0f6e5d" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="card-surface p-5">
            <h2 className="mb-4 text-sm font-semibold text-ink">{t.analytics.quizHistory}</h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={data.quizHistory}>
                  <CartesianGrid strokeDasharray="3 3" opacity={0.2} />
                  <XAxis dataKey="title" tick={{ fontSize: 10 }} />
                  <YAxis domain={[0, 100]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="percentage" stroke="#b46b1e" strokeWidth={2.5} dot={{ r: 4 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="card-surface p-5">
            <h2 className="mb-3 text-sm font-semibold text-ink">{t.analytics.weakTopics}</h2>
            {data.weakTopics.length === 0 ? (
              <p className="text-xs text-ink-muted">—</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {data.weakTopics.map((wt) => (
                  <Badge key={wt.topic} tone="danger">
                    {wt.topic}: {wt.accuracy}%
                  </Badge>
                ))}
              </div>
            )}
          </section>

          <section className="card-surface p-5">
            <h2 className="mb-3 text-sm font-semibold text-ink">{t.analytics.strongTopics}</h2>
            {data.strongTopics.length === 0 ? (
              <p className="text-xs text-ink-muted">—</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {data.strongTopics.map((st) => (
                  <Badge key={st.topic} tone="success">
                    {st.topic}: {st.accuracy}%
                  </Badge>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
