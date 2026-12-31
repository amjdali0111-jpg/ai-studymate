"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { getDictionary, getDirection, type AppLocale, type Dictionary } from "@/lib/i18n";

export type ThemeMode = "light" | "dark" | "system";
export type FontSizeMode = "small" | "medium" | "large" | "xlarge";

interface AppContextValue {
  locale: AppLocale;
  dir: "ltr" | "rtl";
  t: Dictionary;
  theme: ThemeMode;
  resolvedTheme: "light" | "dark";
  fontSize: FontSizeMode;
  highContrast: boolean;
  reducedMotion: boolean;
  shortcutsEnabled: boolean;
  setLocale: (next: AppLocale) => void;
  setTheme: (next: ThemeMode) => void;
  setFontSize: (next: FontSizeMode) => void;
  setHighContrast: (next: boolean) => void;
  setReducedMotion: (next: boolean) => void;
  setShortcutsEnabled: (next: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

function setCookie(name: string, value: string) {
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
}

export function AppProviders({
  children,
  initialLocale,
  initialTheme,
  initialFontSize,
}: {
  children: React.ReactNode;
  initialLocale: AppLocale;
  initialTheme: ThemeMode;
  initialFontSize: FontSizeMode;
}) {
  const [locale, setLocaleState] = useState<AppLocale>(initialLocale);
  const [theme, setThemeState] = useState<ThemeMode>(initialTheme);
  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">(
    initialTheme === "dark" ? "dark" : "light"
  );
  const [fontSize, setFontSizeState] = useState<FontSizeMode>(initialFontSize);
  const [highContrast, setHighContrastState] = useState(false);
  const [reducedMotion, setReducedMotionState] = useState(false);
  const [shortcutsEnabled, setShortcutsEnabledState] = useState(true);

  const dir = getDirection(locale);
  const t = useMemo(() => getDictionary(locale), [locale]);

  useEffect(() => {
    const html = document.documentElement;
    html.lang = locale;
    html.dir = dir;
  }, [locale, dir]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && mq.matches);
      document.documentElement.classList.toggle("dark", dark);
      setResolvedTheme(dark ? "dark" : "light");
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);

  useEffect(() => {
    document.documentElement.dataset.fontSize = fontSize;
  }, [fontSize]);

  useEffect(() => {
    document.documentElement.classList.toggle("high-contrast", highContrast);
  }, [highContrast]);

  useEffect(() => {
    document.documentElement.classList.toggle("reduced-motion", reducedMotion);
  }, [reducedMotion]);

  const setLocale = useCallback((next: AppLocale) => {
    setLocaleState(next);
    setCookie("sm_locale", next);
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    setCookie("sm_theme", next);
  }, []);

  const setFontSize = useCallback((next: FontSizeMode) => {
    setFontSizeState(next);
    setCookie("sm_font_size", next);
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      locale,
      dir,
      t,
      theme,
      resolvedTheme,
      fontSize,
      highContrast,
      reducedMotion,
      shortcutsEnabled,
      setLocale,
      setTheme,
      setFontSize,
      setHighContrast: setHighContrastState,
      setReducedMotion: setReducedMotionState,
      setShortcutsEnabled: setShortcutsEnabledState,
    }),
    [
      locale,
      dir,
      t,
      theme,
      resolvedTheme,
      fontSize,
      highContrast,
      reducedMotion,
      shortcutsEnabled,
      setLocale,
      setTheme,
      setFontSize,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used within AppProviders");
  return ctx;
}
