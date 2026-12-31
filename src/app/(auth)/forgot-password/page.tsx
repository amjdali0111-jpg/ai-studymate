"use client";

import React, { useState } from "react";
import Link from "next/link";
import { BookOpen, CheckCircle2, AlertCircle } from "lucide-react";
import { useApp } from "@/components/layout/AppProviders";
import { Button, Input } from "@/components/ui";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export default function ForgotPasswordPage() {
  const { t } = useApp();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error: resetErr } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
      });
      if (resetErr) setError(resetErr.message);
      else setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas p-4">
      <Link href="/" className="mb-6 flex items-center gap-2 font-semibold text-ink">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-white">
          <BookOpen className="h-4 w-4" />
        </span>
        <span className="text-sm">{t.brand.name}</span>
      </Link>
      <div className="card-surface w-full max-w-md p-6 sm:p-8">
        <h1 className="text-xl font-bold text-ink">{t.auth.forgotTitle}</h1>
        <p className="mt-1.5 text-sm text-ink-secondary">{t.auth.forgotSubtitle}</p>

        {sent ? (
          <div className="mt-5 flex items-start gap-2 rounded-lg bg-success-soft p-3 text-sm text-success">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{t.auth.resetSent}</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            {error && (
              <div className="flex items-start gap-2 rounded-lg bg-danger-soft p-3 text-xs text-danger">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            <Input
              id="forgot-email"
              type="email"
              label={t.auth.email}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
            <Button type="submit" className="w-full" loading={loading}>
              {t.auth.sendResetLink}
            </Button>
          </form>
        )}

        <p className="mt-6 text-center text-xs text-ink-secondary">
          <Link href="/login" className="font-medium text-brand hover:underline">
            {t.common.back} — {t.nav.signIn}
          </Link>
        </p>
      </div>
    </div>
  );
}
