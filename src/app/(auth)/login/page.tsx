"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BookOpen, AlertCircle } from "lucide-react";
import { useApp } from "@/components/layout/AppProviders";
import { LanguageSwitcher, ThemeSwitcher } from "@/components/layout/QuickToggles";
import { Button, Input } from "@/components/ui";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const { t, locale } = useApp();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [oauthLoading, setOauthLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
      if (signInError) {
        setError(signInError.message);
      } else {
        router.push("/dashboard");
        router.refresh();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setError(null);
    setOauthLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: oauthErr } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback?next=/dashboard`,
        },
      });
      if (oauthErr) setError(oauthErr.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setOauthLoading(false);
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
          <h1 className="text-xl font-bold tracking-tight text-ink">{t.auth.loginTitle}</h1>
          <p className="mt-1.5 text-sm text-ink-secondary">{t.auth.loginSubtitle}</p>

          {error && (
            <div className="mt-4 flex items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3 py-2.5 text-xs text-danger" role="alert">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <Input
              id="login-email"
              type="email"
              label={t.auth.email}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              placeholder="name@example.com"
            />
            <div className="space-y-1">
              <Input
                id="login-password"
                type="password"
                label={t.auth.password}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                autoComplete="current-password"
                placeholder="••••••••"
              />
              <div className="text-end">
                <Link href="/forgot-password" className="text-xs font-medium text-brand hover:underline">
                  {t.auth.forgotPassword}
                </Link>
              </div>
            </div>
            <Button type="submit" className="w-full" size="lg" loading={loading}>
              {t.nav.signIn}
            </Button>
          </form>

          <div className="my-5 flex items-center gap-3 text-xs text-ink-muted">
            <span className="h-px flex-1 bg-line" />
            <span>{locale === "ar" ? "أو" : "OR"}</span>
            <span className="h-px flex-1 bg-line" />
          </div>

          <Button
            type="button"
            variant="secondary"
            className="w-full"
            onClick={handleGoogleLogin}
            loading={oauthLoading}
          >
            {t.auth.googleCta}
          </Button>

          <p className="mt-6 text-center text-xs text-ink-secondary">
            {t.auth.noAccount}{" "}
            <Link href="/register" className="font-semibold text-brand hover:underline">
              {t.nav.getStarted}
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
