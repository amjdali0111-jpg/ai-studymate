import { NextResponse } from "next/server";
import { requireUser } from "@/lib/security/auth";
import { handleApiError, ValidationError, NotFoundError } from "@/lib/security/errors";
import { uuidSchema, documentPatchSchema } from "@/lib/security/validation";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid document ID.");
    const { supabase, userId } = await requireUser();

    const [{ data: document, error }, { data: pages }, { data: jobs }] = await Promise.all([
      supabase.from("documents").select("*").eq("id", id).eq("user_id", userId).maybeSingle(),
      supabase
        .from("document_pages")
        .select("*")
        .eq("document_id", id)
        .eq("user_id", userId)
        .order("page_number", { ascending: true, nullsFirst: false })
        .order("slide_number", { ascending: true, nullsFirst: false })
        .order("timestamp_start_sec", { ascending: true, nullsFirst: false }),
      supabase
        .from("document_processing_jobs")
        .select("stage, status, error_message, started_at, completed_at")
        .eq("document_id", id)
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(20),
    ]);

    if (error) throw error;
    if (!document) throw new NotFoundError("Document not found.");

    return NextResponse.json({
      document,
      pages: pages || [],
      processingJobs: jobs || [],
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid document ID.");
    const { supabase, userId } = await requireUser();
    const parsed = documentPatchSchema.safeParse(await request.json());
    if (!parsed.success) throw new ValidationError("Invalid document update payload.");

    const { data, error } = await supabase
      .from("documents")
      .update(parsed.data)
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new NotFoundError("Document not found.");
    return NextResponse.json({ document: data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid document ID.");
    const { supabase, userId } = await requireUser();

    const { data: doc } = await supabase
      .from("documents")
      .select("id, storage_path")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();

    if (!doc) throw new NotFoundError("Document not found.");

    // Delete storage object first, then cascading DB row (chunks, pages, embeddings, conversations)
    if (doc.storage_path) {
      await supabase.storage.from("study-materials").remove([doc.storage_path]);
    }

    const { error } = await supabase.from("documents").delete().eq("id", id).eq("user_id", userId);
    if (error) throw error;

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
