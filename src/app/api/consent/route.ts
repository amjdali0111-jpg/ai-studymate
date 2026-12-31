import { NextResponse } from "next/server";
import { requireUser, enforceRateLimit } from "@/lib/security/auth";
import { handleApiError, ValidationError } from "@/lib/security/errors";
import { trainingConsentSchema } from "@/lib/security/validation";
import { logAuditEvent } from "@/lib/audit/logger";

export async function GET() {
  try {
    const { supabase, userId } = await requireUser();
    const { data: history, error } = await supabase
      .from("training_consents")
      .select("*")
      .eq("user_id", userId)
      .order("changed_at", { ascending: false })
      .limit(20);
    if (error) throw error;
    const latest = history?.[0] || { opted_in: false, scope: "none", policy_version: "1.0" };
    return NextResponse.json({
      current: latest,
      history: history || [],
      trainingPipelineActive: false,
      notice:
        "No shared-model training pipeline is currently active. Uploaded files remain private and are never used to train shared models.",
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const { supabase, userId } = await requireUser();
    enforceRateLimit(request, "consent:post", userId, 15);

    const parsed = trainingConsentSchema.safeParse(await request.json());
    if (!parsed.success) {
      throw new ValidationError("Invalid consent payload.");
    }

    const { data, error } = await supabase
      .from("training_consents")
      .insert({
        user_id: userId,
        opted_in: parsed.data.opted_in,
        scope: parsed.data.opted_in ? parsed.data.scope : "none",
        policy_version: "1.0",
        reason: parsed.data.reason || (parsed.data.opted_in ? "Explicit user opt-in" : "User opted out / withdrew consent"),
      })
      .select("*")
      .single();

    if (error) throw error;

    await logAuditEvent({
      actorId: userId,
      actorRole: "user",
      action: parsed.data.opted_in ? "training_consent.opt_in" : "training_consent.withdraw",
      targetType: "training_consents",
      targetId: data.id,
      outcome: "success",
      metadata: { scope: data.scope, policy_version: data.policy_version },
    });

    return NextResponse.json({ consent: data }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
