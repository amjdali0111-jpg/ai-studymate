"use client";

import React from "react";
import { Globe, Moon, Sun, Monitor } from "lucide-react";
import { useApp } from "./AppProviders";

export function LanguageSwitcher({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale } = useApp();
  const next = locale === "en" ? "ar" : "en";

  return (
    <button
      type="button"
      onClick={() => setLocale(next)}
      aria-label={locale === "en" ? "Switch interface to Arabic" : "تبديل الواجهة إلى الإنجليزية"}
      className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle cursor-pointer"
    >
      <Globe className="h-3.5 w-3.5 text-brand" />
      <span>{compact ? (locale === "en" ? "AR" : "EN") : locale === "en" ? "العربية" : "English"}</span>
    </button>
  );
}

export function ThemeSwitcher() {
  const { theme, resolvedTheme, setTheme, t } = useApp();
  const next = theme === "light" ? "dark" : theme === "dark" ? "system" : "light";

  return (
    <button
      type="button"
      onClick={() => setTheme(next)}
      title={`${t.common.light} / ${t.common.dark} / ${t.common.system}`}
      aria-label={`Theme: ${theme}. Click to switch to ${next}.`}
      className="inline-flex items-center justify-center rounded-lg border border-line bg-surface p-1.5 text-ink transition-colors hover:bg-subtle cursor-pointer"
    >
      {theme === "system" ? (
        <Monitor className="h-4 w-4 text-ink-secondary" />
      ) : resolvedTheme === "dark" ? (
        <Moon className="h-4 w-4 text-amber" />
      ) : (
        <Sun className="h-4 w-4 text-amber" />
      )}
    </button>
  );
}
