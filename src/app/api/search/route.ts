import { NextResponse } from "next/server";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { retrieveUserEvidence } from "@/lib/rag/retriever";

export async function GET(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "search:get", userId, 60, 60_000);

    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q")?.trim() || "";
    const mode = searchParams.get("mode") === "semantic" ? "semantic" : "basic";

    if (q.length < 2) {
      throw new ValidationError("Please enter at least 2 characters to search.");
    }

    if (mode === "basic") {
      const safe = q.replace(/[%_]/g, "");
      const [{ data: docs }, { data: folders }, chunks] = await Promise.all([
        supabase
          .from("documents")
          .select("id, title, file_extension, status, created_at")
          .eq("user_id", userId)
          .ilike("title", `%${safe}%`)
          .limit(15),
        supabase
          .from("document_folders")
          .select("id, name")
          .eq("user_id", userId)
          .ilike("name", `%${safe}%`)
          .limit(10),
        retrieveUserEvidence({ userId, query: q, matchCount: 12, mode: "keyword" }),
      ]);

      return NextResponse.json({
        mode: "basic",
        documents: docs || [],
        folders: folders || [],
        excerpts: chunks,
      });
    }

    const excerpts = await retrieveUserEvidence({
      userId,
      query: q,
      matchCount: 12,
      mode: "hybrid",
    });

    return NextResponse.json({
      mode: "semantic",
      documents: [],
      folders: [],
      excerpts,
    });
  } catch (err) {
    return handleApiError(err);
  }
}
