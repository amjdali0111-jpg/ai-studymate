"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  ShieldCheck,
  Languages,
  MessageSquareText,
  ClipboardCheck,
  Layers,
  ArrowRight,
  ChevronDown,
  FileText,
  Sparkles,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import { useApp } from "@/components/layout/AppProviders";
import { LanguageSwitcher, ThemeSwitcher } from "@/components/layout/QuickToggles";
import { Button, Badge } from "@/components/ui";

export function LandingPage({ isAuthenticated }: { isAuthenticated: boolean }) {
  const { t, locale, dir } = useApp();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [previewTab, setPreviewTab] = useState<"grounded" | "abstention">("grounded");

  const featureIcons = [ShieldCheck, Languages, MessageSquareText, ClipboardCheck, Layers, BookOpen];

  return (
    <div className="min-h-screen bg-canvas text-ink">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b border-line bg-surface/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand text-white">
              <BookOpen className="h-4 w-4" />
            </span>
            <span className="text-base">{t.brand.name}</span>
          </Link>

          <nav className="hidden items-center gap-6 text-sm text-ink-secondary md:flex" aria-label="Main">
            <a href="#features" className="hover:text-ink transition-colors">
              {locale === "ar" ? "المميزات" : "Features"}
            </a>
            <a href="#how-it-works" className="hover:text-ink transition-colors">
              {locale === "ar" ? "كيف يعمل" : "How it works"}
            </a>
            <a href="#faq" className="hover:text-ink transition-colors">
              {locale === "ar" ? "الأسئلة الشائعة" : "FAQ"}
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <LanguageSwitcher compact />
            <ThemeSwitcher />
            {isAuthenticated ? (
              <Link href="/dashboard">
                <Button size="sm">{t.nav.dashboard}</Button>
              </Link>
            ) : (
              <>
                <Link href="/login" className="hidden sm:inline-flex">
                  <Button variant="ghost" size="sm">
                    {t.nav.signIn}
                  </Button>
                </Link>
                <Link href="/register">
                  <Button size="sm">{t.nav.getStarted}</Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-14 sm:px-6 sm:pt-20">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-brand">
              {t.brand.freeBadge}
            </p>
            <h1 className="mt-4 text-3xl font-bold tracking-tight text-ink sm:text-5xl sm:leading-[1.12]">
              {t.landing.heroTitle}
            </h1>
            <p className="mx-auto mt-5 max-w-2xl text-base leading-relaxed text-ink-secondary sm:text-lg">
              {t.landing.heroSubtitle}
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link href={isAuthenticated ? "/dashboard" : "/register"}>
                <Button size="lg">
                  <span>{isAuthenticated ? t.nav.dashboard : t.landing.primaryCta}</span>
                  <ArrowRight className={`h-4 w-4 ${dir === "rtl" ? "rotate-180" : ""}`} />
                </Button>
              </Link>
              <Link href="/login">
                <Button variant="secondary" size="lg">
                  {t.landing.secondaryCta}
                </Button>
              </Link>
            </div>
          </div>

          {/* Interactive Workspace Preview */}
          <div className="mt-14">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-medium uppercase tracking-wider text-ink-muted">
                {t.landing.previewLabel}
              </span>
              <div className="inline-flex rounded-lg border border-line bg-surface p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setPreviewTab("grounded")}
                  className={`rounded-md px-3 py-1 font-medium transition-colors cursor-pointer ${
                    previewTab === "grounded" ? "bg-brand text-white" : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  {locale === "ar" ? "إجابة موثّقة" : "Grounded Answer"}
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewTab("abstention")}
                  className={`rounded-md px-3 py-1 font-medium transition-colors cursor-pointer ${
                    previewTab === "abstention" ? "bg-amber text-white" : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  {locale === "ar" ? "امتناع صارم" : "Strict Abstention"}
                </button>
              </div>
            </div>

            <div className="card-surface overflow-hidden">
              <div className="flex items-center justify-between border-b border-line bg-subtle/60 px-4 py-2.5 text-xs text-ink-secondary">
                <div className="flex items-center gap-2 font-medium text-ink">
                  <FileText className="h-3.5 w-3.5 text-brand" />
                  <span>
                    {locale === "ar"
                      ? "مقدمة في علم الأحياء الخلوية — الفصل ٢.pdf"
                      : "Introduction to Cellular Biology — Ch2.pdf"}
                  </span>
                </div>
                <Badge tone="brand">{t.workspace.grounded}</Badge>
              </div>

              <div className="grid grid-cols-1 divide-y divide-line lg:grid-cols-12 lg:divide-x lg:divide-y-0 rtl:lg:divide-x-reverse">
                {/* Left outline */}
                <div className="p-4 lg:col-span-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
                    {t.workspace.outline}
                  </p>
                  <ul className="mt-3 space-y-1.5 text-xs">
                    {[
                      { p: 1, label: locale === "ar" ? "غشاء الخلية" : "Cell Membrane" },
                      { p: 2, label: locale === "ar" ? "الميتوكوندريا وATP" : "Mitochondria & ATP" },
                      { p: 3, label: locale === "ar" ? "النقل النشط" : "Active Transport" },
                    ].map((item) => (
                      <li
                        key={item.p}
                        className={`flex items-center justify-between rounded-lg px-2.5 py-2 ${
                          item.p === 2 ? "bg-brand-soft font-medium text-brand" : "text-ink-secondary"
                        }`}
                      >
                        <span>{item.label}</span>
                        <span className="text-[10px] opacity-80">
                          {t.workspace.pageLabel} {item.p}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Center viewer */}
                <div className="bg-canvas/40 p-5 lg:col-span-5">
                  <div className="flex items-center justify-between text-xs text-ink-muted">
                    <span>{t.workspace.pageLabel} 2 / 14</span>
                    <span>{locale === "ar" ? "مقتطف أصلي" : "Original excerpt"}</span>
                  </div>
                  <h3 className="mt-3 text-sm font-semibold text-ink">
                    {locale === "ar" ? "٢.١ الميتوكوندريا وإنتاج الطاقة" : "2.1 Mitochondria and ATP Production"}
                  </h3>
                  <p className="mt-2 text-xs leading-6 text-ink-secondary">
                    {locale === "ar"
                      ? "تعمل الميتوكوندريا كمراكز لتوليد الطاقة في الخلايا حقيقية النواة، حيث تحوّل المغذيات إلى جزيئات أدينوسين ثلاثي الفوسفات (ATP) عبر عملية الفسفرة التأكسدية."
                      : "Mitochondria act as energy converters in eukaryotic cells, generating adenosine triphosphate (ATP) through oxidative phosphorylation across the inner membrane."}
                  </p>
                  <div className="mt-3 rounded-lg bg-amber-soft px-3 py-2 text-xs leading-5 text-ink">
                    {locale === "ar"
                      ? "تحتوي الطبقة الداخلية المطوية (الأعراف) على إنزيمات تزيد من مساحة السطح لتعظيم كفاءة إنتاج ATP."
                      : "The folded inner membrane (cristae) houses enzymes that maximize surface area for efficient ATP synthesis."}
                  </div>
                </div>

                {/* Right AI Assistant */}
                <div className="p-4 lg:col-span-4">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-semibold text-ink">
                      <Sparkles className="h-3.5 w-3.5 text-brand" />
                      {t.workspace.assistant}
                    </span>
                    <span className="text-[11px] text-ink-muted">
                      {t.workspace.levelIntermediate}
                    </span>
                  </div>

                  {previewTab === "grounded" ? (
                    <div className="mt-3 space-y-3 text-xs">
                      <div className="rounded-lg bg-subtle p-2.5 text-ink">
                        {locale === "ar"
                          ? "ما أهمية الأعراف داخل الميتوكوندريا؟"
                          : "Why are cristae important inside mitochondria?"}
                      </div>
                      <div className="space-y-2 rounded-lg border border-line bg-surface p-3 leading-5 text-ink-secondary">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-success">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>{t.workspace.grounded}</span>
                        </div>
                        <p>
                          {locale === "ar"
                            ? "الأعراف (الطبقة الداخلية المطوية) تحتوي على الإنزيمات اللازمة وتزيد من مساحة السطح لتعظيم إنتاج جزيئات ATP."
                            : "Cristae are the folded inner membrane layers that hold key enzymes and increase surface area to maximize ATP synthesis."}
                        </p>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          <Badge tone="brand">
                            {t.workspace.pageLabel} 2 · §2.1
                          </Badge>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-3 space-y-3 text-xs">
                      <div className="rounded-lg bg-subtle p-2.5 text-ink">
                        {locale === "ar"
                          ? "من اكتشف الميتوكوندريا وفي أي سنة؟"
                          : "Who discovered mitochondria and in what year?"}
                      </div>
                      <div className="space-y-2 rounded-lg border border-warning/40 bg-warning-soft p-3 leading-5 text-ink">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-warning">
                          <AlertCircle className="h-3.5 w-3.5" />
                          <span>{t.workspace.abstention}</span>
                        </div>
                        <p>{t.common.abstentionMessage}</p>
                        <p className="text-[11px] text-ink-secondary">
                          {locale === "ar"
                            ? "يشرح الملف وظيفة الميتوكوندريا، لكنه لا يذكر تاريخ اكتشافها."
                            : "Your uploaded excerpt explains mitochondrial function, but does not include discovery history."}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Features */}
        <section id="features" className="border-t border-line bg-surface/50 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t.landing.featuresTitle}</h2>
              <p className="mt-2.5 text-sm leading-relaxed text-ink-secondary sm:text-base">
                {t.landing.featuresSubtitle}
              </p>
            </div>
            <div className="mt-10 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {t.landing.features.map((feat, idx) => {
                const Icon = featureIcons[idx] ?? BookOpen;
                return (
                  <article key={feat.title} className="card-surface p-6 transition-transform duration-150 hover:-translate-y-0.5">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
                      <Icon className="h-5 w-5" />
                    </div>
                    <h3 className="mt-4 text-base font-semibold text-ink">{feat.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{feat.desc}</p>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-20">
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t.landing.howItWorksTitle}</h2>
          <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-3">
            {t.landing.steps.map((step) => (
              <div key={step.num} className="border-t-2 border-brand pt-5">
                <span className="font-mono text-xs font-semibold text-brand">{step.num}</span>
                <h3 className="mt-2 text-lg font-semibold text-ink">{step.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-ink-secondary">{step.desc}</p>
              </div>
            ))}
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="border-t border-line bg-surface/50 py-16 sm:py-20">
          <div className="mx-auto max-w-3xl px-4 sm:px-6">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">{t.landing.faqTitle}</h2>
            <div className="mt-8 divide-y divide-line rounded-2xl border border-line bg-surface">
              {t.landing.faqs.map((faq, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={faq.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      aria-expanded={isOpen}
                      className="flex w-full items-center justify-between gap-4 px-5 py-4 text-start text-sm font-semibold text-ink hover:bg-subtle/50 cursor-pointer"
                    >
                      <span>{faq.q}</span>
                      <ChevronDown className={`h-4 w-4 shrink-0 text-ink-muted transition-transform ${isOpen ? "rotate-180" : ""}`} />
                    </button>
                    {isOpen && (
                      <div className="px-5 pb-4 text-sm leading-relaxed text-ink-secondary">
                        {faq.a}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-line py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 text-xs text-ink-muted sm:flex-row sm:px-6">
          <p>{t.landing.footerNote}</p>
          <div className="flex items-center gap-4">
            <Link href="/login" className="hover:text-ink">
              {t.nav.signIn}
            </Link>
            <Link href="/register" className="hover:text-ink">
              {t.nav.getStarted}
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
