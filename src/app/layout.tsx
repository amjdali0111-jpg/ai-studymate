import type { Metadata } from "next";
import { Inter, IBM_Plex_Sans_Arabic } from "next/font/google";
import { cookies } from "next/headers";
import "./globals.css";
import { AppProviders } from "@/components/layout/AppProviders";
import { isLocale, getDirection, type AppLocale } from "@/lib/i18n";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const ibmArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-ibm-arabic",
  display: "swap",
});

export const metadata: Metadata = {
  title: "AI StudyMate — Grounded Bilingual AI Learning Platform",
  description:
    "Upload your study materials and learn with strictly source-grounded AI tutoring, citations, 6-type quizzes, SM-2 flashcards, and study plans in Arabic and English.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies();
  const localeCookie = cookieStore.get("sm_locale")?.value;
  const themeCookie = cookieStore.get("sm_theme")?.value;
  const fontSizeCookie = cookieStore.get("sm_font_size")?.value;

  const initialLocale: AppLocale = isLocale(localeCookie) ? localeCookie : "en";
  const initialTheme =
    themeCookie === "dark" || themeCookie === "light" || themeCookie === "system" ? themeCookie : "light";
  const initialFontSize =
    fontSizeCookie === "small" ||
    fontSizeCookie === "medium" ||
    fontSizeCookie === "large" ||
    fontSizeCookie === "xlarge"
      ? fontSizeCookie
      : "medium";
  const dir = getDirection(initialLocale);

  return (
    <html
      lang={initialLocale}
      dir={dir}
      data-font-size={initialFontSize}
      className={`${inter.variable} ${ibmArabic.variable} ${initialTheme === "dark" ? "dark" : ""}`}
      suppressHydrationWarning
    >
      <body className="min-h-screen antialiased bg-canvas text-ink selection:bg-brand-soft selection:text-brand">
        <AppProviders
          initialLocale={initialLocale}
          initialTheme={initialTheme}
          initialFontSize={initialFontSize}
        >
          {children}
        </AppProviders>
      </body>
    </html>
  );
}
