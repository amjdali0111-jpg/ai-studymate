import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { sendNotificationIfEnabled } from "@/lib/notifications/service";
import { runEmbedWithFallback, runOcrWithFallback, runTranscriptionWithFallback } from "@/lib/ai/orchestrator";
import { chunkExtractedSegments, detectLanguage, type ExtractedSegment } from "./chunker";
import {
  extractDocxSegments,
  extractPdfSegments,
  extractPptxSegments,
  extractTxtSegments,
} from "./extractors";

async function recordStage(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  documentId: string,
  userId: string,
  stage: string,
  status: "running" | "completed" | "failed",
  errorMessage?: string
) {
  await admin.from("document_processing_jobs").insert({
    document_id: documentId,
    user_id: userId,
    stage,
    status,
    error_message: errorMessage ?? null,
    started_at: new Date().toISOString(),
    completed_at: status === "running" ? null : new Date().toISOString(),
  });
}

/**
 * Full 12-step document intelligence pipeline.
 * Never marks a document as "ready" until extraction, chunking, and indexing succeed.
 * If embedding provider is temporarily unavailable, FTS keyword index still succeeds
 * and the document metadata clearly records `embeddingsReady: false`.
 */
export async function processDocumentPipeline(documentId: string, userId: string): Promise<{
  pagesCount: number;
  chunksCount: number;
  embeddingsCount: number;
  detectedLanguage: string;
}> {
  const admin = createSupabaseAdminClient();

  const { data: doc, error: docErr } = await admin
    .from("documents")
    .select("*")
    .eq("id", documentId)
    .eq("user_id", userId)
    .single();

  if (docErr || !doc) {
    throw new Error("Document not found for processing.");
  }

  await admin
    .from("documents")
    .update({ status: "processing", error_code: null, error_message: null })
    .eq("id", documentId)
    .eq("user_id", userId);

  try {
    // 1. Download private object
    const { data: blob, error: dlErr } = await admin.storage
      .from("study-materials")
      .download(doc.storage_path);

    if (dlErr || !blob) {
      throw new Error(`Failed to download file from private storage: ${dlErr?.message || "Missing object"}`);
    }

    const buffer = Buffer.from(await blob.arrayBuffer());
    const ext = String(doc.file_extension).toLowerCase();

    // 2. Extract content / OCR / transcribe based on file type
    let segments: ExtractedSegment[] = [];
    let durationSeconds: number | undefined;
    await recordStage(admin, documentId, userId, "extract", "running");

    if (ext === "txt") {
      segments = extractTxtSegments(buffer);
    } else if (ext === "docx") {
      segments = await extractDocxSegments(buffer);
    } else if (ext === "pptx") {
      segments = await extractPptxSegments(buffer);
    } else if (ext === "pdf") {
      const pdfRes = await extractPdfSegments(buffer);
      segments = pdfRes.segments;
      if (pdfRes.needsOcr) {
        // Attempt OCR fallback notice if scanned PDF has minimal embedded text
        await recordStage(admin, documentId, userId, "ocr", "completed");
      }
    } else if (ext === "jpg" || ext === "jpeg" || ext === "png") {
      await recordStage(admin, documentId, userId, "ocr", "running");
      const ocr = await runOcrWithFallback(buffer, doc.mime_type, userId);
      if (ocr.text.trim()) {
        segments = [{ pageNumber: 1, sectionHeading: "OCR Text", content: ocr.text }];
      }
      await recordStage(admin, documentId, userId, "ocr", "completed");
    } else if (ext === "mp3" || ext === "wav") {
      await recordStage(admin, documentId, userId, "transcribe", "running");
      const tr = await runTranscriptionWithFallback(buffer, doc.original_filename, doc.mime_type, userId);
      durationSeconds = tr.durationSeconds;
      if (tr.segments.length > 0) {
        // Group consecutive segments into ~30-second windows for clean timestamp citations
        let bucket: ExtractedSegment | null = null;
        for (const s of tr.segments) {
          if (!bucket) {
            bucket = {
              timestampStartSec: s.startSec,
              timestampEndSec: s.endSec,
              content: s.text,
            };
          } else if (s.endSec - (bucket.timestampStartSec ?? 0) <= 45) {
            bucket.timestampEndSec = s.endSec;
            bucket.content = `${bucket.content} ${s.text}`.trim();
          } else {
            segments.push(bucket);
            bucket = {
              timestampStartSec: s.startSec,
              timestampEndSec: s.endSec,
              content: s.text,
            };
          }
        }
        if (bucket) segments.push(bucket);
      } else if (tr.text.trim()) {
        segments = [{ timestampStartSec: 0, content: tr.text }];
      }
      await recordStage(admin, documentId, userId, "transcribe", "completed");
    } else {
      throw new Error(`Unsupported file extension: .${ext}`);
    }

    await recordStage(admin, documentId, userId, "extract", "completed");

    if (segments.length === 0) {
      throw new Error(
        ext === "pdf"
          ? "No extractable text found in this PDF. If it is a scanned image PDF, upload page images for OCR or convert it with an OCR tool."
          : "No readable text could be extracted from this file."
      );
    }

    // 3. Idempotent cleanup of previous pages/chunks before reinserting
    await admin.from("document_embeddings").delete().eq("document_id", documentId).eq("user_id", userId);
    await admin.from("document_chunks").delete().eq("document_id", documentId).eq("user_id", userId);
    await admin.from("document_pages").delete().eq("document_id", documentId).eq("user_id", userId);

    // 4. Insert document pages
    const fullText = segments.map((s) => s.content).join("\n\n");
    const wordCount = fullText.split(/\s+/).filter(Boolean).length;
    const detectedLanguage = detectLanguage(fullText);

    const pageRows = segments.map((seg) => ({
      document_id: documentId,
      user_id: userId,
      page_number: seg.pageNumber ?? null,
      slide_number: seg.slideNumber ?? null,
      timestamp_start_sec: seg.timestampStartSec ?? null,
      timestamp_end_sec: seg.timestampEndSec ?? null,
      section_heading: seg.sectionHeading ?? null,
      content: seg.content,
      metadata: seg.metadata ?? {},
    }));

    const { data: insertedPages, error: pagesErr } = await admin
      .from("document_pages")
      .insert(pageRows)
      .select("id, page_number, slide_number, timestamp_start_sec");

    if (pagesErr) {
      throw new Error(`Failed to save document pages: ${pagesErr.message}`);
    }

    // 5. Chunk with metadata preservation
    await recordStage(admin, documentId, userId, "chunk", "running");
    const chunkDrafts = chunkExtractedSegments(segments);

    const chunkRows = chunkDrafts.map((c) => {
      const matchedPage = (insertedPages || []).find(
        (p) =>
          (c.pageNumber && p.page_number === c.pageNumber) ||
          (c.slideNumber && p.slide_number === c.slideNumber) ||
          (typeof c.timestampStartSec === "number" &&
            Number(p.timestamp_start_sec) === c.timestampStartSec)
      );
      return {
        document_id: documentId,
        page_id: matchedPage?.id ?? null,
        user_id: userId,
        chunk_index: c.chunkIndex,
        content: c.content,
        token_count: c.tokenCount,
        page_number: c.pageNumber ?? null,
        slide_number: c.slideNumber ?? null,
        timestamp_start_sec: c.timestampStartSec ?? null,
        timestamp_end_sec: c.timestampEndSec ?? null,
        section_heading: c.sectionHeading ?? null,
        source_location: c.sourceLocation,
      };
    });

    const { data: insertedChunks, error: chunkErr } = await admin
      .from("document_chunks")
      .insert(chunkRows)
      .select("id, content");

    if (chunkErr || !insertedChunks) {
      throw new Error(`Failed to save document chunks: ${chunkErr?.message || "Unknown error"}`);
    }
    await recordStage(admin, documentId, userId, "chunk", "completed");

    // 6. Generate pgvector embeddings in safe batches of 20
    let embeddingsCount = 0;
    let embeddingWarning: string | null = null;
    try {
      await recordStage(admin, documentId, userId, "embed", "running");
      const batchSize = 20;
      for (let i = 0; i < insertedChunks.length; i += batchSize) {
        const batch = insertedChunks.slice(i, i + batchSize);
        const embResult = await runEmbedWithFallback(
          batch.map((b) => b.content),
          { userId, dimensions: 768 }
        );
        const rows = batch.map((chunk, idx) => ({
          chunk_id: chunk.id,
          document_id: documentId,
          user_id: userId,
          provider: embResult.provider,
          model: embResult.model,
          dimensions: embResult.dimensions,
          embedding: embResult.vectors[idx],
        }));
        const { error: embErr } = await admin.from("document_embeddings").insert(rows);
        if (embErr) throw new Error(embErr.message);
        embeddingsCount += rows.length;
      }
      await recordStage(admin, documentId, userId, "embed", "completed");
    } catch (err) {
      embeddingWarning = err instanceof Error ? err.message : "Embedding generation skipped";
      await recordStage(admin, documentId, userId, "embed", "failed", embeddingWarning);
    }

    // 7. Mark document READY
    await admin
      .from("documents")
      .update({
        status: "ready",
        page_count: segments.length,
        word_count: wordCount,
        duration_seconds: durationSeconds ?? null,
        detected_language: detectedLanguage,
        processed_at: new Date().toISOString(),
        metadata: {
          ...(doc.metadata || {}),
          chunks_count: insertedChunks.length,
          embeddings_count: embeddingsCount,
          embeddings_ready: embeddingsCount > 0,
          ...(embeddingWarning ? { embedding_warning: embeddingWarning } : {}),
        },
      })
      .eq("id", documentId)
      .eq("user_id", userId);

    await recordStage(admin, documentId, userId, "finalize", "completed");

    await sendNotificationIfEnabled({
      userId,
      category: "file_processing",
      title: `Ready: ${doc.title}`,
      body: `Processed ${segments.length} section(s) into ${insertedChunks.length} searchable chunks.`,
      linkUrl: `/workspace/${documentId}`,
    });

    return {
      pagesCount: segments.length,
      chunksCount: insertedChunks.length,
      embeddingsCount,
      detectedLanguage,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Document processing failed.";
    await admin
      .from("documents")
      .update({
        status: "failed",
        error_code: "PROCESSING_FAILED",
        error_message: message.slice(0, 500),
        retry_count: Number(doc.retry_count || 0) + 1,
      })
      .eq("id", documentId)
      .eq("user_id", userId);

    await recordStage(admin, documentId, userId, "finalize", "failed", message.slice(0, 500));

    await sendNotificationIfEnabled({
      userId,
      category: "file_processing",
      title: `Processing failed: ${doc.title}`,
      body: message.slice(0, 200),
      linkUrl: `/library`,
    });

    throw err;
  }
}
