import { NextResponse } from "next/server";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError, NotFoundError } from "@/lib/security/errors";
import { uuidSchema } from "@/lib/security/validation";
import { processDocumentPipeline } from "@/lib/documents/pipeline";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid document ID.");
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "documents:process", userId, 10, 60_000);

    const { data: doc } = await supabase
      .from("documents")
      .select("id")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();

    if (!doc) throw new NotFoundError("Document not found.");

    const result = await processDocumentPipeline(id, userId);
    return NextResponse.json({ status: "ready", ...result });
  } catch (err) {
    return handleApiError(err);
  }
}
