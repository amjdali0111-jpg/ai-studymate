"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Send,
  Sparkles,
  FileText,
  BookOpen,
  ClipboardCheck,
  Layers,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useApp } from "@/components/layout/AppProviders";
import { Badge, Button } from "@/components/ui";
import { formatDuration } from "@/lib/format";

interface PageSegment {
  id: string;
  page_number: number | null;
  slide_number: number | null;
  timestamp_start_sec: number | null;
  timestamp_end_sec: number | null;
  section_heading: string | null;
  content: string;
}

interface CitationItem {
  index: number;
  page_number: number | null;
  slide_number: number | null;
  timestamp_start_sec: number | null;
  source_location: string;
  excerpt: string;
}

interface MsgItem {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  evidence_status: string;
  citations: CitationItem[];
  provider?: string | null;
}

interface ConversationItem {
  id: string;
  title: string;
  mode: "chat" | "tutor";
}

export default function StudyWorkspacePage() {
  const { documentId } = useParams<{ documentId: string }>();
  const searchParams = useSearchParams();
  const { t, locale, dir } = useApp();

  const [doc, setDoc] = useState<{
    id: string;
    title: string;
    file_extension: string;
    status: string;
    error_message?: string | null;
  } | null>(null);
  const [pages, setPages] = useState<PageSegment[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MsgItem[]>([]);
  const [mode, setMode] = useState<"chat" | "tutor">("chat");
  const [level, setLevel] = useState<"simple" | "intermediate" | "advanced">("intermediate");
  const [qLang, setQLang] = useState<"auto" | "en" | "ar">("auto");
  const [aLang, setALang] = useState<"auto" | "en" | "ar">("auto");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [summarizing, setSummarizing] = useState(false);
  const [summaryText, setSummaryText] = useState<string | null>(null);
  const [mobilePanel, setMobilePanel] = useState<"nav" | "viewer" | "ai">("viewer");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [docRes, convRes] = await Promise.all([
        fetch(`/api/documents/${documentId}`),
        fetch(`/api/conversations?document_id=${documentId}`),
      ]);
      if (!docRes.ok) {
        const j = await docRes.json().catch(() => ({}));
        throw new Error(j?.error?.message || "Document not found.");
      }
      const docJson = await docRes.json();
      setDoc(docJson.document);
      const loadedPages = (docJson.pages || []) as PageSegment[];
      setPages(loadedPages);

      const pageParam = Number(searchParams.get("page") || 0);
      if (pageParam > 0) {
        const foundIdx = loadedPages.findIndex((p) => p.page_number === pageParam || p.slide_number === pageParam);
        if (foundIdx >= 0) setSelectedIdx(foundIdx);
      }

      if (convRes.ok) {
        const convJson = await convRes.json();
        setConversations(convJson.conversations || []);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setLoading(false);
    }
  }, [documentId, searchParams, t.common.error]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void loadWorkspace();
    });
    return () => {
      active = false;
    };
  }, [loadWorkspace]);

  async function openConversation(id: string) {
    setActiveConvId(id);
    const res = await fetch(`/api/conversations/${id}`);
    if (res.ok) {
      const j = await res.json();
      setMessages(j.messages || []);
      if (j.conversation?.mode) setMode(j.conversation.mode);
    }
  }

  async function deleteConversation(id: string) {
    await fetch(`/api/conversations/${id}`, { method: "DELETE" });
    setConversations((prev) => prev.filter((c) => c.id !== id));
    if (activeConvId === id) {
      setActiveConvId(null);
      setMessages([]);
    }
  }

  async function sendMessage(overrideText?: string) {
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;
    setError(null);
    setSending(true);
    setInput("");

    const optimisticUser: MsgItem = {
      id: `tmp-${Date.now()}`,
      role: "user",
      content: text,
      evidence_status: "system",
      citations: [],
    };
    setMessages((prev) => [...prev, optimisticUser]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: activeConvId ?? undefined,
          document_id: documentId,
          message: text,
          mode,
          explanation_level: level,
          question_language: qLang,
          answer_language: aLang,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || "AI request failed.");

      if (!activeConvId && json.conversationId) {
        setActiveConvId(json.conversationId);
        setConversations((prev) => [{ id: json.conversationId, title: text.slice(0, 60), mode }, ...prev]);
      }

      if (json.message) {
        setMessages((prev) => [...prev, json.message]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setSending(false);
    }
  }

  async function handleSummarize() {
    setSummarizing(true);
    setError(null);
    try {
      const res = await fetch("/api/summaries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          document_id: documentId,
          language: aLang === "auto" ? locale : aLang,
          level,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || "Summarization failed.");
      setSummaryText(json.summary);
      setMobilePanel("viewer");
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setSummarizing(false);
    }
  }

  function jumpToCitation(cit: CitationItem) {
    const idx = pages.findIndex(
      (p) =>
        (cit.page_number !== null && p.page_number === cit.page_number) ||
        (cit.slide_number !== null && p.slide_number === cit.slide_number) ||
        (cit.timestamp_start_sec !== null && Number(p.timestamp_start_sec) === Number(cit.timestamp_start_sec))
    );
    if (idx >= 0) {
      setSelectedIdx(idx);
      setSummaryText(null);
      setMobilePanel("viewer");
    }
  }

  const activePage = pages[selectedIdx];

  function getSegmentLabel(p: PageSegment, idx: number) {
    if (p.page_number !== null) return `${t.workspace.pageLabel} ${p.page_number}`;
    if (p.slide_number !== null) return `${t.workspace.slideLabel} ${p.slide_number}`;
    if (p.timestamp_start_sec !== null) return `${formatDuration(p.timestamp_start_sec)}`;
    return `#${idx + 1}`;
  }

  if (loading) {
    return <div className="py-20 text-center text-sm text-ink-muted">{t.common.loading}</div>;
  }

  return (
    <div className="space-y-4">
      {/* Top workspace header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Link href="/library" className="rounded-lg border border-line bg-surface p-2 hover:bg-subtle">
            <ArrowLeft className={`h-4 w-4 ${dir === "rtl" ? "rotate-180" : ""}`} />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold text-ink">{doc?.title || "Study Workspace"}</h1>
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <span>{doc?.file_extension?.toUpperCase()}</span>
              {doc?.status && <Badge tone={doc.status === "ready" ? "success" : "warning"}>{doc.status}</Badge>}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={handleSummarize} loading={summarizing}>
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t.workspace.summarize}</span>
          </Button>
          <Link href={`/quizzes?document_id=${documentId}`}>
            <Button variant="secondary" size="sm">
              <ClipboardCheck className="h-3.5 w-3.5" />
              <span>{t.workspace.generateQuiz}</span>
            </Button>
          </Link>
          <Link href={`/flashcards?document_id=${documentId}`}>
            <Button variant="secondary" size="sm">
              <Layers className="h-3.5 w-3.5" />
              <span>{t.workspace.generateCards}</span>
            </Button>
          </Link>
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Mobile panel switcher */}
      <div className="flex rounded-xl border border-line bg-surface p-1 text-xs font-medium lg:hidden">
        {(
          [
            { id: "nav", label: t.workspace.outline },
            { id: "viewer", label: t.workspace.viewer },
            { id: "ai", label: t.workspace.assistant },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setMobilePanel(tab.id)}
            className={`flex-1 rounded-lg py-2 cursor-pointer ${
              mobilePanel === tab.id ? "bg-brand text-white" : "text-ink-secondary"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Three-Panel Desktop Study Workspace */}
      <div className="grid grid-cols-1 gap-4 lg:h-[calc(100vh-12rem)] lg:grid-cols-12">
        {/* LEFT: Source Navigation & Outline */}
        <aside
          className={`card-surface flex flex-col overflow-hidden lg:col-span-2 ${
            mobilePanel !== "nav" ? "hidden lg:flex" : "flex"
          }`}
        >
          <div className="border-b border-line px-3 py-2.5 text-xs font-semibold text-ink">
            {t.workspace.outline}
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto p-2">
            {pages.length === 0 ? (
              <p className="p-2 text-xs text-ink-muted">{t.workspace.noPages}</p>
            ) : (
              pages.map((p, idx) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setSelectedIdx(idx);
                    setSummaryText(null);
                    setMobilePanel("viewer");
                  }}
                  className={`w-full rounded-lg px-2.5 py-2 text-start text-xs transition-colors cursor-pointer ${
                    idx === selectedIdx && !summaryText
                      ? "bg-brand-soft font-medium text-brand"
                      : "text-ink-secondary hover:bg-subtle hover:text-ink"
                  }`}
                >
                  <div className="font-medium">{getSegmentLabel(p, idx)}</div>
                  {p.section_heading && (
                    <div className="mt-0.5 truncate text-[11px] opacity-80">{p.section_heading}</div>
                  )}
                </button>
              ))
            )}
          </div>
        </aside>

        {/* CENTER: Document Viewer / Summary */}
        <section
          className={`card-surface flex flex-col overflow-hidden lg:col-span-5 ${
            mobilePanel !== "viewer" ? "hidden lg:flex" : "flex"
          }`}
        >
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5 text-xs">
            <span className="flex items-center gap-1.5 font-semibold text-ink">
              {summaryText ? <Sparkles className="h-3.5 w-3.5 text-brand" /> : <FileText className="h-3.5 w-3.5 text-brand" />}
              {summaryText ? t.workspace.summarize : activePage ? getSegmentLabel(activePage, selectedIdx) : t.workspace.viewer}
            </span>
            {summaryText && (
              <button
                type="button"
                onClick={() => setSummaryText(null)}
                className="text-brand hover:underline cursor-pointer"
              >
                {t.common.close}
              </button>
            )}
          </div>
          <div className="flex-1 overflow-y-auto p-5">
            {summaryText ? (
              <div className="whitespace-pre-wrap text-sm leading-7 text-ink">{summaryText}</div>
            ) : activePage ? (
              <article className="space-y-3">
                {activePage.section_heading && (
                  <h2 className="text-base font-bold text-ink">{activePage.section_heading}</h2>
                )}
                <div className="whitespace-pre-wrap text-sm leading-7 text-ink-secondary">
                  {activePage.content}
                </div>
              </article>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-center text-sm text-ink-muted">
                <BookOpen className="h-8 w-8" />
                <p>{t.workspace.noPages}</p>
                {doc?.status === "failed" && (
                  <Button
                    size="sm"
                    onClick={async () => {
                      await fetch(`/api/documents/${documentId}/process`, { method: "POST" });
                      await loadWorkspace();
                    }}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>{t.library.retryProcessing}</span>
                  </Button>
                )}
              </div>
            )}
          </div>
        </section>

        {/* RIGHT: Grounded AI Assistant & Interactive Tutor */}
        <section
          className={`card-surface flex flex-col overflow-hidden lg:col-span-5 ${
            mobilePanel !== "ai" ? "hidden lg:flex" : "flex"
          }`}
        >
          {/* Controls bar */}
          <div className="space-y-2 border-b border-line p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-lg border border-line bg-subtle/50 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setMode("chat")}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    mode === "chat" ? "bg-brand text-white" : "text-ink-secondary"
                  }`}
                >
                  {t.workspace.modeChat}
                </button>
                <button
                  type="button"
                  onClick={() => setMode("tutor")}
                  className={`rounded-md px-2.5 py-1 font-medium cursor-pointer ${
                    mode === "tutor" ? "bg-brand text-white" : "text-ink-secondary"
                  }`}
                >
                  {t.workspace.modeTutor}
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  setActiveConvId(null);
                  setMessages([]);
                }}
                className="text-xs font-medium text-brand hover:underline cursor-pointer"
              >
                {t.workspace.newChat}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-[11px]">
              <select
                aria-label="Explanation level"
                value={level}
                onChange={(e) => setLevel(e.target.value as "simple" | "intermediate" | "advanced")}
                className="rounded border border-line bg-surface px-2 py-1 text-ink"
              >
                <option value="simple">{t.workspace.levelSimple}</option>
                <option value="intermediate">{t.workspace.levelIntermediate}</option>
                <option value="advanced">{t.workspace.levelAdvanced}</option>
              </select>
              <select
                aria-label={t.workspace.questionLang}
                value={qLang}
                onChange={(e) => setQLang(e.target.value as "auto" | "en" | "ar")}
                className="rounded border border-line bg-surface px-2 py-1 text-ink"
              >
                <option value="auto">{t.workspace.questionLang}: Auto</option>
                <option value="en">{t.workspace.questionLang}: EN</option>
                <option value="ar">{t.workspace.questionLang}: AR</option>
              </select>
              <select
                aria-label={t.workspace.answerLang}
                value={aLang}
                onChange={(e) => setALang(e.target.value as "auto" | "en" | "ar")}
                className="rounded border border-line bg-surface px-2 py-1 text-ink"
              >
                <option value="auto">{t.workspace.answerLang}: Auto</option>
                <option value="en">{t.workspace.answerLang}: EN</option>
                <option value="ar">{t.workspace.answerLang}: AR</option>
              </select>
            </div>

            {conversations.length > 0 && messages.length === 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {conversations.slice(0, 4).map((c) => (
                  <div key={c.id} className="inline-flex items-center rounded border border-line bg-surface text-[11px]">
                    <button
                      type="button"
                      onClick={() => openConversation(c.id)}
                      className="max-w-[140px] truncate px-2 py-1 text-ink-secondary hover:text-ink cursor-pointer"
                    >
                      {c.title}
                    </button>
                    <button
                      type="button"
                      aria-label={t.workspace.deleteChat}
                      onClick={() => deleteConversation(c.id)}
                      className="px-1.5 text-ink-muted hover:text-danger cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto p-4">
            {messages.length === 0 && (
              <div className="space-y-3 py-6 text-center text-xs text-ink-muted">
                <Sparkles className="mx-auto h-6 w-6 text-brand" />
                <p>{t.workspace.askPlaceholder}</p>
                {mode === "tutor" && (
                  <Button
                    size="sm"
                    onClick={() =>
                      sendMessage(
                        locale === "ar"
                          ? "ابدأ درسًا تفاعليًا من القسم الأول لهذا المستند، واشرحه ثم اطرح سؤالًا واحدًا وانتظر إجابتي."
                          : "Start an interactive lesson from the first section of this document. Explain it, ask me one question, and wait for my answer."
                      )
                    }
                  >
                    {t.workspace.startLesson}
                  </Button>
                )}
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`rounded-xl px-3.5 py-2.5 text-sm leading-6 ${
                  m.role === "user"
                    ? "ms-8 bg-brand text-white"
                    : "me-4 border border-line bg-subtle/40 text-ink"
                }`}
              >
                {m.role === "assistant" && (
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium">
                    {m.evidence_status === "grounded" ? (
                      <span className="inline-flex items-center gap-1 text-success">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {t.workspace.grounded}
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-warning">
                        <AlertCircle className="h-3.5 w-3.5" />
                        {t.workspace.abstention}
                      </span>
                    )}
                    {m.provider && <span className="text-ink-muted">· {m.provider}</span>}
                  </div>
                )}
                <div className="whitespace-pre-wrap">{m.content}</div>
                {m.citations && m.citations.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap gap-1.5 border-t border-line pt-2">
                    {m.citations.map((cit) => (
                      <button
                        key={cit.index}
                        type="button"
                        onClick={() => jumpToCitation(cit)}
                        title={cit.excerpt}
                        className="rounded-md bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand hover:underline cursor-pointer"
                      >
                        [{cit.index}] {cit.source_location}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Tutor quick actions + composer */}
          <div className="border-t border-line p-3 space-y-2">
            {mode === "tutor" && messages.length > 0 && (
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={sending}
                  onClick={() => sendMessage(locale === "ar" ? "أعطني تلميحًا دون كشف الإجابة." : "Give me a hint without revealing the answer.")}
                >
                  {t.workspace.requestHint}
                </Button>
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={sending}
                  onClick={() => sendMessage(locale === "ar" ? "لننتقل إلى القسم التالي." : "Let's move on to the next section.")}
                >
                  {t.workspace.nextSection}
                </Button>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="flex gap-2"
            >
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t.workspace.askPlaceholder}
                className="flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
              />
              <Button type="submit" loading={sending} aria-label={t.workspace.send}>
                <Send className="h-4 w-4" />
              </Button>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
