import { NextResponse } from "next/server";
import { z } from "zod";
import { requirePermission, getHighestRole } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { uuidSchema } from "@/lib/security/validation";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logAuditEvent } from "@/lib/audit/logger";

export async function GET() {
  try {
    await requirePermission("tickets.read");
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("support_tickets")
      .select("*, profiles!support_tickets_user_id_fkey(email, full_name), support_messages(id, sender_id, is_internal_note, body, created_at)")
      .order("updated_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    return NextResponse.json({ tickets: data || [] });
  } catch (err) {
    return handleApiError(err);
  }
}

const staffReplySchema = z.object({
  ticket_id: uuidSchema,
  status: z.enum(["open", "in_progress", "waiting_user", "resolved", "closed"]).optional(),
  body: z.string().trim().max(5000).optional(),
  is_internal_note: z.boolean().default(false),
});

export async function POST(request: Request) {
  try {
    const { userId: actorId, roles } = await requirePermission("tickets.respond");
    const parsed = staffReplySchema.safeParse(await request.json());
    if (!parsed.success) throw new ValidationError("Invalid ticket response payload.");

    const admin = createSupabaseAdminClient();
    if (parsed.data.status) {
      await admin
        .from("support_tickets")
        .update({ status: parsed.data.status, assigned_to: actorId })
        .eq("id", parsed.data.ticket_id);
    }

    if (parsed.data.body) {
      await admin.from("support_messages").insert({
        ticket_id: parsed.data.ticket_id,
        sender_id: actorId,
        is_internal_note: parsed.data.is_internal_note,
        body: parsed.data.body,
      });
    }

    await logAuditEvent({
      actorId,
      actorRole: getHighestRole(roles),
      action: "ticket.staff_update",
      targetType: "support_tickets",
      targetId: parsed.data.ticket_id,
      outcome: "success",
      metadata: { status: parsed.data.status, is_internal_note: parsed.data.is_internal_note },
    });

    return NextResponse.json({ updated: true });
  } catch (err) {
    return handleApiError(err);
  }
}
