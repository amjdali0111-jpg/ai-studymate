"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CalendarClock, Sparkles, Plus, CheckCircle2, RefreshCw, AlertCircle } from "lucide-react";
import { useApp } from "@/components/layout/AppProviders";
import { Badge, Button, EmptyState, Input } from "@/components/ui";
import { formatDate } from "@/lib/format";

interface StudyPlan {
  id: string;
  title: string;
  is_ai_generated: boolean;
  assumptions: string[];
  daily_goal_minutes: number;
  weekly_goal_minutes: number;
  start_date: string;
  end_date: string | null;
}

interface StudySession {
  id: string;
  plan_id: string;
  title: string;
  topic: string;
  session_type: string;
  scheduled_date: string;
  duration_minutes: number;
  status: string;
}

export default function PlannerPage() {
  const { t, locale } = useApp();
  const [plans, setPlans] = useState<StudyPlan[]>([]);
  const [sessions, setSessions] = useState<StudySession[]>([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [subjects, setSubjects] = useState("");
  const [dailyGoal, setDailyGoal] = useState(45);
  const [days, setDays] = useState(7);
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/planner");
      if (res.ok) {
        const j = await res.json();
        setPlans(j.plans || []);
        setSessions(j.sessions || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setLoading(false);
    }
  }, [t.common.error]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [load]);

  async function handleGenerateAiPlan(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setGenerating(true);
    try {
      const res = await fetch("/api/planner/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim() || "Weekly Study Plan",
          subjects: subjects.split(",").map((s) => s.trim()).filter(Boolean),
          daily_goal_minutes: dailyGoal,
          days,
          start_date: startDate,
          include_reviews: true,
          language: locale,
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error?.message || "Plan generation failed.");
      setTitle("");
      setSubjects("");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setGenerating(false);
    }
  }

  async function handleCreateManual() {
    if (!title.trim()) {
      setError("Enter a plan title first.");
      return;
    }
    const list = subjects.split(",").map((s) => s.trim()).filter(Boolean);
    const res = await fetch("/api/planner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: title.trim(),
        daily_goal_minutes: dailyGoal,
        weekly_goal_minutes: dailyGoal * 7,
        start_date: startDate,
        sessions: list.map((subj, idx) => ({
          title: `Study ${subj}`,
          topic: subj,
          session_type: "reading",
          scheduled_date: new Date(Date.now() + idx * 86400_000).toISOString().slice(0, 10),
          duration_minutes: Math.min(45, dailyGoal),
        })),
      }),
    });
    if (res.ok) {
      setTitle("");
      setSubjects("");
      await load();
    }
  }

  async function toggleComplete(s: StudySession) {
    const nextStatus = s.status === "completed" ? "planned" : "completed";
    await fetch(`/api/planner/sessions/${s.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    await load();
  }

  async function handleReschedule(planId: string) {
    const res = await fetch("/api/planner/reschedule", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ plan_id: planId }),
    });
    if (res.ok) await load();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">{t.planner.title}</h1>
        <p className="mt-1 text-sm text-ink-secondary">{t.planner.subtitle}</p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleGenerateAiPlan} className="card-surface space-y-4 p-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Input
            id="plan-title"
            label="Plan title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Finals Prep"
            required
          />
          <Input
            id="plan-subjects"
            label="Topics (comma-separated)"
            value={subjects}
            onChange={(e) => setSubjects(e.target.value)}
            placeholder="Algebra, Physics, History"
            required
          />
          <Input
            id="plan-daily"
            type="number"
            min={15}
            max={480}
            label={t.planner.dailyGoal}
            value={dailyGoal}
            onChange={(e) => setDailyGoal(Number(e.target.value))}
          />
          <div className="grid grid-cols-2 gap-2">
            <Input
              id="plan-days"
              type="number"
              min={3}
              max={30}
              label="Days"
              value={days}
              onChange={(e) => setDays(Number(e.target.value))}
            />
            <Input
              id="plan-start"
              type="date"
              label="Start"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={handleCreateManual}>
            <Plus className="h-4 w-4" />
            <span>{t.planner.newPlan}</span>
          </Button>
          <Button type="submit" loading={generating}>
            <Sparkles className="h-4 w-4" />
            <span>{t.planner.generatePlan}</span>
          </Button>
        </div>
      </form>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-muted">{t.common.loading}</div>
      ) : plans.length === 0 ? (
        <EmptyState
          icon={<CalendarClock className="h-6 w-6" />}
          title={t.planner.title}
          description={t.planner.subtitle}
        />
      ) : (
        <div className="space-y-6">
          {plans.map((plan) => {
            const planSessions = sessions.filter((s) => s.plan_id === plan.id);
            return (
              <section key={plan.id} className="card-surface space-y-4 p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold text-ink">{plan.title}</h2>
                      <Badge tone={plan.is_ai_generated ? "brand" : "neutral"}>
                        {plan.is_ai_generated ? "AI-assisted" : "Manual"}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-ink-muted">
                      {plan.daily_goal_minutes}m / day · {formatDate(plan.start_date, locale)}
                    </p>
                  </div>
                  <Button size="sm" variant="secondary" onClick={() => handleReschedule(plan.id)}>
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{t.planner.reschedule}</span>
                  </Button>
                </div>

                {plan.assumptions && plan.assumptions.length > 0 && (
                  <div className="rounded-xl bg-subtle/60 p-3 text-xs text-ink-secondary">
                    <p className="font-semibold text-ink">{t.planner.assumptionsTitle}:</p>
                    <ul className="mt-1 list-disc ps-5 space-y-0.5">
                      {plan.assumptions.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="divide-y divide-line">
                  {planSessions.map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                      <button
                        type="button"
                        onClick={() => toggleComplete(s)}
                        className="flex items-center gap-3 text-start cursor-pointer min-w-0"
                      >
                        <CheckCircle2
                          className={`h-5 w-5 shrink-0 ${
                            s.status === "completed" ? "text-success" : "text-ink-muted"
                          }`}
                        />
                        <div className="min-w-0">
                          <p className={`truncate font-medium ${s.status === "completed" ? "line-through text-ink-muted" : "text-ink"}`}>
                            {s.title}
                          </p>
                          <p className="text-xs text-ink-muted">
                            {s.topic} · {s.session_type} · {s.duration_minutes}m
                          </p>
                        </div>
                      </button>
                      <div className="flex items-center gap-2 shrink-0 text-xs">
                        <span className="text-ink-muted">{formatDate(s.scheduled_date, locale)}</span>
                        <Badge tone={s.status === "completed" ? "success" : s.status === "rescheduled" ? "amber" : "neutral"}>
                          {s.status}
                        </Badge>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
