import { NextResponse } from "next/server";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { supportTicketCreateSchema } from "@/lib/security/validation";

export async function GET() {
  try {
    const { supabase, userId } = await requireUser();
    const { data, error } = await supabase
      .from("support_tickets")
      .select("*, support_messages(id, sender_id, is_internal_note, body, created_at)")
      .eq("user_id", userId)
      .order("updated_at", { ascending: false });
    if (error) throw error;

    const sanitized = (data || []).map((t) => ({
      ...t,
      support_messages: ((t.support_messages || []) as Array<{ is_internal_note: boolean }>).filter(
        (m) => !m.is_internal_note
      ),
    }));

    return NextResponse.json({ tickets: sanitized });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "tickets:create", userId, 10, 60_000);
    const parsed = supportTicketCreateSchema.safeParse(await request.json());
    if (!parsed.success) throw new ValidationError("Invalid support ticket details.");

    const { data: ticket, error } = await supabase
      .from("support_tickets")
      .insert({
        user_id: userId,
        subject: parsed.data.subject,
        category: parsed.data.category,
        priority: parsed.data.priority,
        status: "open",
      })
      .select("*")
      .single();

    if (error || !ticket) throw error || new Error("Failed to create ticket.");

    await supabase.from("support_messages").insert({
      ticket_id: ticket.id,
      sender_id: userId,
      is_internal_note: false,
      body: parsed.data.message,
    });

    return NextResponse.json({ ticket }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
