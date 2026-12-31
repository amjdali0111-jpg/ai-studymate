import { NextResponse } from "next/server";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { folderCreateSchema } from "@/lib/security/validation";

export async function GET() {
  try {
    const { supabase, userId } = await requireUser();
    const { data, error } = await supabase
      .from("document_folders")
      .select("*")
      .eq("user_id", userId)
      .order("name", { ascending: true });
    if (error) throw error;
    return NextResponse.json({ folders: data || [] });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "folders:post", userId, 30);

    const parsed = folderCreateSchema.safeParse(await request.json());
    if (!parsed.success) {
      throw new ValidationError("Invalid folder name.");
    }

    const { data, error } = await supabase
      .from("document_folders")
      .insert({
        user_id: userId,
        name: parsed.data.name,
        parent_id: parsed.data.parent_id ?? null,
      })
      .select("*")
      .single();

    if (error) throw error;
    return NextResponse.json({ folder: data }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
