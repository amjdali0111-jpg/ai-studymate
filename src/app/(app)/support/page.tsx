"use client";

import React, { useCallback, useEffect, useState } from "react";
import { LifeBuoy, Send, AlertCircle } from "lucide-react";
import { useApp } from "@/components/layout/AppProviders";
import { Badge, Button, EmptyState, Input, Textarea } from "@/components/ui";
import { formatDate } from "@/lib/format";

interface TicketItem {
  id: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  created_at: string;
  support_messages: Array<{ id: string; body: string; created_at: string }>;
}

export default function SupportPage() {
  const { t, locale } = useApp();
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("general");
  const [priority, setPriority] = useState("normal");
  const [message, setMessage] = useState("");
  const [replyByTicket, setReplyByTicket] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/support/tickets");
      if (res.ok) {
        const j = await res.json();
        setTickets(j.tickets || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void load();
    });
    return () => {
      active = false;
    };
  }, [load]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch("/api/support/tickets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ subject, category, priority, message }),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(j?.error?.message || "Failed to submit ticket.");
      return;
    }
    setSubject("");
    setMessage("");
    await load();
  }

  async function handleReply(ticketId: string) {
    const body = replyByTicket[ticketId]?.trim();
    if (!body) return;
    const res = await fetch(`/api/support/tickets/${ticketId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body }),
    });
    if (res.ok) {
      setReplyByTicket((prev) => ({ ...prev, [ticketId]: "" }));
      await load();
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">{t.support.title}</h1>
        <p className="mt-1 text-sm text-ink-secondary">{t.support.subtitle}</p>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="card-surface space-y-4 p-5">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Input
            id="ticket-subject"
            label={t.support.subject}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            required
          />
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink">{t.support.category}</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
            >
              {["general", "documents", "ai", "quizzes", "privacy", "bug", "feature"].map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-ink">{t.support.priority}</label>
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
              className="w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink"
            >
              {["low", "normal", "high", "urgent"].map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
        </div>
        <Textarea
          id="ticket-message"
          rows={3}
          label={t.support.message}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          required
        />
        <Button type="submit">
          <Send className="h-4 w-4" />
          <span>{t.support.newTicket}</span>
        </Button>
      </form>

      {loading ? (
        <div className="py-12 text-center text-sm text-ink-muted">{t.common.loading}</div>
      ) : tickets.length === 0 ? (
        <EmptyState
          icon={<LifeBuoy className="h-6 w-6" />}
          title={t.support.empty}
          description={t.support.subtitle}
        />
      ) : (
        <div className="space-y-4">
          {tickets.map((tk) => (
            <article key={tk.id} className="card-surface space-y-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-ink">{tk.subject}</h3>
                <div className="flex items-center gap-2">
                  <Badge tone="neutral">{tk.category}</Badge>
                  <Badge tone={tk.status === "resolved" ? "success" : "brand"}>{tk.status}</Badge>
                </div>
              </div>
              <div className="space-y-2 border-t border-line pt-3">
                {(tk.support_messages || []).map((m) => (
                  <div key={m.id} className="rounded-lg bg-subtle/60 px-3 py-2 text-xs text-ink">
                    <p>{m.body}</p>
                    <span className="mt-1 block text-[10px] text-ink-muted">
                      {formatDate(m.created_at, locale)}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  value={replyByTicket[tk.id] || ""}
                  onChange={(e) => setReplyByTicket((prev) => ({ ...prev, [tk.id]: e.target.value }))}
                  placeholder={t.support.sendReply}
                  className="flex-1 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs text-ink"
                />
                <Button size="sm" variant="secondary" onClick={() => handleReply(tk.id)}>
                  {t.support.sendReply}
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
