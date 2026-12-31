import { en, type Dictionary } from "./dictionaries/en";
import { ar } from "./dictionaries/ar";
import type { AppLocale } from "@/lib/format";

export type { Dictionary, AppLocale };

export function getDictionary(locale: AppLocale): Dictionary {
  return locale === "ar" ? ar : en;
}

export function getDirection(locale: AppLocale): "rtl" | "ltr" {
  return locale === "ar" ? "rtl" : "ltr";
}

export function isLocale(value: string | undefined | null): value is AppLocale {
  return value === "en" || value === "ar";
}
