"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Upload,
  FolderPlus,
  Folder,
  FileText,
  Grid2x2,
  List,
  Search,
  Trash2,
  Download,
  RefreshCw,
  ExternalLink,
  AlertCircle,
  CheckCircle2,
  Pencil,
} from "lucide-react";
import { useApp } from "@/components/layout/AppProviders";
import { Badge, Button, ConfirmDialog, EmptyState, Input } from "@/components/ui";
import { formatBytes, formatDate } from "@/lib/format";

interface DocItem {
  id: string;
  folder_id: string | null;
  title: string;
  original_filename: string;
  file_extension: string;
  file_size_bytes: number;
  status: "uploaded" | "queued" | "processing" | "ready" | "failed";
  error_message: string | null;
  page_count: number | null;
  word_count: number | null;
  created_at: string;
}

interface FolderItem {
  id: string;
  name: string;
}

export default function LibraryPage() {
  const { t, locale } = useApp();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [docs, setDocs] = useState<DocItem[]>([]);
  const [folders, setFolders] = useState<FolderItem[]>([]);
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [selectedFolder, setSelectedFolder] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [sortBy, setSortBy] = useState("newest");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<DocItem | null>(null);
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<FolderItem | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        folder_id: selectedFolder,
        type: typeFilter,
        sort: sortBy,
      });
      if (searchQuery.trim()) params.set("q", searchQuery.trim());

      const [docsRes, foldersRes] = await Promise.all([
        fetch(`/api/documents?${params.toString()}`),
        fetch("/api/folders"),
      ]);

      if (!docsRes.ok) {
        const j = await docsRes.json().catch(() => ({}));
        throw new Error(j?.error?.message || "Failed to load library.");
      }

      const docsJson = await docsRes.json();
      const foldersJson = foldersRes.ok ? await foldersRes.json() : { folders: [] };
      setDocs(docsJson.documents || []);
      setFolders(foldersJson.folders || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setLoading(false);
    }
  }, [selectedFolder, typeFilter, sortBy, searchQuery, t.common.error]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void fetchAll();
    });
    return () => {
      active = false;
    };
  }, [fetchAll]);

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setNotice(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (selectedFolder !== "all" && selectedFolder !== "unfiled") {
        fd.append("folder_id", selectedFolder);
      }
      const res = await fetch("/api/documents", { method: "POST", body: fd });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error?.message || "Upload failed.");
      setNotice(
        json?.document?.status === "ready"
          ? locale === "ar"
            ? "تم رفع الملف ومعالجته بنجاح."
            : "File uploaded and processed successfully."
          : locale === "ar"
          ? "تم رفع الملف وإضافته لقائمة المعالجة."
          : "File uploaded and queued for processing."
      );
      await fetchAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleCreateFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    try {
      const res = await fetch("/api/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newFolderName.trim() }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error?.message || "Failed to create folder.");
      setNewFolderName("");
      setNewFolderOpen(false);
      await fetchAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    }
  }

  async function handleRename(id: string) {
    if (!renameValue.trim()) return;
    try {
      const res = await fetch(`/api/documents/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title: renameValue.trim() }),
      });
      if (!res.ok) throw new Error("Rename failed.");
      setRenamingId(null);
      await fetchAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    }
  }

  async function handleDeleteDoc() {
    if (!deleteTarget) return;
    try {
      const res = await fetch(`/api/documents/${deleteTarget.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete failed.");
      setDeleteTarget(null);
      await fetchAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    }
  }

  async function handleDeleteFolder() {
    if (!deleteFolderTarget) return;
    try {
      const res = await fetch(`/api/folders/${deleteFolderTarget.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("Delete folder failed.");
      if (selectedFolder === deleteFolderTarget.id) setSelectedFolder("all");
      setDeleteFolderTarget(null);
      await fetchAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    }
  }

  async function handleDownload(id: string) {
    try {
      const res = await fetch(`/api/documents/${id}/download`);
      const json = await res.json();
      if (!res.ok || !json.signedUrl) throw new Error(json?.error?.message || "Download failed.");
      window.open(json.signedUrl, "_blank", "noopener,noreferrer");
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    }
  }

  async function handleRetry(id: string) {
    try {
      const res = await fetch(`/api/documents/${id}/process`, { method: "POST" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json?.error?.message || "Retry failed.");
      await fetchAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : t.common.error);
    }
  }

  const statusTone = (status: string): "success" | "warning" | "danger" | "neutral" => {
    if (status === "ready") return "success";
    if (status === "processing" || status === "queued") return "warning";
    if (status === "failed") return "danger";
    return "neutral";
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{t.library.title}</h1>
          <p className="mt-1 text-sm text-ink-secondary">{t.library.supportedFormats}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => setNewFolderOpen((v) => !v)}>
            <FolderPlus className="h-4 w-4" />
            <span>{t.library.newFolder}</span>
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.pptx,.txt,.jpg,.jpeg,.png,.mp3,.wav"
            onChange={handleUpload}
            className="hidden"
          />
          <Button onClick={() => fileInputRef.current?.click()} loading={uploading}>
            <Upload className="h-4 w-4" />
            <span>{t.library.uploadBtn}</span>
          </Button>
        </div>
      </div>

      {newFolderOpen && (
        <form onSubmit={handleCreateFolder} className="card-surface flex flex-wrap items-end gap-3 p-4">
          <div className="min-w-[200px] flex-1">
            <Input
              id="new-folder-name"
              label={t.library.folderName}
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              required
            />
          </div>
          <Button type="submit">{t.common.create}</Button>
          <Button type="button" variant="ghost" onClick={() => setNewFolderOpen(false)}>
            {t.common.cancel}
          </Button>
        </form>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger" role="alert">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-start gap-2 rounded-xl border border-success/30 bg-success-soft px-4 py-3 text-xs text-success">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Folder strip */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: "all", name: t.library.allFiles },
          { id: "unfiled", name: t.library.unfiled },
        ].map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setSelectedFolder(f.id)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              selectedFolder === f.id
                ? "border-brand bg-brand-soft text-brand"
                : "border-line bg-surface text-ink-secondary hover:bg-subtle"
            }`}
          >
            {f.name}
          </button>
        ))}
        {folders.map((folder) => (
          <div key={folder.id} className="inline-flex items-center rounded-lg border border-line bg-surface">
            <button
              type="button"
              onClick={() => setSelectedFolder(folder.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                selectedFolder === folder.id ? "text-brand" : "text-ink-secondary hover:text-ink"
              }`}
            >
              <Folder className="h-3.5 w-3.5" />
              <span>{folder.name}</span>
            </button>
            <button
              type="button"
              aria-label={`Delete folder ${folder.name}`}
              onClick={() => setDeleteFolderTarget(folder)}
              className="px-2 py-1.5 text-ink-muted hover:text-danger cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>

      {/* Toolbar */}
      <div className="card-surface flex flex-wrap items-center justify-between gap-3 p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={t.library.searchPlaceholder}
            className="w-full rounded-lg border border-line bg-surface py-1.5 ps-9 pe-3 text-sm text-ink focus:border-brand focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label={t.common.filter}
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
          >
            <option value="all">{t.library.allTypes}</option>
            {["pdf", "docx", "pptx", "txt", "png", "jpg", "mp3", "wav"].map((ext) => (
              <option key={ext} value={ext}>
                {ext.toUpperCase()}
              </option>
            ))}
          </select>
          <select
            aria-label={t.common.sort}
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-xs text-ink"
          >
            <option value="newest">{t.library.sortNewest}</option>
            <option value="oldest">{t.library.sortOldest}</option>
            <option value="name">{t.library.sortName}</option>
          </select>
          <div className="inline-flex rounded-lg border border-line p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              aria-label={t.library.gridView}
              className={`rounded-md p-1.5 cursor-pointer ${viewMode === "grid" ? "bg-brand text-white" : "text-ink-muted"}`}
            >
              <Grid2x2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              aria-label={t.library.listView}
              className={`rounded-md p-1.5 cursor-pointer ${viewMode === "list" ? "bg-brand text-white" : "text-ink-muted"}`}
            >
              <List className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Documents */}
      {loading ? (
        <div className="py-16 text-center text-sm text-ink-muted">{t.common.loading}</div>
      ) : docs.length === 0 ? (
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title={t.library.emptyTitle}
          description={t.library.emptyDesc}
          action={
            <Button onClick={() => fileInputRef.current?.click()}>
              <Upload className="h-4 w-4" />
              <span>{t.library.uploadBtn}</span>
            </Button>
          }
        />
      ) : viewMode === "grid" ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {docs.map((doc) => (
            <article key={doc.id} className="card-surface flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <Badge tone="neutral">{doc.file_extension.toUpperCase()}</Badge>
                  <Badge tone={statusTone(doc.status)}>{doc.status}</Badge>
                </div>
                {renamingId === doc.id ? (
                  <div className="mt-3 flex gap-1.5">
                    <input
                      value={renameValue}
                      onChange={(e) => setRenameValue(e.target.value)}
                      className="w-full rounded border border-line bg-surface px-2 py-1 text-xs"
                    />
                    <Button size="sm" onClick={() => handleRename(doc.id)}>
                      {t.common.save}
                    </Button>
                  </div>
                ) : (
                  <h3 className="mt-3 line-clamp-2 text-sm font-semibold text-ink">{doc.title}</h3>
                )}
                <p className="mt-1.5 text-xs text-ink-muted">
                  {formatBytes(doc.file_size_bytes, locale)} · {formatDate(doc.created_at, locale)}
                  {doc.page_count ? ` · ${doc.page_count} ${t.workspace.pageLabel}` : ""}
                </p>
                {doc.status === "failed" && doc.error_message && (
                  <p className="mt-2 rounded-lg bg-danger-soft p-2 text-[11px] text-danger">
                    {doc.error_message}
                  </p>
                )}
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
                <Link href={`/workspace/${doc.id}`}>
                  <Button size="sm">
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>{t.library.openWorkspace}</span>
                  </Button>
                </Link>
                <div className="flex items-center gap-1">
                  {doc.status === "failed" && (
                    <button
                      type="button"
                      onClick={() => handleRetry(doc.id)}
                      title={t.library.retryProcessing}
                      className="rounded-lg p-1.5 text-warning hover:bg-warning-soft cursor-pointer"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingId(doc.id);
                      setRenameValue(doc.title);
                    }}
                    title={t.common.rename}
                    className="rounded-lg p-1.5 text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(doc.id)}
                    title={t.common.download}
                    className="rounded-lg p-1.5 text-ink-muted hover:bg-subtle hover:text-ink cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(doc)}
                    title={t.common.delete}
                    className="rounded-lg p-1.5 text-ink-muted hover:bg-danger-soft hover:text-danger cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-start text-sm">
            <thead className="border-b border-line bg-subtle/50 text-xs text-ink-secondary">
              <tr>
                <th className="px-4 py-3 text-start font-medium">Title</th>
                <th className="px-4 py-3 text-start font-medium">Type</th>
                <th className="px-4 py-3 text-start font-medium">Size</th>
                <th className="px-4 py-3 text-start font-medium">{t.common.status}</th>
                <th className="px-4 py-3 text-end font-medium">{t.common.actions}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {docs.map((doc) => (
                <tr key={doc.id} className="hover:bg-subtle/30">
                  <td className="px-4 py-3 font-medium text-ink">
                    <Link href={`/workspace/${doc.id}`} className="hover:text-brand hover:underline">
                      {doc.title}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-xs text-ink-muted">{doc.file_extension.toUpperCase()}</td>
                  <td className="px-4 py-3 text-xs text-ink-muted">{formatBytes(doc.file_size_bytes, locale)}</td>
                  <td className="px-4 py-3">
                    <Badge tone={statusTone(doc.status)}>{doc.status}</Badge>
                  </td>
                  <td className="px-4 py-3 text-end">
                    <div className="inline-flex items-center gap-1">
                      <Link href={`/workspace/${doc.id}`}>
                        <Button size="sm" variant="secondary">
                          {t.common.open}
                        </Button>
                      </Link>
                      <button
                        type="button"
                        onClick={() => handleDownload(doc.id)}
                        className="rounded-lg p-1.5 text-ink-muted hover:text-ink cursor-pointer"
                      >
                        <Download className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(doc)}
                        className="rounded-lg p-1.5 text-ink-muted hover:text-danger cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={t.common.confirmDeleteTitle}
        description={`${t.common.confirmDeleteBody} (${deleteTarget?.title || ""})`}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        onConfirm={handleDeleteDoc}
        onCancel={() => setDeleteTarget(null)}
      />
      <ConfirmDialog
        open={Boolean(deleteFolderTarget)}
        title={t.common.confirmDeleteTitle}
        description={`${t.common.confirmDeleteBody} (${deleteFolderTarget?.name || ""})`}
        confirmLabel={t.common.delete}
        cancelLabel={t.common.cancel}
        onConfirm={handleDeleteFolder}
        onCancel={() => setDeleteFolderTarget(null)}
      />
    </div>
  );
}
