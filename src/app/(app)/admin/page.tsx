"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Shield, RefreshCw, AlertCircle } from "lucide-react";
import { useApp } from "@/components/layout/AppProviders";
import { Badge, Button } from "@/components/ui";
import { formatBytes, formatDate } from "@/lib/format";

type AdminTab = "overview" | "users" | "providers" | "quotas" | "jobs" | "tickets" | "audit";

export default function AdminDashboardPage() {
  const { t, locale } = useApp();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [error, setError] = useState<string | null>(null);

  const [overview, setOverview] = useState<{
    metrics: Record<string, number>;
    providers: Array<{ slug: string; display_name: string; is_enabled: boolean; priority: number; envKeyPresent: boolean }>;
  } | null>(null);
  const [users, setUsers] = useState<Array<{ id: string; email: string; full_name: string; account_status: string; created_at: string }>>([]);
  const [providers, setProviders] = useState<Array<{ id: string; slug: string; display_name: string; is_enabled: boolean; priority: number; env_key_name: string; envKeyConfigured: boolean }>>([]);
  const [quotas, setQuotas] = useState<Array<{ id: string; user_id: string | null; monthly_ai_requests: number; monthly_ai_tokens: number; max_storage_bytes: number; max_documents: number }>>([]);
  const [jobs, setJobs] = useState<Array<{ id: string; job_type: string; status: string; attempts: number; max_attempts: number; last_error: string | null; created_at: string }>>([]);
  const [tickets, setTickets] = useState<Array<{ id: string; subject: string; status: string; priority: string; category: string }>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; actor_role: string | null; action: string; target_type: string; target_id: string | null; outcome: string; created_at: string }>>([]);

  const loadTab = useCallback(async (activeTab: AdminTab) => {
    setError(null);
    const endpointMap: Record<AdminTab, string> = {
      overview: "/api/admin/overview",
      users: "/api/admin/users",
      providers: "/api/admin/providers",
      quotas: "/api/admin/quotas",
      jobs: "/api/admin/jobs",
      tickets: "/api/admin/tickets",
      audit: "/api/admin/audit",
    };
    const res = await fetch(endpointMap[activeTab]);
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      setError(j?.error?.message || "Access denied or unavailable.");
      return;
    }
    if (activeTab === "overview") setOverview(j);
    if (activeTab === "users") setUsers(j.users || []);
    if (activeTab === "providers") setProviders(j.providers || []);
    if (activeTab === "quotas") setQuotas(j.quotas || []);
    if (activeTab === "jobs") setJobs(j.jobs || []);
    if (activeTab === "tickets") setTickets(j.tickets || []);
    if (activeTab === "audit") setAuditLogs(j.logs || []);
  }, []);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) void loadTab(tab);
    });
    return () => {
      active = false;
    };
  }, [tab, loadTab]);

  async function toggleUserBan(userId: string, currentStatus: string) {
    const next = currentStatus === "banned" ? "active" : "banned";
    await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ user_id: userId, account_status: next }),
    });
    await loadTab("users");
  }

  async function toggleProvider(id: string, isEnabled: boolean) {
    await fetch("/api/admin/providers", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, is_enabled: !isEnabled }),
    });
    await loadTab("providers");
  }

  async function retryJob(jobId: string) {
    await fetch("/api/admin/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ job_id: jobId }),
    });
    await loadTab("jobs");
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-soft text-brand">
          <Shield className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-ink">{t.admin.title}</h1>
          <p className="text-xs text-ink-secondary">{t.admin.subtitle}</p>
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-line pb-3">
        {(["overview", "users", "providers", "quotas", "jobs", "tickets", "audit"] as AdminTab[]).map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => setTab(item)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
              tab === item ? "bg-brand text-white" : "bg-surface text-ink-secondary hover:bg-subtle"
            }`}
          >
            {t.admin.tabs[item]}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-xs text-danger">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {tab === "overview" && overview && (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="card-surface p-5">
            <p className="text-xs text-ink-muted">Users</p>
            <p className="mt-1 text-2xl font-bold">{overview.metrics.userCount}</p>
          </div>
          <div className="card-surface p-5">
            <p className="text-xs text-ink-muted">Documents</p>
            <p className="mt-1 text-2xl font-bold">{overview.metrics.docCount}</p>
          </div>
          <div className="card-surface p-5">
            <p className="text-xs text-ink-muted">Storage</p>
            <p className="mt-1 text-2xl font-bold">{formatBytes(overview.metrics.totalStorageBytes, locale)}</p>
          </div>
          <div className="card-surface p-5">
            <p className="text-xs text-ink-muted">Failed Jobs</p>
            <p className="mt-1 text-2xl font-bold text-danger">{overview.metrics.failedJobsCount}</p>
          </div>
        </div>
      )}

      {tab === "users" && (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="border-b border-line bg-subtle/50">
              <tr>
                <th className="px-4 py-3 text-start">Email</th>
                <th className="px-4 py-3 text-start">Name</th>
                <th className="px-4 py-3 text-start">Status</th>
                <th className="px-4 py-3 text-start">Created</th>
                <th className="px-4 py-3 text-end">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="px-4 py-3 font-medium">{u.email}</td>
                  <td className="px-4 py-3">{u.full_name}</td>
                  <td className="px-4 py-3">
                    <Badge tone={u.account_status === "active" ? "success" : "danger"}>{u.account_status}</Badge>
                  </td>
                  <td className="px-4 py-3 text-ink-muted">{formatDate(u.created_at, locale)}</td>
                  <td className="px-4 py-3 text-end">
                    <Button size="sm" variant="secondary" onClick={() => toggleUserBan(u.id, u.account_status)}>
                      {u.account_status === "banned" ? "Unban" : "Ban"}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "providers" && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {providers.map((p) => (
            <div key={p.id} className="card-surface flex items-center justify-between gap-4 p-5">
              <div>
                <h3 className="text-sm font-semibold text-ink">{p.display_name}</h3>
                <p className="text-xs text-ink-muted">
                  Priority: {p.priority} · Env: <code>{p.env_key_name}</code>
                </p>
                <div className="mt-2 flex gap-2">
                  <Badge tone={p.envKeyConfigured ? "success" : "warning"}>
                    {p.envKeyConfigured ? "Server key set" : "Key missing"}
                  </Badge>
                  <Badge tone={p.is_enabled ? "brand" : "neutral"}>
                    {p.is_enabled ? "Enabled" : "Disabled"}
                  </Badge>
                </div>
              </div>
              <Button size="sm" variant="secondary" onClick={() => toggleProvider(p.id, p.is_enabled)}>
                {p.is_enabled ? "Disable" : "Enable"}
              </Button>
            </div>
          ))}
        </div>
      )}

      {tab === "quotas" && (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="border-b border-line bg-subtle/50">
              <tr>
                <th className="px-4 py-3 text-start">Scope</th>
                <th className="px-4 py-3 text-start">AI Req/Mo</th>
                <th className="px-4 py-3 text-start">Tokens/Mo</th>
                <th className="px-4 py-3 text-start">Storage</th>
                <th className="px-4 py-3 text-start">Max Docs</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {quotas.map((q) => (
                <tr key={q.id}>
                  <td className="px-4 py-3 font-medium">{q.user_id || "Global Default"}</td>
                  <td className="px-4 py-3">{q.monthly_ai_requests}</td>
                  <td className="px-4 py-3">{q.monthly_ai_tokens}</td>
                  <td className="px-4 py-3">{formatBytes(q.max_storage_bytes, locale)}</td>
                  <td className="px-4 py-3">{q.max_documents}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "jobs" && (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="border-b border-line bg-subtle/50">
              <tr>
                <th className="px-4 py-3 text-start">Type</th>
                <th className="px-4 py-3 text-start">Status</th>
                <th className="px-4 py-3 text-start">Attempts</th>
                <th className="px-4 py-3 text-start">Error</th>
                <th className="px-4 py-3 text-end">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {jobs.map((job) => (
                <tr key={job.id}>
                  <td className="px-4 py-3 font-medium">{job.job_type}</td>
                  <td className="px-4 py-3">
                    <Badge tone={job.status === "completed" ? "success" : job.status === "dead_letter" ? "danger" : "warning"}>
                      {job.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    {job.attempts}/{job.max_attempts}
                  </td>
                  <td className="px-4 py-3 max-w-xs truncate text-ink-muted">{job.last_error || "—"}</td>
                  <td className="px-4 py-3 text-end">
                    {(job.status === "failed" || job.status === "dead_letter") && (
                      <Button size="sm" variant="secondary" onClick={() => retryJob(job.id)}>
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Retry</span>
                      </Button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "tickets" && (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="border-b border-line bg-subtle/50">
              <tr>
                <th className="px-4 py-3 text-start">Subject</th>
                <th className="px-4 py-3 text-start">Category</th>
                <th className="px-4 py-3 text-start">Priority</th>
                <th className="px-4 py-3 text-start">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {tickets.map((tk) => (
                <tr key={tk.id}>
                  <td className="px-4 py-3 font-medium">{tk.subject}</td>
                  <td className="px-4 py-3">{tk.category}</td>
                  <td className="px-4 py-3">{tk.priority}</td>
                  <td className="px-4 py-3">
                    <Badge tone={tk.status === "resolved" ? "success" : "brand"}>{tk.status}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === "audit" && (
        <div className="card-surface overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead className="border-b border-line bg-subtle/50">
              <tr>
                <th className="px-4 py-3 text-start">Time</th>
                <th className="px-4 py-3 text-start">Role</th>
                <th className="px-4 py-3 text-start">Action</th>
                <th className="px-4 py-3 text-start">Target</th>
                <th className="px-4 py-3 text-start">Outcome</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {auditLogs.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3 text-ink-muted">{formatDate(l.created_at, locale)}</td>
                  <td className="px-4 py-3">{l.actor_role || "system"}</td>
                  <td className="px-4 py-3 font-mono">{l.action}</td>
                  <td className="px-4 py-3">{l.target_type}</td>
                  <td className="px-4 py-3">
                    <Badge tone={l.outcome === "success" ? "success" : "danger"}>{l.outcome}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
