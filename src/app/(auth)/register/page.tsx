"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, AlertCircle, CheckCircle2 } from "lucide-react";
import { useApp } from "@/components/layout/AppProviders";
import { LanguageSwitcher, ThemeSwitcher } from "@/components/layout/QuickToggles";
import { Button, Input } from "@/components/ui";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function RegisterPage() {
  const { t, locale } = useApp();
  const router = useRouter();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationSent, setConfirmationSent] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (password.length < 8) {
      setError(locale === "ar" ? "يجب أن تتكون كلمة المرور من 8 أحرف على الأقل." : "Password must be at least 8 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError(locale === "ar" ? "كلمتا المرور غير متطابقتين." : "Passwords do not match.");
      return;
    }

    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { data, error: signUpErr } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name: fullName.trim() },
          emailRedirectTo: `${window.location.origin}/auth/callback?next=/onboarding`,
        },
      });
      if (signUpErr) {
        setError(signUpErr.message);
      } else if (data.session) {
        router.push("/onboarding");
        router.refresh();
      } else {
        setConfirmationSent(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="flex h-16 items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold text-ink">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-white">
            <BookOpen className="h-4 w-4" />
          </span>
          <span className="text-sm">{t.brand.name}</span>
        </Link>
        <div className="flex items-center gap-2">
          <LanguageSwitcher compact />
          <ThemeSwitcher />
        </div>
      </header>

      <main className="flex flex-1 items-center justify-center p-4">
        <div className="card-surface w-full max-w-md p-6 sm:p-8">
          <h1 className="text-xl font-bold tracking-tight text-ink">{t.auth.registerTitle}</h1>
          <p className="mt-1.5 text-sm text-ink-secondary">{t.auth.registerSubtitle}</p>

          {confirmationSent ? (
            <div className="mt-6 rounded-xl border border-success/30 bg-success-soft p-4 text-sm text-ink">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-success" />
                <div>
                  <p className="font-semibold">
                    {locale === "ar" ? "تحقق من بريدك الإلكتروني" : "Check your email"}
                  </p>
                  <p className="mt-1 text-xs leading-5 text-ink-secondary">
                    {locale === "ar"
                      ? `أرسلنا رابط تأكيد إلى ${email}. افتحه لإكمال إنشاء حسابك والانتقال لإعداد التفضيلات.`
                      : `We sent a confirmation link to ${email}. Open it to verify your account and start onboarding.`}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-6 space-y-4">
              {error && (
                <div className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2.5 text-xs text-danger" role="alert">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              )}
              <Input
                id="reg-name"
                type="text"
                label={t.auth.fullName}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                autoComplete="name"
              />
              <Input
                id="reg-email"
                type="email"
                label={t.auth.email}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="email"
              />
              <Input
                id="reg-password"
                type="password"
                label={t.auth.password}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="new-password"
                placeholder="••••••••"
              />
              <Input
                id="reg-confirm"
                type="password"
                label={t.auth.confirmPassword}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                autoComplete="new-password"
                placeholder="••••••••"
              />
              <Button type="submit" className="w-full" size="lg" loading={loading}>
                {t.nav.getStarted}
              </Button>
            </form>
          )}

          <p className="mt-6 text-center text-xs text-ink-secondary">
            {t.auth.hasAccount}{" "}
            <Link href="/login" className="font-semibold text-brand hover:underline">
              {t.nav.signIn}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
