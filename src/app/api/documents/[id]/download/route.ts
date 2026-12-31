import { NextResponse } from "next/server";
import { requireUser } from "@/lib/security/auth";
import { handleApiError, ValidationError, NotFoundError } from "@/lib/security/errors";
import { uuidSchema } from "@/lib/security/validation";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid document ID.");
    const { supabase, userId } = await requireUser();

    const { data: doc } = await supabase
      .from("documents")
      .select("storage_path, original_filename")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();

    if (!doc) throw new NotFoundError("Document not found.");

    // Short-lived 60-second signed URL so private buckets never leak public access
    const { data, error } = await supabase.storage
      .from("study-materials")
      .createSignedUrl(doc.storage_path, 60, { download: doc.original_filename });

    if (error || !data?.signedUrl) {
      throw new Error(error?.message || "Failed to generate signed download link.");
    }

    return NextResponse.json({ signedUrl: data.signedUrl, expiresInSeconds: 60 });
  } catch (err) {
    return handleApiError(err);
  }
}
