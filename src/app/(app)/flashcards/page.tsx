"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Layers, Plus, Sparkles, Trash2, RotateCcw, AlertCircle } from "lucide-react";
import { useApp } from "@/components/layout/AppProviders";
import { Badge, Button, EmptyState, Input, Textarea } from "@/components/ui";
import { formatDate } from "@/lib/format";

interface Deck {
  id: string;
  title: string;
  topic: string;
  document_id: string | null;
}

interface Flashcard {
  id: string;
  deck_id: string;
  front: string;
  back: string;
  topic: string;
  difficulty: string;
  status: string;
  interval_days: number;
  ease_factor: number;
  due_at: string;
  source_citation?: { source_location?: string };
}

export default function FlashcardsPage() {
  const { t, locale } = useApp();
  const searchParams = useSearchParams();

  const [decks, setDecks] = useState<Deck[]>([]);
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [docs, setDocs] = useState<Array<{ id: string; title: string; status: string }>>([]);
  const [selectedDeckId, setSelectedDeckId] = useState<string>("all");
  const [reviewQueue, setReviewQueue] = useState<Flashcard[] | null>(null);
  const [showBack, setShowBack] = useState(false);

  const [newDeckTitle, setNewDeckTitle] = useState("");
  const [cardFront, setCardFront] = useState("");
  const [cardBack, setCardBack] = useState("");
  const [genDocId, setGenDocId] = useState(searchParams.get("document_id") || "");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [fRes, dRes] = await Promise.all([fetch("/api/flashcards"), fetch("/api/documents")]);
      if (fRes.ok) {
        const j = await fRes.json();
        setDecks(j.decks || []);
        setCards(j.cards || []);
      }
      if (dRes.ok) {
        const d = await dRes.json();
        const ready = (d.documents || []).filter((x: { status: string }) => x.status === "ready");
        setDocs(ready);
        if (!genDocId && ready.length > 0) setGenDocId(ready[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setLoading(false);
    }
  }, [genDocId, t.common.error]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [load]);

  const nowIso = new Date().toISOString();
  const visibleCards = selectedDeckId === "all" ? cards : cards.filter((c) => c.deck_id === selectedDeckId);
  const dueCards = visibleCards.filter((c) => c.due_at <= nowIso);

  async function handleCreateDeck(e: React.FormEvent) {
    e.preventDefault();
    if (!newDeckTitle.trim()) return;
    const res = await fetch("/api/flashcards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ kind: "deck", title: newDeckTitle.trim(), language: locale }),
    });
    if (res.ok) {
      setNewDeckTitle("");
      await load();
    }
  }

  async function handleAddCard(e: React.FormEvent) {
    e.preventDefault();
    const deckId = selectedDeckId !== "all" ? selectedDeckId : decks[0]?.id;
    if (!deckId) {
      setError("Create a deck first.");
      return;
    }
    const res = await fetch("/api/flashcards", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deck_id: deckId, front: cardFront.trim(), back: cardBack.trim() }),
    });
    if (res.ok) {
      setCardFront("");
      setCardBack("");
      await load();
    }
  }

  async function handleGenerate() {
    if (!genDocId) return;
    setGenerating(true);
    setError(null);
    try {
      const res = await fetch("/api/flashcards/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ document_id: genDocId, count: 8, language: locale }),
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j?.error?.message || "Generation failed.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setGenerating(false);
    }
  }

  async function handleRate(cardId: string, rating: 1 | 2 | 3 | 4) {
    const res = await fetch("/api/flashcards/review", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ flashcard_id: cardId, rating }),
    });
    if (!res.ok) return;
    setShowBack(false);
    setReviewQueue((prev) => (prev ? prev.slice(1) : null));
    await load();
  }

  async function handleDeleteCard(id: string) {
    await fetch(`/api/flashcards/${id}`, { method: "DELETE" });
    setCards((prev) => prev.filter((c) => c.id !== id));
  }

  if (reviewQueue && reviewQueue.length > 0) {
    const current = reviewQueue[0];
    return (
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="flex items-center justify-between">
          <Badge tone="brand">
            {reviewQueue.length} {t.flashcards.dueNow}
          </Badge>
          <Button variant="ghost" size="sm" onClick={() => setReviewQueue(null)}>
            {t.common.close}
          </Button>
        </div>

        <div className="card-surface flex min-h-[280px] flex-col justify-between p-8 text-center">
          <div className="text-xs text-ink-muted">
            {current.topic}
            {current.source_citation?.source_location ? ` · ${current.source_citation.source_location}` : ""}
          </div>
          <div className="my-6 space-y-4">
            <h2 className="text-xl font-semibold text-ink">{current.front}</h2>
            {showBack && (
              <div className="border-t border-line pt-4 text-sm leading-7 text-ink-secondary">
                {current.back}
              </div>
            )}
          </div>
          {!showBack ? (
            <Button size="lg" onClick={() => setShowBack(true)} className="mx-auto">
              <RotateCcw className="h-4 w-4" />
              <span>{t.flashcards.showAnswer}</span>
            </Button>
          ) : (
            <div className="grid grid-cols-4 gap-2">
              {([1, 2, 3, 4] as const).map((r) => (
                <Button
                  key={r}
                  variant={r === 1 ? "danger" : r === 3 ? "primary" : "secondary"}
                  onClick={() => handleRate(current.id, r)}
                >
                  {t.flashcards.ratings[r]}
                </Button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{t.flashcards.title}</h1>
          <p className="mt-1 text-sm text-ink-secondary">{t.flashcards.subtitle}</p>
        </div>
        <Button
          disabled={dueCards.length === 0}
          onClick={() => {
            setShowBack(false);
            setReviewQueue([...dueCards]);
          }}
        >
          <Layers className="h-4 w-4" />
          <span>
            {t.flashcards.startReview} ({dueCards.length})
          </span>
        </Button>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Creation controls */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <form onSubmit={handleCreateDeck} className="card-surface space-y-3 p-4">
          <h2 className="text-sm font-semibold text-ink">{t.flashcards.newDeck}</h2>
          <Input
            id="deck-title"
            value={newDeckTitle}
            onChange={(e) => setNewDeckTitle(e.target.value)}
            placeholder="e.g., Microeconomics Terms"
            required
          />
          <Button type="submit" size="sm">
            <Plus className="h-3.5 w-3.5" />
            <span>{t.common.create}</span>
          </Button>
        </form>

        <div className="card-surface space-y-3 p-4">
          <h2 className="text-sm font-semibold text-ink">{t.flashcards.generateFromDoc}</h2>
          <select
            value={genDocId}
            onChange={(e) => setGenDocId(e.target.value)}
            className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
          >
            <option value="">Select ready document...</option>
            {docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
          <Button size="sm" onClick={handleGenerate} loading={generating} disabled={!genDocId}>
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t.flashcards.generateFromDoc}</span>
          </Button>
        </div>

        <form onSubmit={handleAddCard} className="card-surface space-y-2.5 p-4">
          <h2 className="text-sm font-semibold text-ink">{t.flashcards.newCard}</h2>
          <Input
            id="card-front"
            value={cardFront}
            onChange={(e) => setCardFront(e.target.value)}
            placeholder={t.flashcards.front}
            required
          />
          <Textarea
            id="card-back"
            rows={2}
            value={cardBack}
            onChange={(e) => setCardBack(e.target.value)}
            placeholder={t.flashcards.back}
            required
          />
          <Button type="submit" size="sm" variant="secondary">
            {t.common.create}
          </Button>
        </form>
      </div>

      {/* Deck filter strip */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSelectedDeckId("all")}
          className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
            selectedDeckId === "all" ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface text-ink-secondary"
          }`}
        >
          {t.common.all} ({cards.length})
        </button>
        {decks.map((d) => (
          <button
            key={d.id}
            type="button"
            onClick={() => setSelectedDeckId(d.id)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer ${
              selectedDeckId === d.id ? "border-brand bg-brand-soft text-brand" : "border-line bg-surface text-ink-secondary"
            }`}
          >
            {d.title}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-muted">{t.common.loading}</div>
      ) : visibleCards.length === 0 ? (
        <EmptyState
          icon={<Layers className="h-6 w-6" />}
          title={t.flashcards.emptyDeck}
          description={t.flashcards.subtitle}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {visibleCards.map((c) => (
            <article key={c.id} className="card-surface flex flex-col justify-between p-4">
              <div>
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <Badge tone={c.due_at <= nowIso ? "amber" : "success"}>{c.status}</Badge>
                  <span className="text-ink-muted">EF {Number(c.ease_factor).toFixed(2)} · {c.interval_days}d</span>
                </div>
                <p className="mt-2.5 text-sm font-semibold text-ink">{c.front}</p>
                <p className="mt-1.5 text-xs leading-5 text-ink-secondary">{c.back}</p>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-line pt-2 text-[11px] text-ink-muted">
                <span>Due {formatDate(c.due_at, locale)}</span>
                <button
                  type="button"
                  onClick={() => handleDeleteCard(c.id)}
                  className="text-ink-muted hover:text-danger cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
