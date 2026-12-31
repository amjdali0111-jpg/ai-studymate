"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, Check } from "lucide-react";
import { useApp } from "@/components/layout/AppProviders";
import { Button } from "@/components/ui";
import type { AppLocale } from "@/lib/i18n";

export default function OnboardingPage() {
  const { t, locale, setLocale } = useApp();
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [interfaceLang, setInterfaceLang] = useState<AppLocale>(locale);
  const [questionLang, setQuestionLang] = useState<"auto" | "en" | "ar">("auto");
  const [answerLang, setAnswerLang] = useState<"auto" | "en" | "ar">("auto");
  const [level, setLevel] = useState<"beginner" | "intermediate" | "advanced">("intermediate");
  const [goals, setGoals] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);

  const steps = [t.onboarding.stepWelcome, t.onboarding.stepLanguage, t.onboarding.stepLevel, t.onboarding.stepGoals];

  function toggleGoal(goal: string) {
    setGoals((prev) => (prev.includes(goal) ? prev.filter((g) => g !== goal) : [...prev, goal]));
  }

  async function persistAndContinue(completed: boolean, nextStep: number) {
    setSaving(true);
    try {
      await fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          interface_language: interfaceLang,
          ai_question_language: questionLang,
          ai_answer_language: answerLang,
          onboarding_completed: completed,
          onboarding_step: nextStep,
        }),
      });
      await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          learning_level: level,
          learning_goals: goals,
        }),
      });
    } catch {
      // Allow progression even if Supabase env isn't ready yet
    } finally {
      setSaving(false);
    }

    if (completed) {
      router.push("/dashboard");
      router.refresh();
    } else {
      setStep(nextStep);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-canvas p-4">
      <div className="card-surface w-full max-w-2xl p-6 sm:p-10">
        {/* Progress indicator */}
        <div className="mb-8 flex items-center justify-between gap-2">
          {steps.map((label, idx) => (
            <div key={label} className="flex flex-1 flex-col gap-1.5">
              <div className={`h-1.5 rounded-full transition-colors ${idx <= step ? "bg-brand" : "bg-subtle"}`} />
              <span className={`text-[11px] font-medium ${idx === step ? "text-brand" : "text-ink-muted"}`}>
                {label}
              </span>
            </div>
          ))}
        </div>

        {step === 0 && (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-brand text-white">
              <BookOpen className="h-6 w-6" />
            </div>
            <h1 className="text-2xl font-bold text-ink">{t.onboarding.title}</h1>
            <p className="mx-auto max-w-md text-sm text-ink-secondary">{t.onboarding.subtitle}</p>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-5">
            <h2 className="text-lg font-semibold text-ink">{t.onboarding.stepLanguage}</h2>
            <div className="space-y-2">
              <label className="text-sm font-medium text-ink">{t.onboarding.selectInterfaceLang}</label>
              <div className="grid grid-cols-2 gap-3">
                {(["en", "ar"] as const).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => {
                      setInterfaceLang(lang);
                      setLocale(lang);
                    }}
                    className={`rounded-xl border px-4 py-3 text-sm font-medium transition-colors cursor-pointer ${
                      interfaceLang === lang
                        ? "border-brand bg-brand-soft text-brand"
                        : "border-line bg-surface text-ink hover:bg-subtle"
                    }`}
                  >
                    {lang === "en" ? "English (LTR)" : "العربية (RTL)"}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-ink">{t.onboarding.selectQuestionLang}</label>
                <select
                  value={questionLang}
                  onChange={(e) => setQuestionLang(e.target.value as "auto" | "en" | "ar")}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                >
                  <option value="auto">{t.onboarding.autoDetect}</option>
                  <option value="en">{t.common.english}</option>
                  <option value="ar">{t.common.arabic}</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-ink">{t.onboarding.selectAnswerLang}</label>
                <select
                  value={answerLang}
                  onChange={(e) => setAnswerLang(e.target.value as "auto" | "en" | "ar")}
                  className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
                >
                  <option value="auto">{t.onboarding.autoDetect}</option>
                  <option value="en">{t.common.english}</option>
                  <option value="ar">{t.common.arabic}</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-ink">{t.onboarding.levelTitle}</h2>
            <div className="space-y-2.5">
              {(["beginner", "intermediate", "advanced"] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLevel(lvl)}
                  className={`flex w-full items-center justify-between rounded-xl border px-4 py-3.5 text-start text-sm transition-colors cursor-pointer ${
                    level === lvl
                      ? "border-brand bg-brand-soft font-medium text-brand"
                      : "border-line bg-surface text-ink hover:bg-subtle"
                  }`}
                >
                  <span>{t.onboarding.levels[lvl]}</span>
                  {level === lvl && <Check className="h-4 w-4 shrink-0" />}
                </button>
              ))}
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-ink">{t.onboarding.goalsTitle}</h2>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {t.onboarding.goalOptions.map((goal) => {
                const selected = goals.includes(goal);
                return (
                  <button
                    key={goal}
                    type="button"
                    onClick={() => toggleGoal(goal)}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-start text-xs font-medium transition-colors cursor-pointer ${
                      selected
                        ? "border-brand bg-brand-soft text-brand"
                        : "border-line bg-surface text-ink hover:bg-subtle"
                    }`}
                  >
                    <span>{goal}</span>
                    {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="mt-8 flex items-center justify-between gap-3 border-t border-line pt-5">
          <div className="flex items-center gap-2">
            {step > 0 && (
              <Button variant="ghost" onClick={() => setStep(step - 1)} disabled={saving}>
                {t.common.back}
              </Button>
            )}
            <Button variant="ghost" onClick={() => persistAndContinue(true, 4)} disabled={saving}>
              {t.common.skip}
            </Button>
          </div>
          {step < 3 ? (
            <Button onClick={() => persistAndContinue(false, step + 1)} loading={saving}>
              {t.common.next}
            </Button>
          ) : (
            <Button onClick={() => persistAndContinue(true, 4)} loading={saving}>
              {t.onboarding.finish}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
