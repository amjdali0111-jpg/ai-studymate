"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Search as SearchIcon, FileText, Folder, Sparkles } from "lucide-react";
import { useApp } from "@/components/layout/AppProviders";
import { Badge, Button, EmptyState } from "@/components/ui";

interface SearchExcerpt {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  content: string;
  pageNumber?: number | null;
  slideNumber?: number | null;
  sourceLocation: string;
}

export default function SearchPage() {
  const { t } = useApp();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"basic" | "semantic">("semantic");
  const [loading, setLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [docs, setDocs] = useState<Array<{ id: string; title: string; file_extension: string }>>([]);
  const [folders, setFolders] = useState<Array<{ id: string; name: string }>>([]);
  const [excerpts, setExcerpts] = useState<SearchExcerpt[]>([]);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim().length < 2) return;
    setLoading(true);
    setHasSearched(true);
    try {
      const res = await fetch(`/api/search?mode=${mode}&q=${encodeURIComponent(query.trim())}`);
      if (res.ok) {
        const j = await res.json();
        setDocs(j.documents || []);
        setFolders(j.folders || []);
        setExcerpts(j.excerpts || []);
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-ink">{t.search.title}</h1>
        <p className="mt-1 text-sm text-ink-secondary">{t.search.subtitle}</p>
      </div>

      <form onSubmit={handleSearch} className="card-surface space-y-3 p-4">
        <div className="inline-flex rounded-lg border border-line bg-subtle/50 p-0.5 text-xs">
          <button
            type="button"
            onClick={() => setMode("basic")}
            className={`rounded-md px-3 py-1.5 font-medium cursor-pointer ${
              mode === "basic" ? "bg-brand text-white" : "text-ink-secondary"
            }`}
          >
            {t.search.basicMode}
          </button>
          <button
            type="button"
            onClick={() => setMode("semantic")}
            className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 font-medium cursor-pointer ${
              mode === "semantic" ? "bg-brand text-white" : "text-ink-secondary"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>{t.search.semanticMode}</span>
          </button>
        </div>

        <div className="flex gap-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.search.placeholder}
            className="flex-1 rounded-lg border border-line bg-surface px-3.5 py-2.5 text-sm text-ink focus:border-brand focus:outline-none"
          />
          <Button type="submit" loading={loading}>
            <SearchIcon className="h-4 w-4" />
            <span>{t.search.searchBtn}</span>
          </Button>
        </div>
      </form>

      {hasSearched && docs.length === 0 && folders.length === 0 && excerpts.length === 0 && !loading && (
        <EmptyState
          icon={<SearchIcon className="h-6 w-6" />}
          title={t.common.noResults}
          description={t.search.subtitle}
        />
      )}

      {(docs.length > 0 || folders.length > 0) && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {folders.map((f) => (
            <div key={f.id} className="card-surface flex items-center gap-2.5 p-4 text-sm font-medium text-ink">
              <Folder className="h-4 w-4 text-amber" />
              <span>{f.name}</span>
            </div>
          ))}
          {docs.map((d) => (
            <Link key={d.id} href={`/workspace/${d.id}`} className="card-surface flex items-center justify-between p-4 hover:border-brand">
              <span className="flex items-center gap-2 min-w-0 text-sm font-medium text-ink">
                <FileText className="h-4 w-4 text-brand shrink-0" />
                <span className="truncate">{d.title}</span>
              </span>
              <Badge tone="neutral">{d.file_extension.toUpperCase()}</Badge>
            </Link>
          ))}
        </div>
      )}

      {excerpts.length > 0 && (
        <div className="space-y-3">
          {excerpts.map((ex) => (
            <article key={ex.chunkId} className="card-surface p-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-ink">{ex.documentTitle}</span>
                <div className="flex items-center gap-2">
                  <Badge tone="brand">{ex.sourceLocation}</Badge>
                  <Link
                    href={`/workspace/${ex.documentId}${ex.pageNumber ? `?page=${ex.pageNumber}` : ex.slideNumber ? `?page=${ex.slideNumber}` : ""}`}
                    className="text-xs font-medium text-brand hover:underline"
                  >
                    {t.search.openSource}
                  </Link>
                </div>
              </div>
              <p className="text-sm leading-6 text-ink-secondary">{ex.content}</p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
