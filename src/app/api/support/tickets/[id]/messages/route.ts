import { NextResponse } from "next/server";
import { z } from "zod";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError, NotFoundError } from "@/lib/security/errors";
import { uuidSchema } from "@/lib/security/validation";

const replySchema = z.object({ body: z.string().trim().min(1).max(5000) });

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    if (!uuidSchema.safeParse(id).success) throw new ValidationError("Invalid ticket ID.");
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "tickets:reply", userId, 20, 60_000);
    const parsed = replySchema.safeParse(await request.json());
    if (!parsed.success) throw new ValidationError("Message body is required.");

    const { data: ticket } = await supabase
      .from("support_tickets")
      .select("id")
      .eq("id", id)
      .eq("user_id", userId)
      .maybeSingle();
    if (!ticket) throw new NotFoundError("Support ticket not found.");

    const { data, error } = await supabase
      .from("support_messages")
      .insert({
        ticket_id: id,
        sender_id: userId,
        is_internal_note: false,
        body: parsed.data.body,
      })
      .select("*")
      .single();
    if (error) throw error;
    return NextResponse.json({ message: data }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
