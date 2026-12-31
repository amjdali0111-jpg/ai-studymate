import { NextResponse } from "next/server";
import { createHash, randomUUID } from "crypto";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { validateUploadedFile } from "@/lib/security/file-signature";
import { buildSafeStoragePath, sanitizeText } from "@/lib/security/sanitize";
import { enforceStorageQuota } from "@/lib/quotas/service";
import { enqueueJob } from "@/lib/jobs/queue";
import { processDocumentPipeline } from "@/lib/documents/pipeline";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export async function GET(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim();
    const folderId = searchParams.get("folder_id");
    const fileType = searchParams.get("type")?.toLowerCase();
    const sort = searchParams.get("sort") || "newest";

    let query = supabase
      .from("documents")
      .select("id, folder_id, title, original_filename, mime_type, file_extension, file_size_bytes, status, error_message, retry_count, page_count, word_count, duration_seconds, detected_language, metadata, processed_at, created_at, updated_at")
      .eq("user_id", userId);

    if (folderId === "unfiled") {
      query = query.is("folder_id", null);
    } else if (folderId && folderId !== "all") {
      query = query.eq("folder_id", folderId);
    }

    if (fileType && fileType !== "all") {
      query = query.eq("file_extension", fileType);
    }

    if (q) {
      query = query.ilike("title", `%${q.replace(/[%_]/g, "")}%`);
    }

    if (sort === "oldest") {
      query = query.order("created_at", { ascending: true });
    } else if (sort === "name") {
      query = query.order("title", { ascending: true });
    } else {
      query = query.order("created_at", { ascending: false });
    }

    const { data, error } = await query;
    if (error) throw error;
    return NextResponse.json({ documents: data || [] });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "documents:upload", userId, 20, 60_000);

    const formData = await request.formData();
    const file = formData.get("file");
    const titleInput = formData.get("title");
    const folderIdInput = formData.get("folder_id");

    if (!(file instanceof File)) {
      throw new ValidationError("Please select a file to upload.");
    }

    // Check server-side storage quota first
    const quota = await enforceStorageQuota(userId, file.size);

    const bytes = new Uint8Array(await file.arrayBuffer());
    const validation = validateUploadedFile(
      file.name,
      file.type,
      file.size,
      bytes,
      quota.limits.max_file_size_bytes
    );

    if (!validation.valid || !validation.extension || !validation.canonicalMimeType) {
      throw new ValidationError(validation.error || "Invalid uploaded file.");
    }

    const documentId = randomUUID();
    const storagePath = buildSafeStoragePath(userId, documentId, file.name);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const title = sanitizeText(
      typeof titleInput === "string" && titleInput.trim()
        ? titleInput
        : file.name.replace(/\.[^.]+$/, ""),
      240
    );
    const folderId =
      typeof folderIdInput === "string" && folderIdInput.trim() && folderIdInput !== "unfiled"
        ? folderIdInput.trim()
        : null;

    // Upload to private Supabase Storage bucket
    const { error: uploadErr } = await supabase.storage
      .from("study-materials")
      .upload(storagePath, bytes, {
        contentType: validation.canonicalMimeType,
        upsert: false,
      });

    if (uploadErr) {
      throw new Error(`Storage upload failed: ${uploadErr.message}`);
    }

    const { data: doc, error: insertErr } = await supabase
      .from("documents")
      .insert({
        id: documentId,
        user_id: userId,
        folder_id: folderId,
        title: title || "Untitled Document",
        original_filename: file.name.slice(0, 200),
        storage_path: storagePath,
        mime_type: validation.canonicalMimeType,
        file_extension: validation.extension,
        file_size_bytes: file.size,
        file_hash_sha256: sha256,
        status: "queued",
      })
      .select("*")
      .single();

    if (insertErr || !doc) {
      // Clean up orphaned object if DB insert fails
      await supabase.storage.from("study-materials").remove([storagePath]);
      throw insertErr || new Error("Failed to register document metadata.");
    }

    // Enqueue idempotent background job
    const job = await enqueueJob({
      userId,
      jobType: "process_document",
      payload: { document_id: documentId, user_id: userId },
      idempotencyKey: `process_document:${documentId}:v1`,
      priority: 5,
    });

    // Fast path for small <= 1 MB text/office/PDF files: atomically claim the job
    // with locked_by = 'inline' so the cron worker cannot process it twice.
    const canInlineProcess = ["txt", "docx", "pptx", "pdf"].includes(validation.extension) && file.size <= 1024 * 1024;
    if (canInlineProcess) {
      const admin = createSupabaseAdminClient();
      const { data: claimed } = await admin
        .from("background_jobs")
        .update({
          status: "running",
          locked_by: "inline",
          locked_at: new Date().toISOString(),
          attempts: 1,
        })
        .eq("id", job.id)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();

      if (claimed) {
        try {
          await processDocumentPipeline(documentId, userId);
          await admin
            .from("background_jobs")
            .update({ status: "completed", completed_at: new Date().toISOString() })
            .eq("id", job.id);
        } catch (err) {
          await admin
            .from("background_jobs")
            .update({
              status: "failed",
              last_error: err instanceof Error ? err.message.slice(0, 500) : "Inline processing failed",
            })
            .eq("id", job.id);
        }
        const { data: updatedDoc } = await supabase
          .from("documents")
          .select("*")
          .eq("id", documentId)
          .single();
        return NextResponse.json({ document: updatedDoc || doc, job }, { status: 201 });
      }
    }

    return NextResponse.json({ document: doc, job }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
