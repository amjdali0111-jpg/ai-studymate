import { NextResponse } from "next/server";
import { requireUser } from "@/lib/security/auth";
import { handleApiError } from "@/lib/security/errors";
import { getUserUsageSnapshot } from "@/lib/quotas/service";

export async function GET() {
  try {
    const { userId } = await requireUser();
    const snapshot = await getUserUsageSnapshot(userId);
    return NextResponse.json({ usage: snapshot });
  } catch (err) {
    return handleApiError(err);
  }
}
