import { NextResponse } from "next/server";
import { requireUser } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { uuidSchema } from "@/lib/security/validation";

export async function PATCH(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid notification ID.");
    const { supabase, userId } = await requireUser();
    await supabase
      .from("notifications")
      .update({ is_read: true, read_at: new Date().toISOString() })
      .eq("id", id)
      .eq("user_id", userId);
    return NextResponse.json({ updated: true });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid notification ID.");
    const { supabase, userId } = await requireUser();
    await supabase.from("notifications").delete().eq("id", id).eq("user_id", userId);
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
