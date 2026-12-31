import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { runEmbedWithFallback } from "@/lib/ai/orchestrator";
import { MIN_EVIDENCE_SCORE, type EvidenceChunk } from "@/lib/ai/grounding";

interface RpcMatchRow {
  chunk_id: string;
  document_id: string;
  document_title: string;
  content: string;
  page_number: number | null;
  slide_number: number | null;
  timestamp_start_sec: number | null;
  timestamp_end_sec: number | null;
  section_heading: string | null;
  source_location: string;
  similarity?: number;
  rank?: number;
}

/**
 * Reciprocal Rank Fusion merges semantic vector hits with keyword FTS hits
 * so both exact terminology (codes, Arabic roots, formulas) and conceptual
 * cross-language questions rank accurately.
 */
export function fuseRankings(
  vectorHits: EvidenceChunk[],
  keywordHits: EvidenceChunk[],
  k = 60,
  limit = 8
): EvidenceChunk[] {
  const scores = new Map<string, { chunk: EvidenceChunk; rrf: number; maxRaw: number }>();

  vectorHits.forEach((hit, idx) => {
    const existing = scores.get(hit.chunkId);
    const contrib = 1.2 / (k + idx + 1);
    if (existing) {
      existing.rrf += contrib;
      existing.maxRaw = Math.max(existing.maxRaw, hit.score);
    } else {
      scores.set(hit.chunkId, { chunk: hit, rrf: contrib, maxRaw: hit.score });
    }
  });

  keywordHits.forEach((hit, idx) => {
    const existing = scores.get(hit.chunkId);
    const contrib = 1.0 / (k + idx + 1);
    if (existing) {
      existing.rrf += contrib;
      existing.maxRaw = Math.max(existing.maxRaw, hit.score);
    } else {
      scores.set(hit.chunkId, { chunk: hit, rrf: contrib, maxRaw: hit.score });
    }
  });

  return [...scores.values()]
    .sort((a, b) => b.rrf - a.rrf)
    .slice(0, limit)
    .map((entry) => ({
      ...entry.chunk,
      // Keep the best normalized evidence score for abstention thresholding
      score: Math.min(1, Math.max(entry.maxRaw, entry.rrf * 25)),
    }));
}

function mapRpcRow(row: RpcMatchRow, score: number): EvidenceChunk {
  return {
    chunkId: row.chunk_id,
    documentId: row.document_id,
    documentTitle: row.document_title,
    content: row.content,
    pageNumber: row.page_number,
    slideNumber: row.slide_number,
    timestampStartSec: row.timestamp_start_sec,
    timestampEndSec: row.timestamp_end_sec,
    sectionHeading: row.section_heading,
    sourceLocation: row.source_location || "Document",
    score,
  };
}

/**
 * Strictly user-scoped hybrid retrieval (pgvector semantic + Postgres FTS).
 */
export async function retrieveUserEvidence(opts: {
  userId: string;
  query: string;
  documentIds?: string[];
  matchCount?: number;
  mode?: "hybrid" | "keyword" | "semantic";
}): Promise<EvidenceChunk[]> {
  const admin = createSupabaseAdminClient();
  const limit = opts.matchCount ?? 8;
  const mode = opts.mode ?? "hybrid";

  let vectorHits: EvidenceChunk[] = [];
  let keywordHits: EvidenceChunk[] = [];

  if (mode === "hybrid" || mode === "semantic") {
    try {
      const emb = await runEmbedWithFallback([opts.query], { userId: opts.userId, dimensions: 768 });
      const queryVector = emb.vectors[0];
      if (queryVector?.length === 768) {
        const { data } = await admin.rpc("match_document_chunks", {
          p_user_id: opts.userId,
          p_query_embedding: queryVector,
          p_document_ids: opts.documentIds?.length ? opts.documentIds : null,
          p_match_count: limit,
          p_similarity_threshold: MIN_EVIDENCE_SCORE,
        });
        vectorHits = ((data || []) as RpcMatchRow[]).map((r) => mapRpcRow(r, Number(r.similarity || 0)));
      }
    } catch {
      // Embedding provider unavailable; fall back to FTS keyword search cleanly
    }
  }

  if (mode === "hybrid" || mode === "keyword" || vectorHits.length === 0) {
    const { data } = await admin.rpc("search_document_chunks_fts", {
      p_user_id: opts.userId,
      p_query_text: opts.query,
      p_document_ids: opts.documentIds?.length ? opts.documentIds : null,
      p_match_count: limit,
    });
    const rows = (data || []) as RpcMatchRow[];
    const maxRank = Math.max(0.001, ...rows.map((r) => Number(r.rank || 0)));
    keywordHits = rows.map((r) => mapRpcRow(r, Math.min(0.95, Number(r.rank || 0) / maxRank)));
  }

  // Last-resort safe ILIKE fallback for single short Arabic/English terms when websearch_to_tsquery misses
  if (vectorHits.length === 0 && keywordHits.length === 0 && opts.documentIds?.length) {
    const tokens = opts.query
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((t) => t.length >= 3)
      .slice(0, 4);

    if (tokens.length > 0) {
      const { data: fallbackChunks } = await admin
        .from("document_chunks")
        .select(
          "id, document_id, content, page_number, slide_number, timestamp_start_sec, timestamp_end_sec, section_heading, source_location, documents!inner(title, status, user_id)"
        )
        .eq("user_id", opts.userId)
        .in("document_id", opts.documentIds)
        .eq("documents.user_id", opts.userId)
        .eq("documents.status", "ready")
        .ilike("content", `%${tokens[0]}%`)
        .limit(limit);

      keywordHits = (fallbackChunks || []).map((c) => {
        const docJoin = c.documents as unknown as { title?: string } | Array<{ title?: string }>;
        const title = Array.isArray(docJoin) ? docJoin[0]?.title : docJoin?.title;
        return {
          chunkId: c.id,
          documentId: c.document_id,
          documentTitle: title || "Document",
          content: c.content,
          pageNumber: c.page_number,
          slideNumber: c.slide_number,
          timestampStartSec: c.timestamp_start_sec,
          timestampEndSec: c.timestamp_end_sec,
          sectionHeading: c.section_heading,
          sourceLocation: c.source_location || "Document",
          score: 0.45,
        };
      });
    }
  }

  if (mode === "keyword") return keywordHits.slice(0, limit);
  if (mode === "semantic" && vectorHits.length > 0) return vectorHits.slice(0, limit);
  return fuseRankings(vectorHits, keywordHits, 60, limit);
}
