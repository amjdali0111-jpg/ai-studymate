"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Trash2, CheckCircle2, AlertCircle, ShieldAlert } from "lucide-react";
import { useApp, type FontSizeMode, type ThemeMode } from "@/components/layout/AppProviders";
import { Badge, Button, Input, ProgressBar } from "@/components/ui";
import { formatBytes, formatDate, formatNumber } from "@/lib/format";

interface UsagePayload {
  ai_requests: number;
  ai_tokens: number;
  storage_bytes: number;
  documents_count: number;
  limits: {
    monthly_ai_requests: number;
    monthly_ai_tokens: number;
    max_storage_bytes: number;
    max_documents: number;
  };
  next_reset_at: string;
}

export default function SettingsPage() {
  const {
    t,
    locale,
    setLocale,
    theme,
    setTheme,
    fontSize,
    setFontSize,
    highContrast,
    setHighContrast,
    reducedMotion,
    setReducedMotion,
    shortcutsEnabled,
    setShortcutsEnabled,
  } = useApp();
  const router = useRouter();

  const [tab, setTab] = useState<"profile" | "language" | "accessibility" | "usage" | "privacy">("profile");
  const [fullName, setFullName] = useState("");
  const [learningLevel, setLearningLevel] = useState<"beginner" | "intermediate" | "advanced">("intermediate");
  const [qLang, setQLang] = useState<"auto" | "en" | "ar">("auto");
  const [aLang, setALang] = useState<"auto" | "en" | "ar">("auto");
  const [usage, setUsage] = useState<UsagePayload | null>(null);
  const [consentOptIn, setConsentOptIn] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    async function load() {
      const [pRes, uRes, cRes] = await Promise.all([
        fetch("/api/profile"),
        fetch("/api/usage"),
        fetch("/api/consent"),
      ]);
      if (pRes.ok) {
        const j = await pRes.json();
        if (j.profile) {
          setFullName(j.profile.full_name || "");
          setLearningLevel(j.profile.learning_level || "intermediate");
        }
        if (j.preferences) {
          setQLang(j.preferences.ai_question_language || "auto");
          setALang(j.preferences.ai_answer_language || "auto");
        }
      }
      if (uRes.ok) {
        const u = await uRes.json();
        setUsage(u.usage || null);
      }
      if (cRes.ok) {
        const c = await cRes.json();
        setConsentOptIn(Boolean(c.current?.opted_in));
      }
    }
    load();
  }, []);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ full_name: fullName, learning_level: learningLevel }),
      });
      if (!res.ok) throw new Error("Failed to save profile.");
      setMessage(t.common.saved);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setSaving(false);
    }
  }

  async function saveLanguagePrefs() {
    setSaving(true);
    setMessage(null);
    try {
      await fetch("/api/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          interface_language: locale,
          ai_question_language: qLang,
          ai_answer_language: aLang,
          theme,
          font_size: fontSize,
          high_contrast: highContrast,
          reduced_motion: reducedMotion,
          keyboard_shortcuts_enabled: shortcutsEnabled,
        }),
      });
      setMessage(t.common.saved);
    } finally {
      setSaving(false);
    }
  }

  async function updateConsent(optedIn: boolean) {
    const res = await fetch("/api/consent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        opted_in: optedIn,
        scope: optedIn ? "anonymized_feedback" : "none",
      }),
    });
    if (res.ok) {
      setConsentOptIn(optedIn);
      setMessage(t.common.saved);
    }
  }

  async function handleDeleteAccount() {
    setError(null);
    const res = await fetch("/api/account/delete", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        confirmation: deleteConfirmText,
        ...(deletePassword ? { password: deletePassword } : {}),
      }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(j?.error?.message || "Account deletion failed.");
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold tracking-tight text-ink">{t.settings.title}</h1>

      <div className="flex flex-wrap gap-2 border-b border-line pb-3">
        {(
          [
            { id: "profile", label: t.settings.tabs.profile },
            { id: "language", label: t.settings.tabs.language },
            { id: "accessibility", label: t.settings.tabs.accessibility },
            { id: "usage", label: t.settings.tabs.usage },
            { id: "privacy", label: t.settings.tabs.privacy },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id);
              setMessage(null);
              setError(null);
            }}
            className={`rounded-lg px-3.5 py-2 text-xs font-medium cursor-pointer ${
              tab === item.id ? "bg-brand text-white" : "bg-surface text-ink-secondary hover:bg-subtle"
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {message && (
        <div className="flex items-center gap-2 rounded-lg bg-success-soft px-4 py-2.5 text-xs text-success">
          <CheckCircle2 className="h-4 w-4" />
          <span>{message}</span>
        </div>
      )}
      {error && (
        <div className="flex items-center gap-2 rounded-lg bg-danger-soft px-4 py-2.5 text-xs text-danger">
          <AlertCircle className="h-4 w-4" />
          <span>{error}</span>
        </div>
      )}

      {tab === "profile" && (
        <form onSubmit={saveProfile} className="card-surface max-w-xl space-y-4 p-6">
          <Input id="prof-name" label={t.auth.fullName} value={fullName} onChange={(e) => setFullName(e.target.value)} />
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink">Learning level</label>
            <select
              value={learningLevel}
              onChange={(e) => setLearningLevel(e.target.value as "beginner" | "intermediate" | "advanced")}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
            >
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
            </select>
          </div>
          <Button type="submit" loading={saving}>
            {t.common.save}
          </Button>
        </form>
      )}

      {tab === "language" && (
        <div className="card-surface max-w-xl space-y-4 p-6">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink">{t.onboarding.selectInterfaceLang}</label>
            <select
              value={locale}
              onChange={(e) => setLocale(e.target.value as "en" | "ar")}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
            >
              <option value="en">English (LTR)</option>
              <option value="ar">العربية (RTL)</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink">{t.onboarding.selectQuestionLang}</label>
            <select
              value={qLang}
              onChange={(e) => setQLang(e.target.value as "auto" | "en" | "ar")}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
            >
              <option value="auto">{t.onboarding.autoDetect}</option>
              <option value="en">English</option>
              <option value="ar">العربية</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink">{t.onboarding.selectAnswerLang}</label>
            <select
              value={aLang}
              onChange={(e) => setALang(e.target.value as "auto" | "en" | "ar")}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
            >
              <option value="auto">{t.onboarding.autoDetect}</option>
              <option value="en">English</option>
              <option value="ar">العربية</option>
            </select>
          </div>
          <Button onClick={saveLanguagePrefs} loading={saving}>
            {t.common.save}
          </Button>
        </div>
      )}

      {tab === "accessibility" && (
        <div className="card-surface max-w-xl space-y-5 p-6">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink">Theme</label>
            <div className="grid grid-cols-3 gap-2">
              {(["light", "dark", "system"] as ThemeMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTheme(m)}
                  className={`rounded-lg border py-2 text-xs font-medium cursor-pointer ${
                    theme === m ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface text-ink"
                  }`}
                >
                  {t.common[m]}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink">{t.settings.fontSize}</label>
            <div className="grid grid-cols-4 gap-2">
              {(["small", "medium", "large", "xlarge"] as FontSizeMode[]).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  onClick={() => setFontSize(sz)}
                  className={`rounded-lg border py-2 text-xs font-medium capitalize cursor-pointer ${
                    fontSize === sz ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface text-ink"
                  }`}
                >
                  {sz}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-3 text-sm">
            <label className="flex items-center justify-between cursor-pointer">
              <span>{t.settings.highContrast}</span>
              <input type="checkbox" checked={highContrast} onChange={(e) => setHighContrast(e.target.checked)} className="h-4 w-4 accent-brand" />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span>{t.settings.reducedMotion}</span>
              <input type="checkbox" checked={reducedMotion} onChange={(e) => setReducedMotion(e.target.checked)} className="h-4 w-4 accent-brand" />
            </label>
            <label className="flex items-center justify-between cursor-pointer">
              <span>{t.settings.shortcuts} (Alt+D/L/Q/F/P/A/S/N)</span>
              <input type="checkbox" checked={shortcutsEnabled} onChange={(e) => setShortcutsEnabled(e.target.checked)} className="h-4 w-4 accent-brand" />
            </label>
          </div>
          <Button onClick={saveLanguagePrefs} loading={saving}>
            {t.common.save}
          </Button>
        </div>
      )}

      {tab === "usage" && (
        <div className="card-surface max-w-2xl space-y-5 p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-ink">{t.settings.tabs.usage}</h2>
            <Badge tone="brand">100% Free Tier</Badge>
          </div>
          {!usage ? (
            <p className="text-xs text-ink-muted">{t.common.setupNoticeBody}</p>
          ) : (
            <div className="space-y-4">
              <ProgressBar
                value={usage.ai_requests}
                max={usage.limits.monthly_ai_requests}
                label={`${t.settings.aiRequests}: ${formatNumber(usage.ai_requests, locale)} / ${formatNumber(usage.limits.monthly_ai_requests, locale)}`}
              />
              <ProgressBar
                value={usage.ai_tokens}
                max={usage.limits.monthly_ai_tokens}
                label={`AI tokens: ${formatNumber(usage.ai_tokens, locale)} / ${formatNumber(usage.limits.monthly_ai_tokens, locale)}`}
              />
              <ProgressBar
                value={usage.storage_bytes}
                max={usage.limits.max_storage_bytes}
                label={`${t.settings.storageUsed}: ${formatBytes(usage.storage_bytes, locale)} / ${formatBytes(usage.limits.max_storage_bytes, locale)}`}
              />
              <ProgressBar
                value={usage.documents_count}
                max={usage.limits.max_documents}
                label={`Documents: ${usage.documents_count} / ${usage.limits.max_documents}`}
              />
              <p className="text-xs text-ink-muted">
                {t.settings.monthlyReset}: {formatDate(usage.next_reset_at, locale)}
              </p>
            </div>
          )}
        </div>
      )}

      {tab === "privacy" && (
        <div className="max-w-2xl space-y-6">
          <section className="card-surface space-y-3 p-6">
            <h2 className="text-base font-semibold text-ink">{t.settings.trainingConsentTitle}</h2>
            <p className="text-xs leading-5 text-ink-secondary">{t.settings.trainingConsentNotice}</p>
            <div className="flex items-center justify-between rounded-lg border border-line p-3 text-sm">
              <span>Optional future anonymized feedback consent</span>
              <Button
                size="sm"
                variant={consentOptIn ? "danger" : "secondary"}
                onClick={() => updateConsent(!consentOptIn)}
              >
                {consentOptIn ? "Withdraw consent" : "Disabled (Default)"}
              </Button>
            </div>
          </section>

          <section className="card-surface space-y-3 p-6">
            <h2 className="text-base font-semibold text-ink">Data Export</h2>
            <p className="text-xs text-ink-secondary">
              Download a ZIP archive containing your profile, preferences, consent log, document metadata, conversations, quizzes, flashcards, study plans, and learning analytics.
            </p>
            <a href="/api/export" className="inline-block">
              <Button variant="secondary">
                <Download className="h-4 w-4" />
                <span>{t.settings.exportData}</span>
              </Button>
            </a>
          </section>

          <section className="card-surface border-danger/40 space-y-3 p-6">
            <div className="flex items-center gap-2 text-danger">
              <ShieldAlert className="h-5 w-5" />
              <h2 className="text-base font-semibold">{t.settings.deleteAccount}</h2>
            </div>
            <p className="text-xs leading-5 text-ink-secondary">{t.settings.deleteAccountWarning}</p>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="Current password (if email login)"
                className="rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink"
              />
              <input
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder='Type "DELETE" to confirm'
                className="rounded-lg border border-danger/40 bg-surface px-3 py-2 text-xs text-ink"
              />
              <Button variant="danger" disabled={deleteConfirmText !== "DELETE"} onClick={handleDeleteAccount}>
                <Trash2 className="h-4 w-4" />
                <span>{t.settings.deleteAccount}</span>
              </Button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
