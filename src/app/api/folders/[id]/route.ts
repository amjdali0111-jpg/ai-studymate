import { NextResponse } from "next/server";
import { requireUser } from "@/lib/security/auth";
import { handleApiError, ValidationError, NotFoundError } from "@/lib/security/errors";
import { uuidSchema, folderCreateSchema } from "@/lib/security/validation";

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid folder ID.");
    const { supabase, userId } = await requireUser();
    const parsed = folderCreateSchema.partial().safeParse(await request.json());
    if (!parsed.success || !parsed.data.name) throw new ValidationError("Folder name is required.");

    const { data, error } = await supabase
      .from("document_folders")
      .update({ name: parsed.data.name })
      .eq("id", id)
      .eq("user_id", userId)
      .select("*")
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new NotFoundError("Folder not found.");
    return NextResponse.json({ folder: data });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid folder ID.");
    const { supabase, userId } = await requireUser();

    const { error } = await supabase
      .from("document_folders")
      .delete()
      .eq("id", id)
      .eq("user_id", userId);
    if (error) throw error;
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
