"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, XCircle, Clock, AlertCircle } from "lucide-react";
import { useApp } from "@/components/layout/AppProviders";
import { Badge, Button } from "@/components/ui";
import { formatDuration, formatPercent } from "@/lib/format";

interface QuizQuestion {
  id: string;
  question_type: "mcq" | "true_false" | "fill_blank" | "short_answer" | "essay" | "matching";
  prompt: string;
  options: Array<string | { left: string; right: string }>;
  explanation: string;
  topic: string;
  points: number;
  source_citation?: { source_location?: string };
}

interface GradedItem {
  question_id: string;
  is_correct: boolean;
  score_earned: number;
  score_max: number;
  feedback: string;
  correct_answer: unknown;
  grading_method: string;
}

export default function QuizRunnerPage() {
  const { quizId } = useParams<{ quizId: string }>();
  const { t, locale, dir } = useApp();

  const [quiz, setQuiz] = useState<{
    id: string;
    title: string;
    grading_mode: "immediate" | "final";
    passing_score: number;
    time_limit_minutes: number | null;
    randomize_questions: boolean;
  } | null>(null);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [immediateGrades, setImmediateGrades] = useState<Record<string, GradedItem>>({});
  const [finalResult, setFinalResult] = useState<{
    percentage: number;
    passed: boolean;
    score_earned: number;
    score_total: number;
    results: GradedItem[];
  } | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch(`/api/quizzes/${quizId}`);
        if (!res.ok) throw new Error("Quiz not found.");
        const j = await res.json();
        setQuiz(j.quiz);
        const qs = [...(j.questions || [])] as QuizQuestion[];
        if (j.quiz?.randomize_questions) {
          qs.sort(() => Math.random() - 0.5);
        }
        setQuestions(qs);
      } catch (err) {
        setError(err instanceof Error ? err.message : t.common.error);
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [quizId, t.common.error]);

  useEffect(() => {
    if (finalResult || loading) return;
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [finalResult, loading]);

  async function checkImmediate(q: QuizQuestion) {
    const res = await fetch(`/api/quizzes/${quizId}/attempts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "immediate",
        answers: [{ question_id: q.id, answer: answers[q.id] }],
      }),
    });
    const j = await res.json();
    if (j.immediateResult) {
      setImmediateGrades((prev) => ({ ...prev, [q.id]: j.immediateResult }));
    }
  }

  async function handleSubmit() {
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch(`/api/quizzes/${quizId}/attempts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: quiz?.grading_mode || "final",
          duration_seconds: elapsedSec,
          answers: questions.map((q) => ({ question_id: q.id, answer: answers[q.id] ?? "" })),
        }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error?.message || "Failed to grade exam.");
      setFinalResult({
        percentage: j.attempt.percentage,
        passed: j.attempt.passed,
        score_earned: j.attempt.score_earned,
        score_total: j.attempt.score_total,
        results: j.results || [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <div className="py-16 text-center text-sm text-ink-muted">{t.common.loading}</div>;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link href="/quizzes" className="rounded-lg border border-line bg-surface p-2 hover:bg-subtle">
            <ArrowLeft className={`h-4 w-4 ${dir === "rtl" ? "rotate-180" : ""}`} />
          </Link>
          <div>
            <h1 className="text-xl font-bold text-ink">{quiz?.title}</h1>
            <p className="text-xs text-ink-muted">
              {quiz?.grading_mode === "immediate" ? t.quizzes.gradingImmediate : t.quizzes.gradingFinal}
            </p>
          </div>
        </div>
        <div className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-mono text-ink">
          <Clock className="h-3.5 w-3.5 text-brand" />
          <span>{formatDuration(elapsedSec)}</span>
          {quiz?.time_limit_minutes && <span className="text-ink-muted">/ {quiz.time_limit_minutes}:00</span>}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {finalResult && (
        <div className="card-surface p-6 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-ink-muted">{t.quizzes.yourScore}</p>
              <p className="text-3xl font-bold text-ink">
                {formatPercent(finalResult.percentage, locale)}{" "}
                <span className="text-sm font-normal text-ink-muted">
                  ({finalResult.score_earned} / {finalResult.score_total})
                </span>
              </p>
            </div>
            <Badge tone={finalResult.passed ? "success" : "warning"}>
              {finalResult.passed ? t.quizzes.passed : t.quizzes.notPassed}
            </Badge>
          </div>
          <p className="text-[11px] text-ink-muted">{t.quizzes.rubricNote}</p>
        </div>
      )}

      <div className="space-y-4">
        {questions.map((q, idx) => {
          const grade =
            finalResult?.results.find((r) => r.question_id === q.id) || immediateGrades[q.id];
          const pairs =
            q.question_type === "matching"
              ? (q.options as Array<{ left: string; right: string }>).filter((o) => typeof o === "object" && o.left)
              : [];
          const rightChoices = pairs.map((p) => p.right);

          return (
            <article key={q.id} className="card-surface space-y-4 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-brand">
                  Q{idx + 1} · {t.quizzes.questionTypes[q.question_type]}
                </span>
                <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                  <span>{q.topic}</span>
                  {q.source_citation?.source_location && (
                    <Badge tone="neutral">{q.source_citation.source_location}</Badge>
                  )}
                </div>
              </div>

              <p className="text-sm font-medium leading-6 text-ink">{q.prompt}</p>

              {(q.question_type === "mcq" || q.question_type === "true_false") && (
                <div className="space-y-2">
                  {(q.options.length > 0 ? q.options : ["True", "False"]).map((opt) => {
                    const label = typeof opt === "string" ? opt : JSON.stringify(opt);
                    const selected = answers[q.id] === label;
                    return (
                      <button
                        key={label}
                        type="button"
                        disabled={Boolean(finalResult)}
                        onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: label }))}
                        className={`w-full rounded-lg border px-3.5 py-2.5 text-start text-sm transition-colors cursor-pointer ${
                          selected
                            ? "border-brand bg-brand-soft font-medium text-brand"
                            : "border-line bg-surface text-ink hover:bg-subtle"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              )}

              {q.question_type === "fill_blank" && (
                <input
                  type="text"
                  disabled={Boolean(finalResult)}
                  value={String(answers[q.id] || "")}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder="Type your answer..."
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                />
              )}

              {(q.question_type === "short_answer" || q.question_type === "essay") && (
                <textarea
                  rows={q.question_type === "essay" ? 5 : 3}
                  disabled={Boolean(finalResult)}
                  value={String(answers[q.id] || "")}
                  onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                  placeholder="Write your response grounded in your study material..."
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                />
              )}

              {q.question_type === "matching" && (
                <div className="space-y-2">
                  {pairs.map((pair) => {
                    const map = (answers[q.id] as Record<string, string>) || {};
                    return (
                      <div key={pair.left} className="grid grid-cols-1 gap-2 sm:grid-cols-2 items-center">
                        <span className="rounded-lg bg-subtle px-3 py-2 text-xs font-medium text-ink">
                          {pair.left}
                        </span>
                        <select
                          disabled={Boolean(finalResult)}
                          value={map[pair.left] || ""}
                          onChange={(e) =>
                            setAnswers((prev) => ({
                              ...prev,
                              [q.id]: { ...((prev[q.id] as Record<string, string>) || {}), [pair.left]: e.target.value },
                            }))
                          }
                          className="rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink"
                        >
                          <option value="">Select match...</option>
                          {rightChoices.map((rc) => (
                            <option key={rc} value={rc}>
                              {rc}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>
              )}

              {quiz?.grading_mode === "immediate" && !finalResult && !immediateGrades[q.id] && (
                <Button size="sm" variant="secondary" onClick={() => checkImmediate(q)}>
                  Check answer
                </Button>
              )}

              {grade && (
                <div
                  className={`rounded-xl p-3 text-xs leading-5 ${
                    grade.is_correct ? "bg-success-soft text-success" : "bg-danger-soft text-danger"
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-semibold">
                    {grade.is_correct ? <CheckCircle2 className="h-4 w-4" /> : <XCircle className="h-4 w-4" />}
                    <span>
                      {grade.score_earned} / {grade.score_max} ({grade.grading_method})
                    </span>
                  </div>
                  <p className="mt-1 text-ink">{grade.feedback}</p>
                </div>
              )}
            </article>
          );
        })}
      </div>

      {!finalResult && questions.length > 0 && (
        <div className="flex justify-end pb-10">
          <Button size="lg" onClick={handleSubmit} loading={submitting}>
            {t.quizzes.submitExam}
          </Button>
        </div>
      )}
    </div>
  );
}
