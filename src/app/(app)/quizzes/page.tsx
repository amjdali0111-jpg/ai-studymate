"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ClipboardCheck, Plus, Trash2, AlertCircle, Play } from "lucide-react";
import { useApp } from "@/components/layout/AppProviders";
import { Badge, Button, EmptyState, Input } from "@/components/ui";
import { formatDate, formatPercent } from "@/lib/format";

const ALL_TYPES = ["mcq", "true_false", "fill_blank", "short_answer", "essay", "matching"] as const;

interface QuizSummary {
  id: string;
  title: string;
  difficulty: string;
  grading_mode: string;
  total_questions: number;
  passing_score: number;
  created_at: string;
  documents?: { title?: string } | null;
  quiz_attempts?: Array<{ id: string; percentage: number; passed: boolean }>;
}

export default function QuizzesPage() {
  const { t, locale } = useApp();
  const router = useRouter();
  const searchParams = useSearchParams();

  const [quizzes, setQuizzes] = useState<QuizSummary[]>([]);
  const [docs, setDocs] = useState<Array<{ id: string; title: string; status: string }>>([]);
  const [showBuilder, setShowBuilder] = useState(Boolean(searchParams.get("document_id")));
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [documentId, setDocumentId] = useState(searchParams.get("document_id") || "");
  const [title, setTitle] = useState("");
  const [count, setCount] = useState(6);
  const [difficulty, setDifficulty] = useState<"easy" | "intermediate" | "hard" | "mixed">("intermediate");
  const [gradingMode, setGradingMode] = useState<"immediate" | "final">("final");
  const [passingScore, setPassingScore] = useState(70);
  const [timeLimit, setTimeLimit] = useState("");
  const [selectedTypes, setSelectedTypes] = useState<string[]>(["mcq", "true_false", "fill_blank", "short_answer"]);
  const [randomizeQ, setRandomizeQ] = useState(false);
  const [randomizeOpt, setRandomizeOpt] = useState(false);
  const [language, setLanguage] = useState<"en" | "ar">(locale);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [qRes, dRes] = await Promise.all([fetch("/api/quizzes"), fetch("/api/documents")]);
      if (qRes.ok) {
        const j = await qRes.json();
        setQuizzes(j.quizzes || []);
      }
      if (dRes.ok) {
        const d = await dRes.json();
        const ready = (d.documents || []).filter((doc: { status: string }) => doc.status === "ready");
        setDocs(ready);
        if (!documentId && ready.length > 0) setDocumentId(ready[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setLoading(false);
    }
  }, [documentId, t.common.error]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [load]);

  function toggleType(type: string) {
    setSelectedTypes((prev) =>
      prev.includes(type) ? (prev.length > 1 ? prev.filter((x) => x !== type) : prev) : [...prev, type]
    );
  }

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!documentId) {
      setError(locale === "ar" ? "اختر مستندًا جاهزًا أولًا." : "Select a processed source document first.");
      return;
    }
    setError(null);
    setCreating(true);
    try {
      const res = await fetch("/api/quizzes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          document_id: documentId,
          title: title.trim() || (locale === "ar" ? "اختبار مخصص" : "Custom Study Exam"),
          question_count: count,
          question_types: selectedTypes,
          difficulty,
          grading_mode: gradingMode,
          passing_score: passingScore,
          time_limit_minutes: timeLimit ? Number(timeLimit) : null,
          randomize_questions: randomizeQ,
          randomize_options: randomizeOpt,
          language,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || "Failed to generate quiz.");
      router.push(`/quizzes/${json.quiz.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(id: string) {
    await fetch(`/api/quizzes/${id}`, { method: "DELETE" });
    setQuizzes((prev) => prev.filter((q) => q.id !== id));
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{t.quizzes.title}</h1>
          <p className="mt-1 text-sm text-ink-secondary">{t.quizzes.subtitle}</p>
        </div>
        <Button onClick={() => setShowBuilder((v) => !v)}>
          <Plus className="h-4 w-4" />
          <span>{t.quizzes.createQuiz}</span>
        </Button>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {showBuilder && (
        <form onSubmit={handleGenerate} className="card-surface space-y-5 p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-ink">Source document</label>
              <select
                value={documentId}
                onChange={(e) => setDocumentId(e.target.value)}
                required
                className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              >
                <option value="">Select ready document...</option>
                {docs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title}
                  </option>
                ))}
              </select>
            </div>
            <Input
              id="quiz-title"
              label="Exam title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={locale === "ar" ? "مراجعة الفصل الثاني" : "Chapter 2 Practice Exam"}
              required
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-ink">Question types (all 6 supported)</label>
            <div className="flex flex-wrap gap-2">
              {ALL_TYPES.map((type) => {
                const active = selectedTypes.includes(type);
                return (
                  <button
                    key={type}
                    type="button"
                    onClick={() => toggleType(type)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
                      active
                        ? "border-brand bg-brand-soft text-brand"
                        : "border-line bg-surface text-ink-secondary"
                    }`}
                  >
                    {t.quizzes.questionTypes[type]}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            <Input
              id="q-count"
              type="number"
              min={1}
              max={30}
              label="Questions"
              value={count}
              onChange={(e) => setCount(Number(e.target.value))}
            />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-ink">{t.quizzes.difficulty}</label>
              <select
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value as "easy" | "intermediate" | "hard" | "mixed")}
                className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              >
                <option value="easy">Easy</option>
                <option value="intermediate">Intermediate</option>
                <option value="hard">Hard</option>
                <option value="mixed">Mixed</option>
              </select>
            </div>
            <Input
              id="q-pass"
              type="number"
              min={0}
              max={100}
              label={t.quizzes.passingScore}
              value={passingScore}
              onChange={(e) => setPassingScore(Number(e.target.value))}
            />
            <Input
              id="q-time"
              type="number"
              min={1}
              max={180}
              label={t.quizzes.timeLimit}
              value={timeLimit}
              onChange={(e) => setTimeLimit(e.target.value)}
              placeholder={t.common.optional}
            />
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-ink">Language</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as "en" | "ar")}
                className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
              >
                <option value="en">{t.common.english}</option>
                <option value="ar">{t.common.arabic}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {(["immediate", "final"] as const).map((gm) => (
              <button
                key={gm}
                type="button"
                onClick={() => setGradingMode(gm)}
                className={`rounded-xl border px-4 py-3 text-start text-xs font-medium cursor-pointer ${
                  gradingMode === gm
                    ? "border-brand bg-brand-soft text-brand"
                    : "border-line bg-surface text-ink-secondary"
                }`}
              >
                {gm === "immediate" ? t.quizzes.gradingImmediate : t.quizzes.gradingFinal}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-5 text-xs text-ink-secondary">
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={randomizeQ} onChange={(e) => setRandomizeQ(e.target.checked)} />
              <span>{t.quizzes.randomizeQuestions}</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={randomizeOpt} onChange={(e) => setRandomizeOpt(e.target.checked)} />
              <span>{t.quizzes.randomizeOptions}</span>
            </label>
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-line pt-4">
            <p className="text-[11px] text-ink-muted">{t.quizzes.rubricNote}</p>
            <div className="flex gap-2">
              <Button type="button" variant="ghost" onClick={() => setShowBuilder(false)}>
                {t.common.cancel}
              </Button>
              <Button type="submit" loading={creating}>
                {t.quizzes.createQuiz}
              </Button>
            </div>
          </div>
        </form>
      )}

      {loading ? (
        <div className="py-16 text-center text-sm text-ink-muted">{t.common.loading}</div>
      ) : quizzes.length === 0 ? (
        <EmptyState
          icon={<ClipboardCheck className="h-6 w-6" />}
          title={t.quizzes.title}
          description={t.quizzes.subtitle}
          action={
            <Button onClick={() => setShowBuilder(true)}>
              <Plus className="h-4 w-4" />
              <span>{t.quizzes.createQuiz}</span>
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {quizzes.map((q) => {
            const latest = q.quiz_attempts?.[0];
            return (
              <article key={q.id} className="card-surface flex flex-col justify-between p-5">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <Badge tone="brand">{q.difficulty}</Badge>
                    <span className="text-[11px] text-ink-muted">{formatDate(q.created_at, locale)}</span>
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-ink">{q.title}</h3>
                  <p className="mt-1 text-xs text-ink-muted">
                    {q.total_questions} questions · {q.grading_mode}
                    {q.documents?.title ? ` · ${q.documents.title}` : ""}
                  </p>
                  {latest && (
                    <div className="mt-2">
                      <Badge tone={latest.passed ? "success" : "warning"}>
                        Last: {formatPercent(latest.percentage, locale)}
                      </Badge>
                    </div>
                  )}
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-line pt-3">
                  <Link href={`/quizzes/${q.id}`}>
                    <Button size="sm">
                      <Play className="h-3.5 w-3.5" />
                      <span>{t.quizzes.startExam}</span>
                    </Button>
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleDelete(q.id)}
                    aria-label={t.common.delete}
                    className="rounded-lg p-1.5 text-ink-muted hover:bg-danger-soft hover:text-danger cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
