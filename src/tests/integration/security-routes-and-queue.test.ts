import { describe, expect, it, vi, beforeEach } from "vitest";
import fs from "fs";
import path from "path";
import { QuotaExceededError, UnauthorizedError } from "@/lib/security/errors";

// Hoisted mocks for route, quota, and queue tests
const mockState = vi.hoisted(() => ({
  userId: "11111111-1111-1111-1111-111111111111",
  quotaExceeded: false,
  claimedJobs: [] as Array<{ id: string; job_type: string; user_id: string; payload: Record<string, unknown>; attempts: number; max_attempts: number }>,
  jobUpdates: [] as Array<{ id: string; data: Record<string, unknown> }>,
  rpcCalls: [] as Array<{ fn: string; params: Record<string, unknown> }>,
}));

vi.mock("@/lib/security/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/security/auth")>();
  return {
    ...actual,
    requireUser: vi.fn(async () => {
      if (!mockState.userId) throw new UnauthorizedError();
      return {
        userId: mockState.userId,
        email: "learner@example.com",
        supabase: {
          from: () => ({
            select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }), order: () => ({ limit: async () => ({ data: [] }) }) }) }) }),
            insert: () => ({ select: () => ({ single: async () => ({ data: { id: "conv-1" }, error: null }) }) }),
          }),
        },
      };
    }),
    enforceRateLimitAsync: vi.fn(async () => {}),
  };
});

vi.mock("@/lib/quotas/service", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/quotas/service")>();
  return {
    ...actual,
    enforceAiQuota: vi.fn(async () => {
      if (mockState.quotaExceeded) {
        throw new QuotaExceededError("Monthly AI request quota (150) has been reached.");
      }
      return {} as never;
    }),
  };
});

vi.mock("@/lib/supabase/admin", () => ({
  createSupabaseAdminClient: () => ({
    rpc: vi.fn(async (fn: string, params: Record<string, unknown>) => {
      mockState.rpcCalls.push({ fn, params });
      if (fn === "claim_next_background_job") {
        const next = mockState.claimedJobs.shift();
        return { data: next ? [next] : [], error: null };
      }
      return { data: [], error: null };
    }),
    from: () => ({
      update: (data: Record<string, unknown>) => ({
        eq: (_col: string, id: string) => {
          mockState.jobUpdates.push({ id, data });
          return Promise.resolve({ error: null });
        },
      }),
      select: () => ({
        eq: () => ({
          lte: async () => ({ count: 0 }),
        }),
      }),
    }),
  }),
}));

vi.mock("@/lib/documents/pipeline", () => ({
  processDocumentPipeline: vi.fn(async () => ({
    pagesCount: 1,
    chunksCount: 2,
    embeddingsCount: 2,
    detectedLanguage: "en",
  })),
}));

import { POST as chatPost } from "@/app/api/chat/route";
import { processQueuedJobs } from "@/lib/jobs/queue";
import { retrieveUserEvidence } from "@/lib/rag/retriever";

describe("Security & Route Verification (M2 / C1)", () => {
  beforeEach(() => {
    mockState.userId = "11111111-1111-1111-1111-111111111111";
    mockState.quotaExceeded = false;
    mockState.claimedJobs = [];
    mockState.jobUpdates = [];
    mockState.rpcCalls = [];
  });

  it("verifies retrieval RPCs revoke execute from authenticated and grant only to service_role", () => {
    const m3 = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/0003_functions_and_rag.sql"),
      "utf-8"
    );
    const m4 = fs.readFileSync(
      path.resolve(process.cwd(), "supabase/migrations/0004_security_and_rate_limits.sql"),
      "utf-8"
    );

    for (const sql of [m3, m4]) {
      expect(sql).toMatch(/revoke execute on function public\.match_document_chunks[\s\S]*from public, anon, authenticated/i);
      expect(sql).toMatch(/revoke execute on function public\.search_document_chunks_fts[\s\S]*from public, anon, authenticated/i);
      expect(sql).toMatch(/grant execute on function public\.match_document_chunks[\s\S]*to service_role/i);
      expect(sql).toMatch(/grant execute on function public\.search_document_chunks_fts[\s\S]*to service_role/i);
    }
  });

  it("passes caller userId strictly to search_document_chunks_fts in retriever", async () => {
    await retrieveUserEvidence({
      userId: "user-abc",
      query: "mitochondria",
      mode: "keyword",
    });

    const ftsCall = mockState.rpcCalls.find((c) => c.fn === "search_document_chunks_fts");
    expect(ftsCall).toBeDefined();
    expect(ftsCall?.params.p_user_id).toBe("user-abc");
  });

  it("returns 429 QUOTA_EXCEEDED from /api/chat when monthly AI quota is exhausted", async () => {
    mockState.quotaExceeded = true;
    const req = new Request("http://localhost:3000/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "Explain ATP" }),
    });

    const res = await chatPost(req);
    expect(res.status).toBe(429);
    const json = await res.json();
    expect(json.error.code).toBe("QUOTA_EXCEEDED");
  });

  it("claims and processes each background job once per worker", async () => {
    mockState.claimedJobs = [
      {
        id: "job-1",
        job_type: "process_document",
        user_id: "user-1",
        payload: { document_id: "doc-1", user_id: "user-1" },
        attempts: 1,
        max_attempts: 3,
      },
    ];

    const summary = await processQueuedJobs("worker-test-1", 3);
    expect(summary.claimed).toBe(1);
    expect(summary.completed).toBe(1);
    expect(summary.failed).toBe(0);
    expect(mockState.jobUpdates.some((u) => u.id === "job-1" && u.data.status === "completed")).toBe(true);
  });
});
