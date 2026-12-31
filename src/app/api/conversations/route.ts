import { NextResponse } from "next/server";
import { requireUser } from "@/lib/security/auth";
import { handleApiError } from "@/lib/security/errors";

export async function GET(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    const { searchParams } = new URL(request.url);
    const documentId = searchParams.get("document_id");

    let query = supabase
      .from("conversations")
      .select("*")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(50);

    if (documentId) query = query.eq("document_id", documentId);

    const { data, error } = await query;
    if (error) throw error;
    return NextResponse.json({ conversations: data || [] });
  } catch (err) {
    return handleApiError(err);
  }
}
